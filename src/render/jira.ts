import { markupToHTML } from "@thornfe/jiramark";
import { escapeHtml } from "../html";

const SPECIAL: Record<number, string> = {
  0x26: "&amp;",
  0x3c: "&lt;",
  0x3e: "&gt;",
  0x22: "&quot;",
  0x27: "&#39;",
};

function decodeEntities(html: string): string {
  return html.replace(/&#(\d+);/g, (match, code) => {
    const point = Number(code);
    if (!Number.isFinite(point) || point < 0x20 || point > 0x10ffff) {
      return match;
    }

    if (SPECIAL[point]) {
      return SPECIAL[point];
    }

    return String.fromCodePoint(point);
  });
}

export function renderJira(text: string): string {
  try {
    return decodeEntities(markupToHTML(text));
  } catch (error) {
    console.error("[markup-studio] jira render failed", error);
    return `<pre class="render-error">${escapeHtml(text)}</pre>`;
  }
}
