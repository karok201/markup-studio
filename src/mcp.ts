import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { DocStore } from "./store";
import type { Doc } from "./types";
import { DOC_TYPES } from "./types";

export interface McpContext {
  store: DocStore;
  baseUrl: () => string;
}

const typeSchema = z.enum(DOC_TYPES);

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function error(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function payload(doc: Doc, baseUrl: string) {
  return {
    id: doc.id,
    title: doc.title,
    type: doc.type,
    created: doc.created,
    updated: doc.updated,
    url: `${baseUrl}/p/${doc.id}`,
    raw_url: `${baseUrl}/raw/${doc.id}`,
    edit_url: `${baseUrl}/?doc=${doc.id}`,
  };
}

export function createMcpServer({ store, baseUrl }: McpContext): McpServer {
  const server = new McpServer(
    { name: "markup-studio", version: "0.1.0" },
    {
      instructions: [
        "Markup Studio keeps text documents in three markup types:",
        "md = Markdown, jira = Jira wiki markup (h2., {{code}}, {code}, ||table||), redmine = Textile.",
        "Always call create_document or update_document to save the text and return the `url` field to the user as a clickable preview link.",
        "Never paste the whole document into the chat when the user asked for it in Markup Studio: create it, then give the link.",
        "list_documents searches existing documents by title and content, get_document reads one back.",
      ].join(" "),
    },
  );

  server.registerTool(
    "create_document",
    {
      title: "Create document",
      description: "Create a new text document and return a preview URL to share with the user.",
      inputSchema: {
        type: typeSchema,
        content: z.string().min(1).describe("Document body in the selected markup"),
        title: z.string().optional().describe("Document title; derived from the first line when omitted"),
      },
    },
    async ({ type, content, title }) => {
      const doc = await store.create({ type, content, title });
      return json(payload(doc, baseUrl()));
    },
  );

  server.registerTool(
    "update_document",
    {
      title: "Update document",
      description: "Replace the content, title or type of an existing document.",
      inputSchema: {
        id: z.string().describe("Document id"),
        content: z.string().optional(),
        title: z.string().optional(),
        type: typeSchema.optional(),
      },
    },
    async ({ id, content, title, type }) => {
      const doc = await store.update(id, { content, title, type });
      if (!doc) {
        return error(`Document ${id} not found`);
      }

      return json(payload(doc, baseUrl()));
    },
  );

  server.registerTool(
    "get_document",
    {
      title: "Get document",
      description: "Read one document by id, as raw text or as rendered HTML.",
      inputSchema: {
        id: z.string(),
        format: z.enum(["raw", "rendered"]).optional().describe("raw returns the source, rendered returns HTML"),
      },
    },
    async ({ id, format }) => {
      const doc = await store.get(id);
      if (!doc) {
        return error(`Document ${id} not found`);
      }

      if (format === "rendered") {
        const { render } = await import("./render");
        return json({ ...payload(doc, baseUrl()), html: render(doc.type, doc.content) });
      }

      return json({ ...payload(doc, baseUrl()), content: doc.content });
    },
  );

  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description: "List saved documents, newest first. Filter by type or search text in title and content.",
      inputSchema: {
        type: typeSchema.optional(),
        query: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ type, query, limit }) => {
      const docs = await store.list({ type, query, limit });
      return json({
        count: docs.length,
        documents: docs.map((doc) => ({
          id: doc.id,
          title: doc.title,
          type: doc.type,
          updated: doc.updated,
          url: `${baseUrl()}/p/${doc.id}`,
        })),
      });
    },
  );

  server.registerTool(
    "delete_document",
    {
      title: "Delete document",
      description: "Delete a document permanently.",
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      const removed = await store.remove(id);
      return removed ? json({ deleted: id }) : error(`Document ${id} not found`);
    },
  );

  return server;
}
