import { describe, expect, test } from "bun:test";
import { render } from "../src/render";

describe("markdown", () => {
  test("renders headings, tables and task lists", () => {
    const html = render(
      "md",
      "# Заголовок\n\n- [x] готово\n- [ ] в работе\n\n| A | B |\n|---|---|\n| 1 | 2 |",
    );

    expect(html).toContain("<h1>Заголовок</h1>");
    expect(html).toContain("contains-task-list");
    expect(html).toContain("checked");
    expect(html).toContain("<th>A</th>");
  });

  test("keeps raw html from the source", () => {
    const html = render("md", "<details><summary>Спойлер</summary>Текст</details>");

    expect(html).toContain("<details>");
  });
});

describe("jira wiki", () => {
  const html = render(
    "jira",
    [
      "h2. Суть",
      "",
      "Запрос получает {{uuid}}.",
      "",
      "||Поле||Тип||",
      "|uuid|VARCHAR(36)|",
      "",
      "{code:sql}",
      "SELECT 1;",
      "{code}",
      "",
      "{panel:title=Важно}",
      "Сначала WASP.",
      "{panel}",
      "",
      "* пункт",
    ].join("\n"),
  );

  test("renders headings, inline code and lists", () => {
    expect(html).toContain("<h2>Суть</h2>");
    expect(html).toContain("<code>uuid</code>");
    expect(html).toContain("<li>пункт</li>");
  });

  test("renders tables, code blocks and panels", () => {
    expect(html).toContain("<table>");
    expect(html).toContain("<th>Поле</th>");
    expect(html).toContain("class=\"code panel");
    expect(html).toContain("class=\"panel");
    expect(html).toContain("Сначала WASP.");
  });

  test("decodes cyrillic entities", () => {
    expect(html).not.toContain("&#1057;");
  });

  test("falls back to plain text when the parser fails", () => {
    const broken = render("jira", "{panel:title=x}");
    expect(broken).toContain("<pre");
  });
});

describe("redmine textile", () => {
  test("renders textile headings, emphasis, tables and code", () => {
    const html = render(
      "redmine",
      [
        "h2. Заголовок",
        "",
        "*жирный* и _курсив_ и @код@",
        "",
        "|_. Поле|_. Тип|",
        "|uuid|VARCHAR(36)|",
        "",
        "bc. ALTER TABLE t;",
      ].join("\n"),
    );

    expect(html).toContain("<h2>Заголовок</h2>");
    expect(html).toContain("<strong>жирный</strong>");
    expect(html).toContain("<th>Поле</th>");
    expect(html).toContain("VARCHAR(36)");
  });

  test("supports switch to markdown preview", () => {
    const html = render("redmine", "## Заголовок", { flavor: "markdown" });

    expect(html).toContain("<h2>Заголовок</h2>");
  });
});
