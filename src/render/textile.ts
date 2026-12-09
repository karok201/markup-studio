import textile from "textile-js";
import { renderMarkdown } from "./markdown";

const parser = textile as unknown as {
  convert(input: string, options?: Record<string, unknown>): string;
};

export function renderTextile(text: string): string {
  const html = parser.convert(text, { breaks: false });

  // Textile interprets VARCHAR(36) as an acronym and hides the size in the title attribute.
  return html.replace(
    /<acronym title="(\d+)"><span class="caps">([^<]+)<\/span><\/acronym>/g,
    "$2($1)",
  );
}

export function renderRedmineMarkdown(text: string): string {
  return renderMarkdown(text);
}
