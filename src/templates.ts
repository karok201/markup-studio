import { escapeHtml } from "./html";
import type { Doc, DocType } from "./types";

export const TYPE_LABELS: Record<DocType, string> = {
  md: "Markdown",
  jira: "Jira",
  redmine: "Redmine",
};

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

const BASE_STYLE = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #eceef1;
    color: #172b4d;
    font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }
  a { color: #0c66e4; }
  .doc-bar {
    position: sticky;
    top: 0;
    z-index: 5;
    background: rgba(255, 255, 255, .92);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid #dfe1e6;
  }
  .doc-bar-inner {
    max-width: 900px;
    margin: 0 auto;
    padding: 10px 24px;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .doc-brand {
    font-weight: 600;
    color: #44546f;
    text-decoration: none;
    white-space: nowrap;
  }
  .doc-bar-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #172b4d;
    font-weight: 500;
  }
  .doc-bar-meta {
    color: #626f86;
    font-size: 12px;
    white-space: nowrap;
  }
  .doc-bar nav { display: flex; gap: 14px; font-size: 13px; white-space: nowrap; }
  .paper {
    max-width: 900px;
    margin: 24px auto 64px;
    background: #fff;
    border: 1px solid #dfe1e6;
    border-radius: 10px;
    padding: 32px 40px 48px;
    box-shadow: 0 1px 2px rgba(9, 30, 66, .08);
  }
  .empty {
    max-width: 640px;
    margin: 80px auto;
    background: #fff;
    border: 1px solid #dfe1e6;
    border-radius: 10px;
    padding: 32px;
    text-align: center;
  }
  @media (max-width: 720px) {
    .doc-bar-inner { padding: 10px 14px; }
    .doc-bar-meta { display: none; }
    .paper { margin: 0; border: 0; border-radius: 0; padding: 20px 16px 48px; }
  }
  @media print {
    body { background: #fff; }
    .doc-bar { display: none; }
    .paper { margin: 0; padding: 0; border: 0; box-shadow: none; max-width: none; }
  }
`;

function page(title: string, headExtra: string, body: string): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/markup.css">
<style>${BASE_STYLE}</style>
${headExtra}
</head>
<body>
${body}
</body>
</html>`;
}

export function editorPage(): string {
  return page(
    "Markup Studio",
    `<link rel="stylesheet" href="/assets/app.css">`,
    `<div class="app">
  <header class="topbar">
    <a class="brand" href="/" title="Markup Studio">Markup <span>Studio</span></a>
    <input id="title" class="title-input" type="text" placeholder="Заголовок (или возьмем первую строку)" autocomplete="off">
    <div class="segmented" id="type-switch" role="tablist" aria-label="Тип разметки">
      <button type="button" data-type="md" role="tab">Markdown</button>
      <button type="button" data-type="jira" role="tab">Jira</button>
      <button type="button" data-type="redmine" role="tab">Redmine</button>
    </div>
    <div class="flavor-switch" id="flavor-switch" hidden>
      <button type="button" data-flavor="textile" title="Redmine Textile">Textile</button>
      <button type="button" data-flavor="markdown" title="Redmine Markdown">MD</button>
    </div>
    <div class="actions">
      <button type="button" class="btn" id="btn-preview" title="Открыть чистое превью (⌘⇧P)">Превью ↗</button>
      <button type="button" class="btn icon" id="btn-link" title="Копировать ссылку на превью">Ссылка</button>
      <button type="button" class="btn icon" id="btn-copy" title="Копировать текст">Копировать</button>
      <button type="button" class="btn" id="btn-new" title="Новый документ (⌘⌥N)">Новый</button>
      <button type="button" class="btn primary" id="btn-save" title="Сохранить (⌘S)">Сохранить</button>
    </div>
  </header>
  <main class="workspace">
    <aside class="rail" id="rail">
      <div class="rail-head">
        <input id="search" type="search" placeholder="Поиск по текстам…" autocomplete="off">
      </div>
      <ul id="doc-list" class="doc-list"></ul>
      <div class="rail-foot"><span id="doc-count"></span><span class="rail-hint">⌘B свернуть</span></div>
    </aside>
    <section class="editor">
      <div class="banner" id="draft-banner" hidden>
        <span>Есть черновик новее сохраненной версии.</span>
        <button type="button" class="btn small" id="btn-restore">Восстановить</button>
        <button type="button" class="btn small ghost" id="btn-discard-draft">Отклонить</button>
      </div>
      <textarea id="content" spellcheck="false" placeholder="Пиши текст задачи, отчета или заметки…" aria-label="Текст документа"></textarea>
      <div class="statusbar">
        <span id="status">Новый документ</span>
        <span id="counters">0 символов</span>
      </div>
    </section>
    <section class="preview-pane">
      <div class="preview-head">
        <span>Превью</span>
        <span class="badge" id="preview-type">Markdown</span>
      </div>
      <div class="preview-scroll">
        <div class="markup" id="preview" data-type="md"></div>
      </div>
    </section>
  </main>
</div>
<div class="toast" id="toast" hidden></div>
<script type="module" src="/assets/app.js"></script>`,
  );
}

export function previewPage(doc: Doc, html: string): string {
  return page(
    doc.title,
    "",
    `<header class="doc-bar">
  <div class="doc-bar-inner">
    <a class="doc-brand" href="/">Markup Studio</a>
    <span class="doc-bar-title">${escapeHtml(doc.title)}</span>
    <span class="badge type-${doc.type}">${TYPE_LABELS[doc.type]}</span>
    <span class="doc-bar-meta">обновлено ${formatDate(doc.updated)}</span>
    <nav>
      <a href="/?doc=${doc.id}">Редактировать</a>
      <a href="/raw/${doc.id}">Исходник</a>
    </nav>
  </div>
</header>
<main class="paper">
  <article class="markup" data-type="${doc.type}">${html}</article>
</main>`,
  );
}

export function notFoundPage(): string {
  return page(
    "Не найдено",
    "",
    `<div class="empty">
  <h1>Такого текста нет</h1>
  <p>Возможно, ссылка устарела или документ удален.</p>
  <p><a href="/">Открыть Markup Studio</a></p>
</div>`,
  );
}
