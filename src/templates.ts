import { escapeHtml } from "./html";
import type { Doc, DocType } from "./types";

export const TYPE_LABELS: Record<DocType, string> = {
  md: "Markdown",
  jira: "Jira",
  redmine: "Redmine",
};

const ICONS = {
  new: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14.5 3.5V8H19"/><path d="M12.5 11.5v5M10 14h5"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>`,
  panel: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9 4v16"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z"/></svg>`,
  external: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-8 8"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="9" width="11" height="11" rx="1"/><path d="M15 5H5a1 1 0 0 0-1 1v10"/></svg>`,
  link: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 1 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0L5 13.3a4 4 0 1 0 5.7 5.7l1.8-1.8"/></svg>`,
  share: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="18" cy="5.5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="18.5" r="2.4"/><path d="M8.2 10.9l7.6-4.2M8.2 13.1l7.6 4.2"/></svg>`,
  save: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4.5 4.5h12.8L20 7.2v12.3H4.5z"/><path d="M8.5 4.5v5.8h7V4.5"/><path d="M8.5 13.5h7v6h-7z"/></svg>`,
  raw: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8l-4 4 4 4"/><path d="M16 8l4 4-4 4"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/></svg>`,
};

function page(title: string, bodyClass: string, body: string): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/app.css">
<link rel="stylesheet" href="/assets/markup.css">
</head>
<body class="${bodyClass}">
${body}
</body>
</html>`;
}

function brand(): string {
  return `<div class="brand-block">
  <div class="eyebrow">Локальный</div>
  <div class="wordmark">Markup Studio</div>
</div>`;
}

export function editorPage(): string {
  return page(
    "Markup Studio",
    "editor-page",
    `<div class="shell rail-collapsed" id="shell">
  <aside class="rail" id="rail">
    <div class="rail-brand">
      ${brand()}
      <div class="brand-tools">
        <button type="button" class="square-btn" id="btn-refresh-list" title="Обновить список">${ICONS.refresh}</button>
        <button type="button" class="square-btn" id="btn-toggle-rail" title="Свернуть панель (⌘B)">${ICONS.panel}</button>
      </div>
    </div>
    <button type="button" class="btn-new" id="btn-new">${ICONS.new}<span>Новый текст</span></button>
    <div class="rail-section">
      <span>Мои тексты</span>
      <span class="count-badge" id="doc-count">0</span>
    </div>
    <div class="rail-search">
      ${ICONS.search}
      <input id="search" type="search" placeholder="Поиск по текстам…" autocomplete="off">
    </div>
    <ul id="doc-list" class="doc-list"></ul>
  </aside>
  <section class="main">
    <header class="doc-header">
      <button type="button" class="rail-toggle" id="btn-reopen" title="Показать список текстов (⌘B)">${ICONS.panel}<span>Тексты</span></button>
      <div class="doc-heading">
        <div class="eyebrow">Текущая</div>
        <div class="title-row">
          <textarea id="title" class="title-input" rows="1" placeholder="Без названия" autocomplete="off" spellcheck="false"></textarea>
          <button type="button" class="icon-btn" id="btn-rename" title="Редактировать заголовок">${ICONS.pencil}</button>
        </div>
        <div class="doc-sub"><span>Личный текст</span><span class="dot-sep">·</span><span id="doc-slug">черновик</span></div>
      </div>
      <div class="doc-actions">
        <button type="button" class="btn ghost" id="btn-link">${ICONS.share}<span>Поделиться</span></button>
        <button type="button" class="btn primary" id="btn-save">${ICONS.save}<span>Сохранить текст</span></button>
        <div class="menu-wrap">
          <button type="button" class="btn ghost more" id="btn-more" title="Ещё">⋯</button>
          <div class="menu" id="actions-menu" hidden>
            <button type="button" data-action="copy">${ICONS.copy}<span>Копировать текст</span></button>
            <button type="button" data-action="link">${ICONS.link}<span>Копировать ссылку</span></button>
            <button type="button" data-action="preview">${ICONS.external}<span>Открыть превью</span></button>
            <button type="button" data-action="raw">${ICONS.raw}<span>Открыть исходник</span></button>
            <div class="menu-divider"></div>
            <button type="button" data-action="delete" class="danger">${ICONS.trash}<span>Удалить</span></button>
          </div>
        </div>
      </div>
    </header>
    <div class="workspace">
      <section class="editor-pane">
        <div class="pane-head">
          <span class="pane-title">Текст</span>
          <div class="segmented" id="type-switch" role="tablist" aria-label="Тип разметки">
            <button type="button" data-type="md" role="tab">Markdown</button>
            <button type="button" data-type="jira" role="tab">Jira</button>
            <button type="button" data-type="redmine" role="tab">Redmine</button>
          </div>
          <span class="char-count" id="counters">0 симв.</span>
        </div>
        <div class="banner" id="draft-banner" hidden>
          <span>Есть черновик новее сохраненной версии.</span>
          <button type="button" class="btn small" id="btn-restore">Восстановить</button>
          <button type="button" class="btn small ghost" id="btn-discard-draft">Отклонить</button>
        </div>
        <div class="editor-wrap">
          <pre class="gutter" id="gutter" aria-hidden="true">1</pre>
          <textarea id="content" wrap="off" spellcheck="false" placeholder="Пиши текст задачи, отчета или заметки…" aria-label="Текст документа"></textarea>
        </div>
        <div class="pane-foot">
          <span id="cursor">Стр. 1, ст. 1</span>
          <span id="status">Новый документ</span>
          <span class="hint">⌘S сохранить · ⌘↩ превью</span>
        </div>
      </section>
      <div class="splitter" id="splitter" role="separator" aria-orientation="vertical" aria-label="Изменить ширину панелей" aria-valuemin="28" aria-valuemax="72" aria-valuenow="50" tabindex="0"></div>
      <section class="preview-pane">
        <div class="pane-head">
          <span class="pane-title">Превью</span>
          <span class="type-chip" id="preview-type">Markdown</span>
          <div class="pane-controls">
            <div class="segmented small" id="flavor-switch" hidden>
              <button type="button" data-flavor="textile">Textile</button>
              <button type="button" data-flavor="markdown">Markdown</button>
            </div>
            <button type="button" class="square-btn" id="btn-refresh-preview" title="Обновить превью">${ICONS.refresh}</button>
            <button type="button" class="btn small" id="btn-preview">Открыть ${ICONS.external}</button>
          </div>
        </div>
        <div class="preview-scroll">
          <div class="sheet">
            <div class="markup" id="preview" data-type="md"></div>
          </div>
        </div>
      </section>
    </div>
  </section>
