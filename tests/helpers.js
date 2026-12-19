/* Shared helpers for the automated tests. */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { loadConfig } = require("../backend/config");
const { createApp, createBackupClient } = require("../backend/app");
const { LocalDiskStorage } = require("../backend/storage/localDiskStorage");

const ALICE = { "X-User-Email": "alice@example.com", "X-User-Name": "Alice" };
const BOB = { "X-User-Email": "bob@example.com", "X-User-Name": "Bob" };

/* ---------- small valid sample files ---------- */
const sample = {
  pdf: () => Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("1 0 obj<<>>endobj\n%%EOF\n")]),
  png: () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]),
  jpg: () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]),
  zip: () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40, 3)]),
  gz:  () => Buffer.concat([Buffer.from([0x1f, 0x8b, 0x08]), Buffer.alloc(20, 4)]),
  txt: (s = "hello disaster recovery\n") => Buffer.from(s),
  json: () => Buffer.from(JSON.stringify({ ok: true, items: [1, 2, 3] })),
};

function tmpDir(prefix = "drtest-") { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }
function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }

/* ---------- fake teammate Backup API (real HTTP server) ---------- */
function startFakeBackupApi() {
  const state = { requests: [], items: [], mode: "ok" };   // mode: ok | down | error500 | noid
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = body ? JSON.parse(body) : null;
      state.requests.push({ method: req.method, url: req.url, headers: req.headers, body: parsed });
      const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (state.mode === "down") return req.socket.destroy();
      if (state.mode === "error500") return send(500, { error: "boom" });
      if (req.method === "POST" && req.url === "/api/backups") {
        if (state.mode === "noid") return send(201, { ok: true });
        const item = Object.assign({ id: "bk-" + (state.items.length + 1) }, parsed);
        state.items.push(item);
        return send(201, { data: item });                    // nested shape on purpose
      }
      if (req.method === "GET" && req.url === "/api/backups") return send(200, { backups: state.items });
      const m = req.url.match(/^\/api\/backups\/([^/]+)$/);
      if (req.method === "GET" && m) {
        const item = state.items.find((i) => i.id === decodeURIComponent(m[1]));
        return item ? send(200, item) : send(404, { error: "not found" });
      }
      send(404, { error: "unknown" });
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    resolve({ state, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) });
  }));
}

/* ---------- build a full app for API tests ---------- */
async function buildTestApp(options = {}) {
  const root = tmpDir();
  const config = loadConfig({}, Object.assign({
    dataDir: path.join(root, "data"),
    metadataFile: path.join(root, "data", "files.json"),
    tmpDir: path.join(root, "tmp"),
    localStorageDir: path.join(root, "store"),
    maxFileSizeMB: 1,
    maxFileSizeBytes: 1024 * 1024,
    uploadRateLimitPerMin: 1000,
    backupApiUrl: options.backupApiUrl || "",
  }, options.config || {}));

  const storage = options.storage || new LocalDiskStorage(config.localStorageDir);
  await storage.ensureReady();

  let server;
  const backupClient = options.backupClient || createBackupClient(config, () => `http://127.0.0.1:${server.address().port}`);
  const app = createApp({ config, storage, backupClient });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));

  return {
    app, config, storage, root, server,
    base: `http://127.0.0.1:${server.address().port}`,
    service: app.locals.service,
    async close() { await new Promise((r) => server.close(r)); rmrf(root); },
  };
}

module.exports = { ALICE, BOB, sample, tmpDir, rmrf, startFakeBackupApi, buildTestApp };
