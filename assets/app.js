const $ = (id) => document.getElementById(id);

const TYPE_LABELS = { md: "Markdown", jira: "Jira", redmine: "Redmine" };
const AUTOSAVE_MS = 1200;
const PREVIEW_MS = 220;

const els = {
  title: $("title"),
  content: $("content"),
  preview: $("preview"),
  previewType: $("preview-type"),
  typeSwitch: $("type-switch"),
  flavorSwitch: $("flavor-switch"),
  list: $("doc-list"),
  search: $("search"),
  count: $("doc-count"),
  status: $("status"),
  counters: $("counters"),
  draftBanner: $("draft-banner"),
  toast: $("toast"),
  rail: $("rail"),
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

function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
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

function setStatus(text) {
  els.status.textContent = text;
}

function updateCounters() {
  const count = els.content.value.length;
  els.counters.textContent = `${count.toLocaleString("ru-RU")} ${plural(count, "символ", "символа", "символов")}`;
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(state.timers.toast);
  state.timers.toast = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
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
  els.previewType.textContent =
    state.type === "redmine"
      ? `Redmine · ${state.flavor === "markdown" ? "Markdown" : "Textile"}`
      : TYPE_LABELS[state.type];
}

function updateUrl(id) {
  const url = id ? `/?doc=${id}` : "/";
  history.replaceState({}, "", url);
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
  els.count.textContent = query
    ? `Найдено: ${count}`
    : `${count} ${plural(count, "документ", "документа", "документов")}`;

  if (!count) {
    els.list.innerHTML = `<li class="doc-empty">${query ? "Ничего не найдено" : "Пока пусто. Напиши первый текст."}</li>`;
    return;
  }

  els.list.innerHTML = state.docs
    .map((doc) => {
      const active = doc.id === state.current?.id ? " active" : "";
      return `<li class="doc-item${active}" data-id="${doc.id}">
  <button type="button" class="doc-open" data-open="${doc.id}">
    <span class="doc-title">${escapeHtml(doc.title)}</span>
    <span class="doc-meta"><span class="dot type-${doc.type}"></span>${TYPE_LABELS[doc.type]} · ${formatRelative(doc.updated)}</span>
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
    els.content.value = doc.content;
    state.type = doc.type;
    state.dirty = false;
    state.editRev = 0;
    applyTypeUI();
    updateUrl(doc.id);
    updateCounters();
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
  if (draft.type && TYPE_LABELS[draft.type]) {
    state.type = draft.type;
  }

  state.dirty = true;
  applyTypeUI();
  requestPreview();
  updateCounters();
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
  updateUrl(null);
  updateCounters();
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
    title: els.title.value.trim(),
  };

  try {
    const doc = state.current
      ? await api(`/api/docs/${state.current.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await api("/api/docs", { method: "POST", body: JSON.stringify(body) });

    state.current = doc;
    if (!els.title.value.trim()) {
      els.title.value = doc.title;
    }

    localStorage.setItem("markup:last", doc.id);
    localStorage.removeItem(draftKey(doc.id));
    localStorage.removeItem(draftKey("new"));
    updateUrl(doc.id);
    hideDraftBanner();
    document.title = `${doc.title} · Markup Studio`;

    if (rev === state.editRev) {
      state.dirty = false;
      setStatus(`Сохранено в ${timeLabel(doc.updated)}`);
    } else {
      debounce("save", () => save({ auto: true }), AUTOSAVE_MS);
    }

    await loadList();
    markActive();
  } catch (error) {
    console.error(error);
    setStatus("Не удалось сохранить");
    toast(error.message || "Ошибка сохранения");
  } finally {
    state.saving = false;
  }
}

async function removeDoc(id) {
  const doc = state.docs.find((item) => item.id === id);
  const title = doc?.title ?? id;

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

async function openPreview() {
  if (!state.current) {
    await save();
  }

  if (!state.current) return;
  window.open(`/p/${state.current.id}`, "_blank", "noopener");
}

async function copyLink() {
  if (!state.current) {
    await save();
  }

  if (!state.current) return;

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

function bindEvents() {
  els.content.addEventListener("input", markDirty);
  els.title.addEventListener("input", markDirty);

  els.typeSwitch.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-type]");
    if (!button || button.dataset.type === state.type) return;

    state.type = button.dataset.type;
    localStorage.setItem("markup:type", state.type);
    applyTypeUI();
    markDirty();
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
  $("btn-copy").addEventListener("click", copyText);
  $("btn-restore").addEventListener("click", applyPendingDraft);
  $("btn-discard-draft").addEventListener("click", discardPendingDraft);

  window.addEventListener("beforeunload", (event) => {
    persistDraft();
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  window.addEventListener("keydown", (event) => {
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
      document.querySelector(".workspace").classList.toggle("rail-collapsed");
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
  applyTypeUI();
  updateCounters();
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
  }
}

init();
