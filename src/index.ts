import { createApp } from "./app";
import { DocStore } from "./store";

const PORT = Number(process.env.PORT ?? 18770);
const HOST = process.env.HOST ?? "127.0.0.1";
const BASE_URL = process.env.BASE_URL ?? `http://${HOST}:${PORT}`;

const store = new DocStore();
await store.init();

const app = createApp(store, () => BASE_URL);

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  idleTimeout: 60,
  fetch: app.fetch,
});

console.log(`[markup-studio] listening on ${BASE_URL}`);
console.log(`[markup-studio] data dir: ${process.env.DATA_DIR ?? "data/docs"}`);

process.on("SIGINT", () => {
  server.stop();
  process.exit(0);
});
