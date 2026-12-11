import { Hono } from "hono";
import { join, resolve, sep } from "node:path";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp";
import { convertMarkup } from "./convert";
import { createMcpServer } from "./mcp";
import { render, type RedmineFlavor } from "./render";
import type { DocStore } from "./store";
import { editorPage, notFoundPage, previewPage } from "./templates";
import { isDocType, type DocType } from "./types";

const ASSETS_DIR = resolve(join(import.meta.dir, "..", "assets"));

const MIME: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function flavorOf(value: unknown): RedmineFlavor {
  return value === "markdown" ? "markdown" : "textile";
}

export function createApp(store: DocStore, baseUrl: () => string) {
  const app = new Hono();

  app.get("/", (c) => c.html(editorPage()));

  app.get("/health", (c) => c.json({ ok: true }));

  app.get("/p/:id", async (c) => {
    const doc = await store.get(c.req.param("id"));
    if (!doc) {
      return c.html(notFoundPage(), 404);
    }

    return c.html(previewPage(doc, render(doc.type, doc.content)));
  });

  app.get("/raw/:id", async (c) => {
    const doc = await store.get(c.req.param("id"));
    if (!doc) {
      return c.text("Not found", 404);
    }

    return c.text(doc.content, 200, { "content-type": "text/plain; charset=utf-8" });
  });

  app.get("/api/docs", async (c) => {
    const type = c.req.query("type");
    const query = c.req.query("query") ?? undefined;
    const limit = Number(c.req.query("limit") ?? 0) || undefined;

    const docs = await store.list({
      type: type && isDocType(type) ? type : undefined,
      query,
      limit,
    });

    return c.json({ docs });
  });

  app.post("/api/docs", async (c) => {
    const body = await c.req.json<{ type?: string; content?: string; title?: string }>();
    if (!body.type || !isDocType(body.type)) {
      return c.json({ error: "type must be one of: md, jira, redmine" }, 400);
    }

    if (typeof body.content !== "string") {
      return c.json({ error: "content is required" }, 400);
    }

    const doc = await store.create({ type: body.type, content: body.content, title: body.title });
    return c.json(doc, 201);
  });

  app.get("/api/docs/:id", async (c) => {
    const doc = await store.get(c.req.param("id"));
    return doc ? c.json(doc) : c.json({ error: "not found" }, 404);
  });

  app.put("/api/docs/:id", async (c) => {
    const body = await c.req.json<{ type?: string; content?: string; title?: string }>();
    if (body.type !== undefined && !isDocType(body.type)) {
      return c.json({ error: "type must be one of: md, jira, redmine" }, 400);
    }

    const doc = await store.update(c.req.param("id"), {
      type: body.type as DocType | undefined,
      content: body.content,
      title: body.title,
    });

    return doc ? c.json(doc) : c.json({ error: "not found" }, 404);
  });

  app.delete("/api/docs/:id", async (c) => {
    const removed = await store.remove(c.req.param("id"));
    return removed ? c.json({ deleted: true }) : c.json({ error: "not found" }, 404);
  });

  app.post("/api/preview", async (c) => {
    const body = await c.req.json<{ type?: string; content?: string; flavor?: string }>();
    if (!body.type || !isDocType(body.type)) {
      return c.json({ error: "type must be one of: md, jira, redmine" }, 400);
    }

    return c.json({
      html: render(body.type, body.content ?? "", { flavor: flavorOf(body.flavor) }),
    });
  });

  app.post("/api/convert", async (c) => {
    const body = await c.req.json<{ from?: string; to?: string; content?: string }>();
    if (!body.from || !isDocType(body.from) || !body.to || !isDocType(body.to)) {
      return c.json({ error: "from and to must be one of: md, jira, redmine" }, 400);
    }

    if (typeof body.content !== "string") {
      return c.json({ error: "content is required" }, 400);
    }

    return c.json({ content: convertMarkup(body.from, body.to, body.content) });
  });

  app.all("/mcp", async (c) => {
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const server = createMcpServer({ store, baseUrl });
    await server.connect(transport);

    return transport.handleRequest(c.req.raw);
  });

  app.get("/assets/*", async (c) => {
    const name = decodeURIComponent(c.req.path.slice("/assets/".length));
    const filePath = resolve(ASSETS_DIR, name);

    if (filePath !== ASSETS_DIR && !filePath.startsWith(ASSETS_DIR + sep)) {
      return c.notFound();
    }

    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      return c.notFound();
    }

    const extension = filePath.slice(filePath.lastIndexOf("."));
    return new Response(file, {
      headers: {
        "content-type": MIME[extension] ?? "application/octet-stream",
        "cache-control": "no-cache",
      },
    });
  });

  app.onError((err, c) => {
    console.error("[markup-studio]", err);
    return c.json({ error: err.message }, 500);
  });

  return app;
}
