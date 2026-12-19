/* ==========================================================
   app.js - builds the Express app. Kept separate from server.js
   so the automated tests can create the app without opening a port.
   ========================================================== */
const fs = require("fs");
const path = require("path");
const express = require("express");
const { HttpError } = require("./utils/errors");
const { MetadataStore } = require("./services/metadataStore");
const { FileService } = require("./services/fileService");
const { BackupClient } = require("./integrations/backupClient");
const { createMockBackupApi } = require("./integrations/mockBackupApi");
const { createFilesRouter } = require("./routes/files");

const STATIC_OK = /^\/[A-Za-z0-9_\-]+\.(html|css|js)$/;

function createApp({ config, storage, backupClient, store }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);

  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    next();
  });

  // ---- minimal CORS (only for pages that are not served by this server) ----
  app.use("/api", (req, res, next) => {
    const origin = req.get("origin");
    if (origin && config.corsOrigins.includes(origin)) {
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Vary": "Origin",
        "Access-Control-Allow-Headers": "Content-Type, X-User-Email, X-User-Name",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      });
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  // ---- Backup API: the teammate's real route if it exists, else the dev mock ----
  const realBackupRoute = path.join(__dirname, "routes", "backups.js");
  let backupMode;
  if (config.backupApiUrl) {
    backupMode = "external";
  } else if (fs.existsSync(realBackupRoute)) {
    const mod = require(realBackupRoute);
    const router = typeof mod === "function" ? mod : (mod.router || mod.default || mod);
    app.use("/api/backups", router);
    backupMode = "teammate-route";
  } else {
    app.use("/api/backups", createMockBackupApi(config.dataDir));
    backupMode = "development-mock";
  }

  const metadata = store || new MetadataStore(config.metadataFile);
  const service = new FileService({ config, store: metadata, storage, backupClient });
  app.locals.service = service;
  app.locals.backupMode = backupMode;

  app.get("/api/health", async (req, res) => {
    const h = await storage.health();
    res.status(h.ok ? 200 : 503).json({ status: h.ok ? "ok" : "degraded", storage: { provider: storage.name, ok: h.ok }, backupApi: backupMode });
  });

  app.use("/api/files", createFilesRouter({ config, service, storage }));

  app.use("/api", (req, res, next) => next(new HttpError(404, "NOT_FOUND", "Unknown API endpoint.")));

  // ---- the project's existing pages (login, signup, dashboard ...) ----
  // Only top-level .html/.css/.js files are served, so .env, backend/, tests/ and
  // package.json can never be downloaded through the web server.
  app.get("/", (req, res) => res.redirect("/index.html"));
  app.use((req, res, next) => {
    if ((req.method === "GET" || req.method === "HEAD") && STATIC_OK.test(req.path)) return next();
    next(new HttpError(404, "NOT_FOUND", "Not found."));
  });
  app.use(express.static(config.rootDir, { index: false, dotfiles: "deny", extensions: false }));

  // ---- errors ----
  app.use((err, req, res, next) => {  // eslint-disable-line no-unused-vars
    if (err.type === "entity.parse.failed") err = new HttpError(400, "BAD_JSON", "Request body is not valid JSON.");
    if (err.type === "entity.too.large") err = new HttpError(413, "BODY_TOO_LARGE", "Request body is too large.");
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    // Only truly unexpected failures (plain HTTP 500) are logged as errors; 502/503 from
    // storage or the Backup API are expected operating conditions with their own error codes.
    if (status === 500 && !(err instanceof HttpError)) console.error("[error]", err);
    const wantsJson = req.path.startsWith("/api") || req.accepts(["json", "html"]) === "json";
    const body = { error: { code: err.code || "SERVER_ERROR", message: status === 500 && !(err instanceof HttpError) ? "Unexpected server error." : err.message, details: err.details } };
    if (wantsJson) return res.status(status).json(body);
    res.status(status).type("text/plain").send(body.error.message);
  });

  return app;
}

function createBackupClient(config, getLocalBase) {
  return new BackupClient({
    baseUrl: config.backupApiUrl || getLocalBase,
    timeoutMs: config.backupApiTimeoutMs,
  });
}

module.exports = { createApp, createBackupClient };