</div>
<div class="toast" id="toast" hidden><span id="toast-text"></span><button type="button" id="toast-action" hidden></button></div>
<script type="module" src="/assets/app.js"></script>`,
  );
}

export function previewPage(doc: Doc, html: string): string {
  return page(
    doc.title,
    "doc-page",
    `<header class="doc-page-header">
  <div class="doc-page-head">
    ${brand()}
    <div class="doc-heading">
      <div class="eyebrow">Текущая</div>
      <h1 class="doc-title">${escapeHtml(doc.title)}</h1>
      <div class="doc-sub"><span>Личный текст</span><span class="dot-sep">·</span><span>${doc.id}</span><span class="dot-sep">·</span><span>обновлено ${formatDate(doc.updated)}</span></div>
    </div>
    <div class="doc-actions">
      <span class="type-chip type-${doc.type}">${TYPE_LABELS[doc.type]}</span>
      <a class="btn ghost" href="/?doc=${doc.id}">Редактировать</a>
      <a class="btn ghost" href="/raw/${doc.id}">Исходник</a>
    </div>
  </div>
</header>
<main class="doc-page-body">
  <article class="sheet markup" data-type="${doc.type}">${html}</article>
</main>`,
  );
}

export function notFoundPage(): string {
  return page(
    "Не найдено",
    "doc-page",
    `<header class="doc-page-header">
  <div class="doc-page-head">
    ${brand()}
    <div class="doc-heading">
      <div class="eyebrow">Текущая</div>
      <h1 class="doc-title">Такого текста нет</h1>
      <div class="doc-sub"><span>Возможно, ссылка устарела или документ удален</span></div>
    </div>
  </div>
</header>
<main class="doc-page-body">
  <article class="sheet">
    <p>Открой <a href="/">Markup Studio</a>, чтобы посмотреть сохраненные тексты.</p>
  </article>
</main>`,
  );
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
