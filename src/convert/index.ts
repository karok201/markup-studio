import jira2md from "jira2md";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { escapeHtml } from "../html";
import { parseMarkdown, renderMarkdownTokens } from "../render/markdown";
import { renderTextile } from "../render/textile";
import type { DocType } from "../types";

const jira = jira2md as unknown as {
  to_markdown(input: string): string;
  to_jira(input: string): string;
};

type MarkdownToken = ReturnType<typeof parseMarkdown>[number];

const turndown = new TurndownService({
  headingStyle: "atx",
  hr: "---",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  fence: "```",
  emDelimiter: "*",
  strongDelimiter: "**",
  linkStyle: "inlined",
});

turndown.use(gfm);

function textileToMarkdown(text: string): string {
  return turndown.turndown(renderTextile(text)).trim();
}

function inlineToTextile(tokens: MarkdownToken[] | null): string {
  if (!tokens) {
    return "";
  }

  let out = "";
  const links: string[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text":
      case "html_inline":
        out += token.content;
        break;
      case "strong_open":
      case "strong_close":
        out += "*";
        break;
      case "em_open":
      case "em_close":
        out += "_";
        break;
      case "s_open":
      case "s_close":
        out += "-";
        break;
      case "code_inline":
        out += `@${token.content}@`;
        break;
      case "link_open":
        links.push(String(token.attrGet("href") ?? ""));
        out += "\"";
        break;
      case "link_close":
        out += `":${links.pop() ?? ""}`;
        break;
      case "image": {
        const src = String(token.attrGet("src") ?? "");
        const alt = token.content || String(token.attrGet("alt") ?? "");
        out += `!${src}${alt ? `(${alt})` : ""}!`;
        break;
      }
      case "softbreak":
      case "hardbreak":
        out += "\n";
        break;
      default:
        out += token.content ?? "";
    }
  }

  return out;
}

function tableToTextile(tokens: MarkdownToken[], start: number): { text: string; next: number } {
  let index = start + 1;
  let out = "";
  let row: string[] = [];

  while (index < tokens.length && tokens[index].type !== "table_close") {
    const token = tokens[index];

    if (token.type === "tr_open") {
      row = [];
      index += 1;
      continue;
    }

    if (token.type === "th_open" || token.type === "td_open") {
      const header = token.type === "th_open";
      index += 1;

      let cell = "";
      if (tokens[index]?.type === "inline") {
        cell = inlineToTextile(tokens[index].children);
        index += 1;
      }

      if (tokens[index]?.type === "th_close" || tokens[index]?.type === "td_close") {
        index += 1;
      }

      const prefix = header ? "_. " : "";
      row.push(prefix + cell.replaceAll("|", "&#124;").replaceAll("\n", " "));
      continue;
    }

    if (token.type === "tr_close") {
      out += `|${row.join("|")}|\n`;
      index += 1;
      continue;
    }

    index += 1;
  }

  if (tokens[index]?.type === "table_close") {
    index += 1;
  }

  return { text: `${out}\n`, next: index };
}

