const $ = (id) => document.getElementById(id);

const TYPE_LABELS = { md: "Markdown", jira: "Jira", redmine: "Redmine" };
const AUTOSAVE_MS = 1200;
const PREVIEW_MS = 220;

const els = {
  shell: $("shell"),
  rail: $("rail"),
  title: $("title"),
  content: $("content"),
  gutter: $("gutter"),
  preview: $("preview"),
  previewType: $("preview-type"),
  typeSwitch: $("type-switch"),
  flavorSwitch: $("flavor-switch"),
  list: $("doc-list"),
  search: $("search"),
  count: $("doc-count"),
  status: $("status"),
  counters: $("counters"),
  cursor: $("cursor"),
  draftBanner: $("draft-banner"),
  toast: $("toast"),
  toastText: $("toast-text"),
  toastAction: $("toast-action"),
  docSlug: $("doc-slug"),
  menu: $("actions-menu"),
  reopen: $("btn-reopen"),
  refreshPreview: $("btn-refresh-preview"),
  workspace: document.querySelector(".workspace"),
  splitter: $("splitter"),
};

const state = {
  docs: [],
  current: null,
  type: localStorage.getItem("markup:type") || "md",
  flavor: localStorage.getItem("markup:flavor") || "textile",
  dirty: false,
  saving: false,
  editRev: 0,
  previewSeq: 0,
  pendingDraft: null,
  gutterLines: 0,
  split: 0.5,
  converting: false,
  toastAction: null,
  timers: {},
};

