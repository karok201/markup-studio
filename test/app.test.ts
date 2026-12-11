import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app";
import { DocStore } from "../src/store";

let dir: string;
let server: ReturnType<typeof Bun.serve>;
let base: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "markup-app-"));
  const store = new DocStore(dir);
  await store.init();

  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: createApp(store, () => base).fetch,
  });

  base = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  server.stop(true);
  await rm(dir, { recursive: true, force: true });
});

async function rpc(method: string, params: unknown, id = 1) {
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  expect(response.ok).toBe(true);
  return response.json();
}

describe("http api", () => {
  test("serves the editor shell", async () => {
    const response = await fetch(base);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain("Markup Studio");
    expect(html).toContain("id=\"content\"");
  });

  test("creates, renders and deletes a document", async () => {
    const createResponse = await fetch(`${base}/api/docs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "md", content: "# Заголовок\n\nтекст" }),
    });
    const doc = await createResponse.json();

    expect(createResponse.status).toBe(201);
    expect(doc.title).toBe("Заголовок");

    const preview = await fetch(`${base}/p/${doc.id}`);
    const previewHtml = await preview.text();
    expect(previewHtml).toContain("<h1>Заголовок</h1>");

    const raw = await fetch(`${base}/raw/${doc.id}`);
    expect(await raw.text()).toBe("# Заголовок\n\nтекст");

    const removeResponse = await fetch(`${base}/api/docs/${doc.id}`, { method: "DELETE" });
    expect(removeResponse.status).toBe(200);

    const missing = await fetch(`${base}/p/${doc.id}`);
    expect(missing.status).toBe(404);
  });

  test("filters documents by query", async () => {
    await fetch(`${base}/api/docs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "jira", content: "h2. Релиз\n\nвыкатка в пятницу" }),
    });

    const response = await fetch(`${base}/api/docs?query=${encodeURIComponent("пятницу")}`);
    const data = await response.json();

    expect(data.docs).toHaveLength(1);
    expect(data.docs[0].title).toBe("Релиз");
  });

  test("previews markup without saving", async () => {
    const response = await fetch(`${base}/api/preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "redmine", content: "h2. Смета\n\n*важно*" }),
    });
    const data = await response.json();

    expect(data.html).toContain("<h2>Смета</h2>");
    expect(data.html).toContain("<strong>важно</strong>");
  });

  test("converts markup between types", async () => {
    const response = await fetch(`${base}/api/convert`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: "jira", to: "md", content: "h2. Суть\n\n*жирный*" }),
    });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.content).toContain("## Суть");
    expect(data.content).toContain("**жирный**");
  });

  test("rejects unknown conversion types", async () => {
    const response = await fetch(`${base}/api/convert`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: "jira", to: "unknown", content: "h2. Суть" }),
    });

    expect(response.status).toBe(400);
  });
});

describe("mcp", () => {
  test("initializes and lists tools", async () => {
    const init = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });

    expect(init.result.serverInfo.name).toBe("markup-studio");

    const tools = await rpc("tools/list", {}, 2);
    const names = tools.result.tools.map((tool: { name: string }) => tool.name);

    expect(names).toContain("create_document");
    expect(names).toContain("get_document");
    expect(names).toContain("list_documents");
  });

  test("creates a jira document and returns a working preview link", async () => {
    const call = await rpc(
      "tools/call",
      {
        name: "create_document",
        arguments: {
          type: "jira",
          title: "Отчет по релизу",
          content: "h2. Суть\n\n{panel:title=Важно}\nВыкатка в пятницу.\n{panel}",
        },
      },
      3,
    );

    const payload = JSON.parse(call.result.content[0].text);
    expect(payload.url).toBe(`${base}/p/${payload.id}`);

    const preview = await fetch(payload.url);
    const html = await preview.text();

    expect(html).toContain("<h2>Суть</h2>");
    expect(html).toContain("Выкатка в пятницу.");
    expect(html).toContain("class=\"panel");
  });

  test("lists and reads back documents", async () => {
    const list = await rpc("tools/call", { name: "list_documents", arguments: {} }, 4);
    const listed = JSON.parse(list.result.content[0].text);

    expect(listed.documents.length).toBeGreaterThan(0);

    const id = listed.documents[0].id;
    const get = await rpc("tools/call", { name: "get_document", arguments: { id } }, 5);
    const doc = JSON.parse(get.result.content[0].text);

    expect(doc.content.length).toBeGreaterThan(0);
    expect(doc.title).toBeTruthy();
  });
});
