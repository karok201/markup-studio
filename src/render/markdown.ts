import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false,
});

const renderToken = md.renderer.rules.link_open;

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer");

  return renderToken
    ? renderToken(tokens, idx, options, env, self)
    : self.renderToken(tokens, idx, options);
};

md.core.ruler.after("inline", "task-list", (state) => {
  const tokens = state.tokens;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== "inline" || tokens[i - 1]?.type !== "paragraph_open") {
      continue;
    }

    const item = tokens[i - 2];
    if (item?.type !== "list_item_open") {
      continue;
    }

    const match = /^\[([ xX])\]\s+/.exec(token.content);
    if (!match) {
      continue;
    }

    const checked = match[1].toLowerCase() === "x";
    const first = token.children?.[0];
    if (first?.type === "text") {
      first.content = first.content.replace(/^\[([ xX])\]\s+/, "");
    }

    const checkbox = new state.Token("html_inline", "", 0);
    checkbox.content = `<input type="checkbox" class="task-checkbox" disabled${checked ? " checked" : ""}> `;
    token.children?.unshift(checkbox);

    item.attrJoin("class", "task-list-item");

    for (let j = i - 2; j >= 0; j -= 1) {
      const parent = tokens[j];
      if (parent.type === "bullet_list_open" || parent.type === "ordered_list_open") {
        parent.attrSet("class", "contains-task-list");
        break;
      }
    }
  }
});

export function parseMarkdown(text: string) {
  return md.parse(text, {});
}

export function renderMarkdownTokens(tokens: ReturnType<typeof parseMarkdown>): string {
  return md.renderer.render(tokens, md.options, {});
}

export function renderMarkdown(text: string): string {
  return md.render(text);
}
