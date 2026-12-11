import { describe, expect, test } from "bun:test";
import { convertMarkup } from "../src/convert";

describe("markup conversion", () => {
  test("returns the same text for the same type", () => {
    expect(convertMarkup("jira", "jira", "h2. Суть")).toBe("h2. Суть");
  });

  test("converts jira wiki to markdown", () => {
    const md = convertMarkup(
      "jira",
      "md",
      [
        "h2. Суть",
        "",
        "*жирный* и {{код}}",
        "",
        "||A||B||",
        "|1|2|",
        "",
        "{code:sql}",
        "SELECT 1;",
        "{code}",
        "",
        "* пункт",
        "** вложенный",
      ].join("\n"),
    );

    expect(md).toContain("## Суть");
    expect(md).toContain("**жирный**");
    expect(md).toContain("`код`");
    expect(md).toContain("|A|B|");
    expect(md).toContain("```sql");
    expect(md).toContain("* пункт");
  });

  test("converts markdown to jira wiki", () => {
    const jira = convertMarkup(
      "md",
      "jira",
      [
        "## Суть",
        "",
        "**жирный** и `код`",
        "",
        "- пункт",
        "  - вложенный",
        "",
        "| A | B |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "```sql",
        "SELECT 1;",
        "```",
      ].join("\n"),
    );

    expect(jira).toContain("h2. Суть");
    expect(jira).toContain("*жирный*");
    expect(jira).toContain("{{код}}");
    expect(jira).toContain("* пункт");
    expect(jira).toContain("** вложенный");
    expect(jira).toContain("|| A || B ||");
    expect(jira).toContain("{code:sql}");
  });

  test("converts redmine textile to markdown", () => {
    const md = convertMarkup(
      "redmine",
      "md",
      [
        "h2. Заголовок",
        "",
        "*жирный* и @код@",
        "",
        "|_. Поле|_. Тип|",
        "|uuid|VARCHAR(36)|",
        "",
        "bc. SELECT 1;",
        "",
        "\"ссылка\":https://example.com",
      ].join("\n"),
    );

    expect(md).toContain("## Заголовок");
    expect(md).toContain("**жирный**");
    expect(md).toContain("`код`");
    expect(md).toContain("| Поле | Тип |");
    expect(md).toContain("VARCHAR(36)");
    expect(md).toContain("```");
    expect(md).toContain("[ссылка](https://example.com)");
  });

  test("converts markdown to redmine textile", () => {
    const textile = convertMarkup(
      "md",
      "redmine",
      [
        "## Заголовок",
        "",
        "**жирный** и `код`",
        "",
        "- пункт",
        "  - вложенный",
        "",
        "| Поле | Тип |",
        "|---|---|",
        "| uuid | VARCHAR(36) |",
        "",
        "```sql",
        "SELECT 1;",
        "```",
        "",
        "[ссылка](https://example.com)",
      ].join("\n"),
    );

    expect(textile).toContain("h2. Заголовок");
    expect(textile).toContain("*жирный*");
    expect(textile).toContain("@код@");
    expect(textile).toContain("* пункт");
    expect(textile).toContain("** вложенный");
    expect(textile).toContain("|_. Поле|_. Тип|");
    expect(textile).toContain("<pre><code class=\"language-sql\">");
    expect(textile).toContain("\"ссылка\":https://example.com");
  });

  test("converts jira panels and quotes", () => {
    const md = convertMarkup(
      "jira",
      "md",
      "{panel:title=Важно}\nТекст\n\n* пункт\n{panel}\n\n{quote}\nЦитата\n{quote}",
    );

    expect(md).toContain("**Важно**");
    expect(md).toContain("> Текст");
    expect(md).toContain("> * пункт");
    expect(md).toContain("> Цитата");
  });

  test("converts a jira panel to a textile quote", () => {
    const textile = convertMarkup(
      "jira",
      "redmine",
      "{panel:title=Важно}\nТекст\n\n* пункт\n{panel}",
    );

    expect(textile).toContain("*Важно*");
    expect(textile).toContain("<blockquote>");
    expect(textile).toContain("<li>пункт</li>");
  });

  test("converts a chain jira to redmine", () => {
    const textile = convertMarkup("jira", "redmine", "h2. Суть\n\n*жирный* и {{код}}");

    expect(textile).toContain("h2. Суть");
    expect(textile).toContain("*жирный*");
    expect(textile).toContain("@код@");
  });
});