function debounce(name, fn, ms) {
  clearTimeout(state.timers[name]);
  state.timers[name] = setTimeout(fn, ms);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatRelative(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const diff = Date.now() - date.getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return "только что";
  if (diff < hour) return `${Math.floor(diff / minute)} мин`;
  if (diff < day) return `${Math.floor(diff / hour)} ч`;

  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

function timeLabel(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body ? { "content-type": "application/json" } : undefined,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

function setStatus(text, kind = "") {
  els.status.textContent = text;
  els.status.classList.toggle("saved", kind === "saved");
  els.status.classList.toggle("error", kind === "error");
}

let gutterPad = 0;

function updateGutter() {
  const hbar = els.content.offsetHeight - els.content.clientHeight;

  if (hbar !== gutterPad) {
    gutterPad = hbar;
    els.gutter.style.paddingBottom = `${12 + hbar}px`;
  }

  const lines = els.content.value.split("\n").length;

  if (lines !== state.gutterLines) {
    state.gutterLines = lines;
    let numbers = "";
    for (let index = 1; index <= lines; index += 1) {
      numbers += `${index}\n`;
    }
    els.gutter.textContent = numbers;
  }

  els.gutter.scrollTop = els.content.scrollTop;
}

function updateCursor() {
  const before = els.content.value.slice(0, els.content.selectionStart ?? 0);
  const line = before.split("\n").length;
  const column = before.length - before.lastIndexOf("\n");

  els.cursor.textContent = `Стр. ${line}, ст. ${column}`;
}

function updateCounters() {
  const count = els.content.value.length;
  els.counters.textContent = `${count.toLocaleString("ru-RU")} симв.`;
  updateGutter();
}

function toast(message, action = null) {
  clearTimeout(state.timers.toast);
  els.toastText.textContent = message;

  if (action) {
    els.toastAction.textContent = action.label;
    els.toastAction.hidden = false;
    state.toastAction = action.run;
  } else {
    els.toastAction.hidden = true;
    state.toastAction = null;
  }

  els.toast.hidden = false;
  state.timers.toast = setTimeout(() => {
    els.toast.hidden = true;
    state.toastAction = null;
  }, action ? 9000 : 2200);
}

function draftKey(key) {
  return `markup:draft:${key}`;
}

function readDraft(key) {
  try {
    const raw = localStorage.getItem(draftKey(key));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistDraft() {
  if (!state.dirty) return;

  const key = state.current?.id ?? "new";
  try {
    localStorage.setItem(
      draftKey(key),
      JSON.stringify({
        content: els.content.value,
        title: els.title.value,
        type: state.type,
        ts: Date.now(),
      }),
    );
  } catch {
    // storage may be full or disabled
  }
}

function applyTypeUI() {
  for (const button of els.typeSwitch.querySelectorAll("button")) {
    const active = button.dataset.type === state.type;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  }

  els.flavorSwitch.hidden = state.type !== "redmine";

  for (const button of els.flavorSwitch.querySelectorAll("button")) {
    button.classList.toggle("active", button.dataset.flavor === state.flavor);
  }

  els.preview.dataset.type = state.type;
  els.previewType.textContent = TYPE_LABELS[state.type];
}

function updateUrl(id) {
  history.replaceState({}, "", id ? `/?doc=${id}` : "/");
}

function setSlug(id) {
  els.docSlug.textContent = id ?? "черновик";
}

let titleProbe = null;

function measureTitle(text) {
  if (!titleProbe) {
    titleProbe = document.createElement("span");
    titleProbe.className = "title-probe";
    document.body.appendChild(titleProbe);
  }

  const style = getComputedStyle(els.title);
  titleProbe.style.fontFamily = style.fontFamily;
  titleProbe.style.fontSize = style.fontSize;
  titleProbe.style.fontWeight = style.fontWeight;
  titleProbe.style.letterSpacing = style.letterSpacing;
  titleProbe.textContent = text || "Без названия";

  return titleProbe.getBoundingClientRect().width;
}

function fitTitle() {
  const available = els.title.parentElement.getBoundingClientRect().width - 44;
  const width = Math.min(measureTitle(els.title.value) + 10, Math.max(120, available));
  els.title.style.width = `${Math.max(120, width)}px`;
  els.title.style.height = "auto";
  els.title.style.height = `${els.title.scrollHeight}px`;
}

async function requestPreview() {
  const content = els.content.value;

  if (!content.trim()) {
    els.preview.innerHTML = '<p class="preview-empty">Превью появится, когда начнешь печатать</p>';
    return;
  }

  const seq = ++state.previewSeq;

  try {
    const data = await api("/api/preview", {
      method: "POST",
      body: JSON.stringify({ type: state.type, content, flavor: state.flavor }),
    });

    if (seq !== state.previewSeq) return;
    els.preview.innerHTML = data.html || "";
  } catch (error) {
    console.error(error);
  }
}

function markDirty() {
  state.dirty = true;
  state.editRev += 1;
  updateCounters();
  updateCursor();
  debounce("preview", requestPreview, PREVIEW_MS);
  debounce("draft", persistDraft, 400);
  debounce("save", () => save({ auto: true }), AUTOSAVE_MS);

  if (!state.saving) {
    setStatus("Черновик");
  }
}

async function loadList() {
  const query = els.search.value.trim();
  const params = new URLSearchParams();
  if (query) params.set("query", query);

  try {
    const data = await api(`/api/docs?${params}`);
    state.docs = data.docs;
    renderList(query);
  } catch (error) {
    console.error(error);
  }
}

function renderList(query) {
  const count = state.docs.length;
  els.count.textContent = String(count);
  els.count.title = query
    ? `Найдено: ${count}`
    : `${count} ${count === 1 ? "документ" : "документов"}`;

  if (!count) {
    els.list.innerHTML = `<li class="doc-empty">${
      query ? "Ничего не найдено" : "Пока пусто. Напиши первый текст."
    }</li>`;
    return;
  }

  els.list.innerHTML = state.docs
    .map((doc) => {
      const active = doc.id === state.current?.id ? " active" : "";
      return `<li class="doc-item${active}" data-id="${doc.id}">
  <button type="button" class="doc-open" data-open="${doc.id}">
    <span class="doc-card-title">${escapeHtml(doc.title)}</span>
    <span class="doc-meta"><span class="doc-kind">Личный текст</span><span class="doc-type">${TYPE_LABELS[doc.type]}</span></span>
  </button>
  <button type="button" class="doc-delete" data-delete="${doc.id}" title="Удалить">×</button>
</li>`;
    })
    .join("");
}

function markActive() {
  for (const item of els.list.querySelectorAll(".doc-item")) {
    item.classList.toggle("active", item.dataset.id === state.current?.id);
  }
}

function hideDraftBanner() {
  state.pendingDraft = null;
  els.draftBanner.hidden = true;
}

function checkDraft(doc) {
  const draft = readDraft(doc.id);
  if (!draft) {
    hideDraftBanner();
    return;
  }

  if (draft.ts <= Date.parse(doc.updated) || draft.content === doc.content) {
    localStorage.removeItem(draftKey(doc.id));
    hideDraftBanner();
    return;
  }

  state.pendingDraft = draft;
  els.draftBanner.hidden = false;
}

async function openDoc(id, { silent = false } = {}) {
  if (state.dirty) {
    await save({ auto: true });
  }

  try {
    const doc = await api(`/api/docs/${id}`);
    state.current = doc;
    els.title.value = doc.title;
    fitTitle();
    els.content.value = doc.content;
    state.type = doc.type;
    state.dirty = false;
    state.editRev = 0;
    applyTypeUI();
    updateUrl(doc.id);
    setSlug(doc.id);
    updateCounters();
    updateCursor();
    requestPreview();
    checkDraft(doc);
    markActive();
    document.title = `${doc.title} · Markup Studio`;
    setStatus(`Обновлено ${timeLabel(doc.updated)}`);
    localStorage.setItem("markup:last", doc.id);
    return true;
  } catch (error) {
    if (error.status === 404) {
      if (localStorage.getItem("markup:last") === id) {
        localStorage.removeItem("markup:last");
      }
    } else {
      console.error(error);
      if (!silent) toast("Документ не открылся");
    }
    return false;
  }
}

function restoreNewDraft() {
  const draft = readDraft("new");
  if (!draft) {
    setStatus("Новый документ");
    return;
  }

  els.content.value = draft.content || "";
  els.title.value = draft.title || "";
  fitTitle();
  if (draft.type && TYPE_LABELS[draft.type]) {
    state.type = draft.type;
  }

  state.dirty = true;
  applyTypeUI();
  setSlug(null);
  requestPreview();
  updateCounters();
  updateCursor();
  setStatus("Восстановлен черновик");
}

function newDoc({ skipConfirm = false } = {}) {
  if (
    !skipConfirm &&
    state.dirty &&
    els.content.value.trim() &&
    !confirm("Текущий текст еще не сохранен в список. Создать новый документ?")
  ) {
    return;
  }

  state.current = null;
  state.dirty = false;
  state.editRev = 0;
  els.title.value = "";
  els.content.value = "";
  fitTitle();
  updateUrl(null);
  setSlug(null);
  updateCounters();
  updateCursor();
  requestPreview();
  markActive();
  hideDraftBanner();
  setStatus("Новый документ");
  document.title = "Markup Studio";
  els.content.focus();
}

async function save({ auto = false } = {}) {
  if (state.saving) return;

  const content = els.content.value;
  if (!content.trim()) {
    if (!auto) toast("Пустой текст не сохраняем");
    return;
  }

  clearTimeout(state.timers.save);
  state.saving = true;
  const rev = state.editRev;
  setStatus("Сохранение…");

  const body = {
    type: state.type,
    content,
    title: els.title.value.trim().replace(/\s+/g, " "),
  };

  try {
    const doc = state.current
      ? await api(`/api/docs/${state.current.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await api("/api/docs", { method: "POST", body: JSON.stringify(body) });

    state.current = doc;
    if (!els.title.value.trim()) {
      els.title.value = doc.title;
      fitTitle();
    }

    localStorage.setItem("markup:last", doc.id);
    localStorage.removeItem(draftKey(doc.id));
    localStorage.removeItem(draftKey("new"));
    updateUrl(doc.id);
    setSlug(doc.id);
    hideDraftBanner();
    document.title = `${doc.title} · Markup Studio`;

    if (rev === state.editRev) {
      state.dirty = false;
      setStatus(`Сохранено в ${timeLabel(doc.updated)}`, "saved");
    } else {
      setStatus("Черновик");
      debounce("save", () => save({ auto: true }), AUTOSAVE_MS);
    }

    await loadList();
    markActive();
  } catch (error) {
    console.error(error);
    setStatus("Не удалось сохранить", "error");
    toast(error.message || "Ошибка сохранения");
  } finally {
    state.saving = false;
  }
}

async function switchType(to) {
  if (!TYPE_LABELS[to] || to === state.type || state.converting) return;

  const from = state.type;
  const content = els.content.value;

  if (!content.trim()) {
    state.type = to;
    localStorage.setItem("markup:type", to);
    applyTypeUI();
    markDirty();
    return;
  }

  state.converting = true;
  setStatus("Конвертация…");

  try {
    const data = await api("/api/convert", {
      method: "POST",
      body: JSON.stringify({ from, to, content }),
    });

    const converted =
      typeof data.content === "string" && data.content.trim() ? data.content : content;

    if (converted !== content) {
      els.content.value = converted;
      updateCounters();
      updateCursor();
    }

    state.type = to;
    localStorage.setItem("markup:type", to);
    applyTypeUI();
    requestPreview();
    markDirty();

    if (converted !== content) {
      const snapshot = { content, type: from, converted };

      toast(
        `Текст сконвертирован из ${TYPE_LABELS[from]} в ${TYPE_LABELS[to]}. Проверь разметку.`,
        {
          label: "Отменить",
          run: () => {
            if (els.content.value !== snapshot.converted) {
              toast("Отмена недоступна: текст уже изменен");
              return;
            }

            els.content.value = snapshot.content;
            state.type = snapshot.type;
            localStorage.setItem("markup:type", snapshot.type);
            applyTypeUI();
            updateCounters();
            updateCursor();
            requestPreview();
            markDirty();
            toast(`Возвращено оформление ${TYPE_LABELS[snapshot.type]}`);
          },
        },
      );
    }
  } catch (error) {
    console.error(error);
    setStatus("Не удалось конвертировать", "error");
    toast("Не удалось конвертировать текст");
  } finally {
    state.converting = false;
  }
}

async function removeDoc(id) {
  const doc = state.docs.find((item) => item.id === id);
  const title = doc?.title ?? state.current?.title ?? id;

  if (!confirm(`Удалить «${title}»?`)) return;

  try {
    await api(`/api/docs/${id}`, { method: "DELETE" });
    localStorage.removeItem(draftKey(id));
    if (state.current?.id === id) {
      newDoc({ skipConfirm: true });
    }
    await loadList();
    toast("Удалено");
  } catch (error) {
    toast("Не удалось удалить");
    console.error(error);
  }
}

async function ensureSaved() {
  if (!state.current) {
    await save();
  }

  return Boolean(state.current);
}

async function openPreview() {
  if (!(await ensureSaved())) return;
  window.open(`/p/${state.current.id}`, "_blank", "noopener");
}

async function openRaw() {
  if (!(await ensureSaved())) return;
  window.open(`/raw/${state.current.id}`, "_blank", "noopener");
}

async function copyLink() {
  if (!(await ensureSaved())) return;

  try {
    await navigator.clipboard.writeText(`${location.origin}/p/${state.current.id}`);
    toast("Ссылка на превью скопирована");
  } catch {
    toast("Не удалось скопировать");
  }
}

async function copyText() {
  try {
    await navigator.clipboard.writeText(els.content.value);
    toast("Текст скопирован");
  } catch {
    toast("Не удалось скопировать");
  }
}

function applyPendingDraft() {
  const draft = state.pendingDraft;
  if (!draft) return;

  els.content.value = draft.content || "";
  els.title.value = draft.title || "";
  fitTitle();
  if (draft.type && TYPE_LABELS[draft.type]) {
    state.type = draft.type;
  }

  applyTypeUI();
  hideDraftBanner();
  markDirty();
  requestPreview();
  save({ auto: true });
}

function discardPendingDraft() {
  const key = state.current?.id ?? "new";
  localStorage.removeItem(draftKey(key));
  hideDraftBanner();
  setStatus("Черновик отклонен");
}

function applyRailState(open) {
  els.shell.classList.toggle("rail-collapsed", !open);
  els.reopen.hidden = open;
}

function toggleRail() {
  const open = els.shell.classList.contains("rail-collapsed");
  applyRailState(open);
  localStorage.setItem("markup:rail", open ? "open" : "closed");
}

function applySplit(ratio) {
  const clamped = Math.min(0.72, Math.max(0.28, ratio));
  state.split = Math.round(clamped * 10000) / 10000;
  els.workspace.style.setProperty("--editor-width", `${(state.split * 100).toFixed(2)}%`);
  els.splitter.setAttribute("aria-valuenow", String(Math.round(state.split * 100)));
  localStorage.setItem("markup:split", String(state.split));
}

function setMenuOpen(open) {
  els.menu.hidden = !open;
}

function bindEvents() {
  els.content.addEventListener("input", markDirty);
  els.content.addEventListener("click", updateCursor);
  els.content.addEventListener("keyup", updateCursor);
  els.content.addEventListener("select", updateCursor);
  els.content.addEventListener("scroll", updateGutter);
  els.title.addEventListener("input", () => {
    fitTitle();
    markDirty();
  });

  els.title.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      els.content.focus();
    }
  });

  els.typeSwitch.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-type]");
    if (!button) return;
    switchType(button.dataset.type);
  });

  els.flavorSwitch.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-flavor]");
    if (!button || button.dataset.flavor === state.flavor) return;

    state.flavor = button.dataset.flavor;
    localStorage.setItem("markup:flavor", state.flavor);
    applyTypeUI();
    requestPreview();
  });

  els.list.addEventListener("click", (event) => {
    const del = event.target.closest("[data-delete]");
    if (del) {
      event.stopPropagation();
      removeDoc(del.dataset.delete);
      return;
    }

    const open = event.target.closest("[data-open]");
    if (open) {
      openDoc(open.dataset.open);
    }
  });

  els.search.addEventListener("input", () => debounce("search", loadList, 220));

  $("btn-save").addEventListener("click", () => save());
  $("btn-new").addEventListener("click", () => newDoc());
  $("btn-preview").addEventListener("click", openPreview);
  $("btn-link").addEventListener("click", copyLink);
  $("btn-restore").addEventListener("click", applyPendingDraft);
  $("btn-discard-draft").addEventListener("click", discardPendingDraft);

  els.toastAction.addEventListener("click", () => {
    const action = state.toastAction;
    state.toastAction = null;
    clearTimeout(state.timers.toast);
    els.toast.hidden = true;
    if (action) action();
  });
  $("btn-refresh-list").addEventListener("click", async () => {
    await loadList();
    toast("Список обновлен");
  });
  $("btn-refresh-preview").addEventListener("click", requestPreview);
  $("btn-toggle-rail").addEventListener("click", toggleRail);
  els.reopen.addEventListener("click", toggleRail);

  let draggingSplit = false;

  const stopSplitDrag = (event) => {
    if (!draggingSplit) return;
    draggingSplit = false;
    document.body.classList.remove("resizing");
    try {
      els.splitter.releasePointerCapture(event.pointerId);
    } catch {
      // pointer capture may already be released
    }
  };

  els.splitter.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    draggingSplit = true;
    els.splitter.setPointerCapture(event.pointerId);
    document.body.classList.add("resizing");
    event.preventDefault();
  });

  els.splitter.addEventListener("pointermove", (event) => {
    if (!draggingSplit) return;
    const rect = els.workspace.getBoundingClientRect();
    applySplit((event.clientX - rect.left) / rect.width);
  });

  els.splitter.addEventListener("pointerup", stopSplitDrag);
  els.splitter.addEventListener("pointercancel", stopSplitDrag);
  els.splitter.addEventListener("dblclick", () => applySplit(0.5));

  els.splitter.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 0.1 : 0.02;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      applySplit(state.split - step);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      applySplit(state.split + step);
    } else if (event.key === "Home") {
      event.preventDefault();
      applySplit(0.28);
    } else if (event.key === "End") {
      event.preventDefault();
      applySplit(0.72);
    } else if (event.key === "Enter") {
      event.preventDefault();
      applySplit(0.5);
    }
  });
  $("btn-rename").addEventListener("click", () => {
    els.title.focus();
    els.title.select();
  });

  $("btn-more").addEventListener("click", (event) => {
    event.stopPropagation();
    setMenuOpen(els.menu.hidden);
  });

  els.menu.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;

    setMenuOpen(false);

    if (action === "copy") await copyText();
    if (action === "link") await copyLink();
    if (action === "preview") await openPreview();
    if (action === "raw") await openRaw();
    if (action === "delete") {
      if (state.current) {
        await removeDoc(state.current.id);
      } else {
        toast("Текст еще не сохранен");
      }
    }
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".menu-wrap")) {
      setMenuOpen(false);
    }
  });

  window.addEventListener("resize", fitTitle);

  window.addEventListener("beforeunload", (event) => {
    persistDraft();
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      setMenuOpen(false);
      return;
    }

    const mod = event.metaKey || event.ctrlKey;
    if (!mod) return;

    if (event.altKey && event.key.toLowerCase() === "n") {
      event.preventDefault();
      newDoc();
      return;
    }

    if (event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
      return;
    }

    if (event.key.toLowerCase() === "b") {
      event.preventDefault();
      toggleRail();
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      openPreview();
    }
  });
}

async function init() {
  bindEvents();
  applyRailState(localStorage.getItem("markup:rail") === "open");
  const storedSplit = Number.parseFloat(localStorage.getItem("markup:split") ?? "");
  applySplit(Number.isFinite(storedSplit) ? storedSplit : 0.5);
  applyTypeUI();
  fitTitle();
  updateCounters();
  updateCursor();
  await loadList();

  const id = new URLSearchParams(location.search).get("doc");
  let opened = false;

  if (id) {
    opened = await openDoc(id);
  }

  if (!opened) {
    const last = localStorage.getItem("markup:last");
    if (last) {
      opened = await openDoc(last, { silent: true });
    }
  }

  if (!opened) {
    restoreNewDraft();
    requestPreview();
    updateCursor();
  }

  document.fonts?.ready.then(fitTitle);
}

init();
