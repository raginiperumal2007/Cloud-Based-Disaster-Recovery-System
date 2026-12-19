/* ==========================================================
   routes/files.js - REST API for the File Upload & Cloud Storage module
   (full reference: docs/API.md)

     GET    /api/files/config        public: limits + allowed types
     GET    /api/files/stats         numbers for the dashboard
     GET    /api/files/backups       list from the Backup API (GET /api/backups)
     GET    /api/files               list + search + filter + paginate
     POST   /api/files/upload        upload one file (multipart, field "file")
     GET    /api/files/:id           one file's metadata
     PATCH  /api/files/:id           edit name / description / tags
     DELETE /api/files/:id           delete from cloud storage + metadata
     GET    /api/files/:id/download  download the stored file
     GET    /api/files/:id/backup    linked record from GET /api/backups/<id>
     POST   /api/files/:id/backup    (re)register with POST /api/backups
   ========================================================== */
const express = require("express");
const { HttpError } = require("../utils/errors");
const { requireUser } = require("../middleware/auth");
const { perUserLimiter } = require("../middleware/rateLimit");
const { createUploadMiddleware } = require("../middleware/upload");
const { allowedExtensions } = require("../utils/validation");

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function contentDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`;
}

function createFilesRouter({ config, service, storage }) {
  const router = express.Router();

  router.get("/config", (req, res) => {
    res.json({
      maxFileSizeMB: config.maxFileSizeMB,
      allowedExtensions: allowedExtensions(),
      storageProvider: storage.name,
      backupRegistration: config.registerBackupOnUpload,
    });
  });

  router.use(requireUser);
  router.param("id", (req, res, next, id) =>
    ID_RE.test(id) ? next() : next(new HttpError(400, "INVALID_ID", "Invalid file id.")));

  router.get("/stats", wrap(async (req, res) => res.json(await service.stats(req.user))));

  router.get("/backups", wrap(async (req, res) => {
    const list = await service.listBackups(req.user);
    res.json({ data: list });
  }));

  router.get("/", wrap(async (req, res) => res.json(await service.list(req.user, req.query))));

  router.post("/upload", perUserLimiter(config.uploadRateLimitPerMin), createUploadMiddleware(config), wrap(async (req, res) => {
    const result = await service.upload({ file: req.file, body: req.body || {}, user: req.user });
    res.status(201).json(result);
  }));

  router.get("/:id", wrap(async (req, res) => res.json({ file: await service.get(req.params.id, req.user) })));

  router.patch("/:id", express.json({ limit: "20kb" }), wrap(async (req, res) => {
    res.json({ file: await service.updateMetadata(req.params.id, req.body || {}, req.user) });
  }));

  router.delete("/:id", wrap(async (req, res) => res.json(await service.remove(req.params.id, req.user))));

  router.get("/:id/download", wrap(async (req, res, next) => {
    const { record, stream } = await service.openDownload(req.params.id, req.user);
    res.set({
      "Content-Type": "application/octet-stream",       // never let the browser render user files inline
      "Content-Disposition": contentDisposition(record.originalName),
      "Content-Length": String(record.size),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    stream.on("error", (err) => { if (!res.headersSent) next(err); else res.destroy(err); });
    stream.pipe(res);
  }));

  router.get("/:id/backup", wrap(async (req, res) => res.json({ backup: await service.linkedBackup(req.params.id, req.user) })));
  router.post("/:id/backup", wrap(async (req, res) => res.json({ file: await service.retryBackup(req.params.id, req.user) })));

  return router;
}

module.exports = { createFilesRouter };