function tokensToTextile(tokens: MarkdownToken[]): string {
  let out = "";
  let index = 0;
  let inListItem = false;
  const lists: Array<"ul" | "ol"> = [];

  while (index < tokens.length) {
    const token = tokens[index];

    switch (token.type) {
      case "heading_open": {
        const level = Number(token.tag.slice(1)) || 1;
        out += `h${level}. `;
        index += 1;

        if (tokens[index]?.type === "inline") {
          out += inlineToTextile(tokens[index].children);
          index += 1;
        }

        if (tokens[index]?.type === "heading_close") {
          index += 1;
        }

        out += "\n\n";
        continue;
      }

      case "paragraph_open": {
        index += 1;

        if (tokens[index]?.type === "inline") {
          out += inlineToTextile(tokens[index].children);
          index += 1;
        }

        if (tokens[index]?.type === "paragraph_close") {
          index += 1;
        }

        out += inListItem ? "\n" : "\n\n";
        continue;
      }

      case "fence":
      case "code_block": {
        const language = token.info.trim().split(/\s+/)[0] ?? "";
        const className = language ? ` class="language-${language}"` : "";
        out += `<pre><code${className}>${escapeHtml(token.content)}</code></pre>\n\n`;
        index += 1;
        continue;
      }

      case "blockquote_open": {
        let depth = 1;
        let end = index + 1;

        while (end < tokens.length) {
          if (tokens[end].type === "blockquote_open") {
            depth += 1;
          } else if (tokens[end].type === "blockquote_close") {
            depth -= 1;
            if (depth === 0) {
              break;
            }
          }
          end += 1;
        }

        const inner = tokens.slice(index + 1, end);
        out += `<blockquote>${renderMarkdownTokens(inner)}</blockquote>\n\n`;
        index = end + 1;
        continue;
      }

      case "bullet_list_open":
        lists.push("ul");
        index += 1;
        continue;

      case "ordered_list_open":
        lists.push("ol");
        index += 1;
        continue;

      case "bullet_list_close":
      case "ordered_list_close":
        lists.pop();
        index += 1;
        if (lists.length === 0) {
          out += "\n";
        }
        continue;

      case "list_item_open": {
        const depth = Math.max(1, lists.length);
        const marker = (lists[lists.length - 1] === "ol" ? "#" : "*").repeat(depth);
        out += `${marker} `;
        inListItem = true;
        index += 1;
        continue;
      }

      case "list_item_close":
        if (!out.endsWith("\n")) {
          out += "\n";
        }
        inListItem = lists.length > 1;
        index += 1;
        continue;

      case "table_open": {
        const table = tableToTextile(tokens, index);
        out += table.text;
        index = table.next;
        continue;
      }

      case "hr":
        out += "<hr />\n\n";
        index += 1;
        continue;

      case "html_block":
        out += `${token.content}\n\n`;
        index += 1;
        continue;

      case "inline":
        out += inlineToTextile(token.children);
        index += 1;
        continue;

      default:
        index += 1;
    }
  }

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

function tidyMarkdown(markdown: string): string {
  return markdown
    .replace(/^([ \t]*)([-*+])\s{3,}/gm, "$1$2 ")
    .replace(/^([ \t]*)(\d+\.)\s{2,}/gm, "$1$2 ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface JiraBlock {
  title: string;
  body: string;
}

function jiraToMarkdown(text: string): string {
  const blocks: JiraBlock[] = [];

  let source = text.replace(
    /\{panel(?::([^}]*))?\}([\s\S]*?)\{panel\}/g,
    (_match, params: string | undefined, body: string) => {
      const title = params?.match(/(?:^|\|)title=([^|}]+)/)?.[1]?.trim() ?? "";
      blocks.push({ title, body: body.trim() });
      return `jirablockplaceholder${blocks.length - 1}x`;
    },
  );

  source = source.replace(/\{quote\}([\s\S]*?)\{quote\}/g, (_match, body: string) => {
    blocks.push({ title: "", body: body.trim() });
    return `jirablockplaceholder${blocks.length - 1}x`;
  });

  let markdown = jira.to_markdown(source);

  for (const [index, block] of blocks.entries()) {
    const body = jira.to_markdown(block.body).trim();
    const quoted = body
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const title = block.title ? `**${block.title}**\n\n` : "";

    markdown = markdown.replace(
      `jirablockplaceholder${index}x`,
      `\n\n${title}${quoted}\n\n`,
    );
  }

  return tidyMarkdown(markdown);
}

function normalizeMarkdownBullets(markdown: string): string {
  let inFence = false;

  return markdown
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        inFence = !inFence;
        return line;
      }

      if (inFence) {
        return line;
      }

      return line.replace(/^(\s*)[-+]\s+/, "$1* ");
    })
    .join("\n");
}

function tidyJira(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];

  for (const line of lines) {
    if (line.startsWith("||") && out.length > 0 && out[out.length - 1].trim() !== "") {
      out.push("");
    }
    out.push(line);
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function markdownToTextile(text: string): string {
  return tokensToTextile(parseMarkdown(text));
}

function toMarkdown(from: DocType, text: string): string {
  if (from === "md") {
    return text;
  }

  if (from === "jira") {
    return jiraToMarkdown(text);
  }

  return tidyMarkdown(textileToMarkdown(text));
}

function fromMarkdown(to: DocType, markdown: string): string {
  if (to === "md") {
    return markdown;
  }

  if (to === "jira") {
    return tidyJira(jira.to_jira(normalizeMarkdownBullets(markdown)));
  }

  return markdownToTextile(markdown);
}

export function convertMarkup(from: DocType, to: DocType, text: string): string {
  if (from === to) {
    return text;
  }

  return fromMarkdown(to, toMarkdown(from, text)).trim();
}
