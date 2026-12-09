import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDocType, type Doc, type DocMeta, type DocType } from "./types";

const ID_RE = /^[a-z0-9]{4,32}$/;
const DEFAULT_DIR = join(import.meta.dir, "..", "data", "docs");

export interface CreateInput {
  type: DocType;
  content: string;
  title?: string;
}

export interface UpdateInput {
  type?: DocType;
  content?: string;
  title?: string;
}

export interface ListOptions {
  type?: DocType;
  query?: string;
  limit?: number;
}

export function deriveTitle(content: string): string {
  const line = content
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.length > 0) ?? "";

  const cleaned = line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^h[1-6]\.\s*/i, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/^[-=]{3,}$/, "")
    .trim();

  return (cleaned || "Без названия").slice(0, 120);
}

function serializeDoc(doc: Doc): string {
  const head = [
    "---",
    `id: ${doc.id}`,
    `title: ${JSON.stringify(doc.title)}`,
    `type: ${doc.type}`,
    `created: ${doc.created}`,
    `updated: ${doc.updated}`,
    "---",
  ].join("\n");

  return `${head}\n${doc.content}`;
}

function parseDoc(raw: string): Doc | null {
  if (!raw.startsWith("---\n")) {
    return null;
  }

  const end = raw.indexOf("\n---\n", 3);
  if (end === -1) {
    return null;
  }

  const meta: Record<string, string> = {};
  for (const line of raw.slice(4, end).split("\n")) {
    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (value.startsWith("\"")) {
      try {
        value = JSON.parse(value);
      } catch {
        // keep raw value
      }
    }

    meta[key] = value;
  }

  if (!meta.id || !meta.type || !isDocType(meta.type)) {
    return null;
  }

  return {
    id: meta.id,
    title: meta.title || deriveTitle(raw.slice(end + 5)),
    type: meta.type,
    created: meta.created || meta.updated || new Date().toISOString(),
    updated: meta.updated || meta.created || new Date().toISOString(),
    content: raw.slice(end + 5),
  };
}

function toMeta(doc: Doc): DocMeta {
  const { content: _content, ...meta } = doc;
  return meta;
}

export class DocStore {
  private readonly dir: string;

  constructor(dir: string = process.env.DATA_DIR ?? DEFAULT_DIR) {
    this.dir = dir;
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  private file(id: string): string {
    if (!ID_RE.test(id)) {
      throw new Error(`Invalid document id: ${id}`);
    }

    return join(this.dir, `${id}.md`);
  }

  async list(options: ListOptions = {}): Promise<DocMeta[]> {
    const names = (await readdir(this.dir)).filter((name) => name.endsWith(".md"));
    const query = options.query?.trim().toLowerCase();

    const docs = await Promise.all(
      names.map(async (name) => {
        const raw = await readFile(join(this.dir, name), "utf8").catch(() => "");
        return parseDoc(raw);
      }),
    );

    const result = docs
      .filter((doc): doc is Doc => doc !== null)
      .filter((doc) => (options.type ? doc.type === options.type : true))
      .filter((doc) => (query ? `${doc.title}\n${doc.content}`.toLowerCase().includes(query) : true))
      .map(toMeta)
      .sort(
        (a, b) =>
          b.updated.localeCompare(a.updated) ||
          b.created.localeCompare(a.created) ||
          b.id.localeCompare(a.id),
      );

    return options.limit ? result.slice(0, options.limit) : result;
  }

  async get(id: string): Promise<Doc | null> {
    let raw: string;
    try {
      raw = await readFile(this.file(id), "utf8");
    } catch {
      return null;
    }

    return parseDoc(raw);
  }

  async create(input: CreateInput): Promise<Doc> {
    const now = new Date().toISOString();
    const doc: Doc = {
      id: randomUUID().replaceAll("-", "").slice(0, 10),
      title: (input.title?.trim() || deriveTitle(input.content)).slice(0, 200),
      type: input.type,
      created: now,
      updated: now,
      content: input.content,
    };

    await this.write(doc);
    return doc;
  }

  async update(id: string, patch: UpdateInput): Promise<Doc | null> {
    const existing = await this.get(id);
    if (!existing) {
      return null;
    }

    const content = patch.content ?? existing.content;
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    const updatedAt = new Date(
      Math.max(Date.now(), new Date(existing.updated).getTime() + 1),
    ).toISOString();

    const doc: Doc = {
      ...existing,
      content,
      title: title || deriveTitle(content),
      type: patch.type ?? existing.type,
      updated: updatedAt,
    };

    await this.write(doc);
    return doc;
  }

  async remove(id: string): Promise<boolean> {
    try {
      await unlink(this.file(id));
      return true;
    } catch {
      return false;
    }
  }

  private async write(doc: Doc): Promise<void> {
    const target = this.file(doc.id);
    const temp = `${target}.tmp-${randomUUID()}`;

    await writeFile(temp, serializeDoc(doc), "utf8");
    await rename(temp, target);
  }
}
