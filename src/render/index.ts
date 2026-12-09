import type { DocType } from "../types";
import { renderJira } from "./jira";
import { renderMarkdown } from "./markdown";
import { renderRedmineMarkdown, renderTextile } from "./textile";

export type RedmineFlavor = "textile" | "markdown";

export interface RenderOptions {
  flavor?: RedmineFlavor;
}

export function render(type: DocType, text: string, options: RenderOptions = {}): string {
  switch (type) {
    case "md":
      return renderMarkdown(text);
    case "jira":
      return renderJira(text);
    case "redmine":
      return options.flavor === "markdown" ? renderRedmineMarkdown(text) : renderTextile(text);
    default:
      return renderMarkdown(text);
  }
}
