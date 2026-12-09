import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DocStore } from "../src/store";

let dir: string;
let store: DocStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "markup-store-"));
  store = new DocStore(dir);
  await store.init();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("doc store", () => {
  test("creates a document and derives its title from the first line", async () => {
    const doc = await store.create({ type: "jira", content: "h2. Суть\n\nТекст" });

    expect(doc.id).toHaveLength(10);
    expect(doc.title).toBe("Суть");
    expect(doc.type).toBe("jira");

    const saved = await store.get(doc.id);
    expect(saved?.content).toBe("h2. Суть\n\nТекст");
  });

  test("keeps multiline content and quotes in the title", async () => {
    const doc = await store.create({
      type: "md",
      content: "# Разбор: DOC-1\n\nстрока\n\nеще",
      title: "Отчет: \"кавычки\" и двоеточия",
    });

    const saved = await store.get(doc.id);
    expect(saved?.title).toBe("Отчет: \"кавычки\" и двоеточия");
    expect(saved?.content).toContain("Разбор: DOC-1");
  });

  test("updates content and keeps created timestamp", async () => {
    const doc = await store.create({ type: "md", content: "старый текст" });
    const updated = await store.update(doc.id, { content: "новый текст" });

    expect(updated?.content).toBe("новый текст");
    expect(updated?.created).toBe(doc.created);
    expect(new Date(updated!.updated).getTime()).toBeGreaterThanOrEqual(
      new Date(doc.updated).getTime(),
    );
  });

  test("lists documents newest first and filters by query", async () => {
    const first = await store.create({ type: "md", content: "первый про релиз" });
    const second = await store.create({ type: "jira", content: "второй про задачу" });
    await Bun.sleep(5);
    await store.update(first.id, { content: "первый про релиз обновлен" });

    const all = await store.list();
    expect(all[0]?.id).toBe(first.id);
    expect(all.map((doc) => doc.id)).toContain(second.id);

    const found = await store.list({ query: "задачу" });
    expect(found.map((doc) => doc.id)).toEqual([second.id]);

    const byType = await store.list({ type: "md" });
    expect(byType.map((doc) => doc.id)).toEqual([first.id]);
  });

  test("deletes documents and ignores invalid ids", async () => {
    const doc = await store.create({ type: "md", content: "удалить" });

    expect(await store.remove(doc.id)).toBe(true);
    expect(await store.get(doc.id)).toBeNull();
    expect(await store.remove("../etc/passwd")).toBe(false);
    expect(await store.get("../etc/passwd")).toBeNull();
  });
});
