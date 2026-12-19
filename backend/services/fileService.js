/* ==========================================================
   fileService.js - the upload / list / update / delete logic.

   Upload life-cycle (the "upload status" shown in the UI):
       uploading  -> record created, file is being sent to cloud storage
       completed  -> stored successfully
       failed     -> storage error (message saved in record.error)
   Backup link status (separate): linked | failed | skipped
   ========================================================== */
const fs = require("fs");
const crypto = require("crypto");
const { HttpError } = require("../utils/errors");
const { validateSavedFile } = require("../utils/validation");
const { cleanText, parseTags, escapeRegex } = require("../utils/sanitize");

const SORT_FIELDS = { createdAt: "createdAt", name: "displayName", size: "size", type: "extension" };

function sha256OfFile(filePath) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(filePath).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

/** What the browser is allowed to see (no internal storage ids / owner e-mail). */
function toPublic(r) {
  return {
    id: r.id,
    name: r.displayName,
    originalName: r.originalName,
    extension: r.extension,
    mimeType: r.mimeType,
    size: r.size,
    sha256: r.sha256,
    description: r.description,
    tags: r.tags,
    status: r.status,
    error: r.error || null,
    storage: { provider: r.storage ? r.storage.provider : null, location: r.storage ? r.storage.location : null, viewLink: r.storage ? r.storage.webViewLink : null },
    backup: r.backup ? { status: r.backup.status, id: r.backup.id || null, error: r.backup.error || null, linkedAt: r.backup.linkedAt || null } : { status: "skipped" },
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    completedAt: r.completedAt || null,
  };
}

class FileService {
  constructor({ config, store, storage, backupClient }) {
    this.config = config;
    this.store = store;
    this.storage = storage;
    this.backupClient = backupClient;
  }

  /** Records left in "uploading" by a crash/restart can never finish - mark them failed. */
  async recoverInterrupted() {
    const all = await this.store.all();
    let n = 0;
    for (const r of all) {
      if (r.status === "uploading") {
        await this.store.update(r.id, { status: "failed", error: "Upload was interrupted (server restarted)." });
        n++;
      }
    }
    return n;
  }

  async _own(id, user) {
    const rec = await this.store.get(id);
    if (!rec || rec.ownerEmail !== user.email) throw new HttpError(404, "NOT_FOUND", "File not found.");
    return rec;
  }

  /* ---------- UPLOAD ---------- */
  async upload({ file, body, user }) {
    if (!file) throw new HttpError(400, "NO_FILE", 'No file received. Send it as multipart/form-data in the field "file".');
    const tmpPath = file.path;
    try {
      const check = await validateSavedFile(
        tmpPath,
        { originalName: file.originalname, mimeType: file.mimetype, size: file.size },
        this.config.maxFileSizeBytes
      );
      if (!check.ok) {
        const status = check.errors.some((e) => e.code === "FILE_TOO_LARGE") ? 413
          : check.errors.some((e) => e.code === "TYPE_NOT_ALLOWED" || e.code === "DANGEROUS_TYPE") ? 415 : 422;
        throw new HttpError(status, check.errors[0].code, check.errors[0].message, check.errors);
      }

      const description = cleanText(body.description, 500);
      const tags = parseTags(body.tags);
      const sha256 = await sha256OfFile(tmpPath);

      const existing = (await this.store.all()).find(
        (r) => r.ownerEmail === user.email && r.status === "completed" && r.sha256 === sha256
      );

      const now = new Date().toISOString();
      const record = {
        id: crypto.randomUUID(),
        ownerEmail: user.email,
        originalName: check.name,
        displayName: check.name,
        extension: check.ext,
        mimeType: String(file.mimetype || "application/octet-stream").split(";")[0],
        size: file.size,
        sha256,
        description,
        tags,
        status: "uploading",
        error: null,
        storage: { provider: this.storage.name, remoteId: null, webViewLink: null, location: null },
        backup: { status: "skipped" },
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      await this.store.insert(record);

      // ---- send to cloud storage ----
      try {
        const stored = await this.storage.upload({
          localPath: tmpPath, fileName: record.originalName, mimeType: record.mimeType, ownerEmail: user.email,
        });
        await this.store.update(record.id, {
          status: "completed",
          completedAt: new Date().toISOString(),
          storage: { provider: this.storage.name, remoteId: stored.remoteId, webViewLink: stored.webViewLink, location: stored.location },
        });
      } catch (err) {
        await this.store.update(record.id, { status: "failed", error: err.message });
        throw new HttpError(err.status === 400 ? 400 : 502, "STORAGE_FAILED", `Cloud storage upload failed. ${err.message}`);
      }

      // ---- register with the teammate's Backup API (never fails the upload) ----
      let final = await this.store.get(record.id);
      if (this.config.registerBackupOnUpload) final = await this._registerBackup(final, user);

      const warnings = [];
      if (existing) warnings.push({ code: "DUPLICATE_CONTENT", message: `Identical content was already uploaded as "${existing.displayName}".`, duplicateOf: existing.id });
      if (final.backup.status === "failed") warnings.push({ code: "BACKUP_NOT_LINKED", message: "File is stored, but it could not be registered with the Backup API. You can retry from the file list." });
      return { file: toPublic(final), warnings };
    } finally {
      fs.promises.unlink(tmpPath).catch(() => {});
    }
  }

  async _registerBackup(rec, user) {
    try {
      const { id } = await this.backupClient.create(rec, user);
      return this.store.update(rec.id, { backup: { status: "linked", id, error: null, linkedAt: new Date().toISOString() } });
    } catch (err) {
      return this.store.update(rec.id, { backup: { status: "failed", id: null, error: err.message, linkedAt: null } });
    }
  }

  async retryBackup(id, user) {
    const rec = await this._own(id, user);
    if (rec.status !== "completed") throw new HttpError(409, "NOT_COMPLETED", "Only completed uploads can be registered as backups.");
    if (rec.backup && rec.backup.status === "linked") return toPublic(rec);
    return toPublic(await this._registerBackup(rec, user));
  }

  /* ---------- READ ---------- */
  async get(id, user) { return toPublic(await this._own(id, user)); }

  async list(user, q = {}) {
    let rows = (await this.store.all()).filter((r) => r.ownerEmail === user.email);

    if (q.status && ["uploading", "completed", "failed"].includes(q.status)) rows = rows.filter((r) => r.status === q.status);
    if (q.ext) rows = rows.filter((r) => r.extension === String(q.ext).toLowerCase().replace(/^\./, ""));
    if (q.tag) rows = rows.filter((r) => r.tags.includes(String(q.tag).toLowerCase()));
    if (q.q) {
      const re = new RegExp(escapeRegex(String(q.q).slice(0, 100)), "i");
      rows = rows.filter((r) => re.test(r.displayName) || re.test(r.description) || r.tags.some((t) => re.test(t)));
    }

    const sortKey = SORT_FIELDS[q.sort] || "createdAt";
    const dir = q.order === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const x = a[sortKey], y = b[sortKey];
      const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base" });
      return c * dir || b.createdAt.localeCompare(a.createdAt);
    });

    const limit = Math.min(Math.max(parseInt(q.limit, 10) || 10, 1), 100);
    const total = rows.length;
    const pages = Math.max(Math.ceil(total / limit), 1);
    const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), pages);
    return {
      data: rows.slice((page - 1) * limit, page * limit).map(toPublic),
      pagination: { page, limit, total, pages },
    };
  }

  async stats(user) {
    const rows = (await this.store.all()).filter((r) => r.ownerEmail === user.email);
    const done = rows.filter((r) => r.status === "completed");
    return {
      totalFiles: rows.length,
      completed: done.length,
      failed: rows.filter((r) => r.status === "failed").length,
      uploading: rows.filter((r) => r.status === "uploading").length,
      totalBytes: done.reduce((s, r) => s + r.size, 0),
      linkedToBackups: done.filter((r) => r.backup && r.backup.status === "linked").length,
      lastUploadAt: done.length ? done.map((r) => r.completedAt || r.createdAt).sort().pop() : null,
    };
  }

  /* ---------- UPDATE METADATA ---------- */
  async updateMetadata(id, body, user) {
    const rec = await this._own(id, user);
    const patch = {};
    const errors = [];

    if (body.name !== undefined || body.displayName !== undefined) {
      const raw = cleanText(body.name !== undefined ? body.name : body.displayName, 150);
      const cleaned = raw.replace(/[\\/<>:"|?*\u0000-\u001f]/g, "_").trim();
      if (!cleaned) errors.push({ field: "name", message: "Name cannot be empty." });
      else patch.displayName = cleaned;
    }
    if (body.description !== undefined) {
      if (String(body.description).length > 500) errors.push({ field: "description", message: "Description is limited to 500 characters." });
      else patch.description = cleanText(body.description, 500);
    }
    if (body.tags !== undefined) {
      const given = Array.isArray(body.tags) ? body.tags.length : String(body.tags).split(",").filter((s) => s.trim()).length;
      if (given > 10) errors.push({ field: "tags", message: "At most 10 tags are allowed." });
      else patch.tags = parseTags(body.tags);
    }
    if (errors.length) throw new HttpError(400, "VALIDATION_FAILED", errors[0].message, errors);
    if (!Object.keys(patch).length) throw new HttpError(400, "NOTHING_TO_UPDATE", "Provide name, description or tags.");
    return toPublic(await this.store.update(rec.id, patch));
  }

  /* ---------- DELETE ---------- */
  async remove(id, user) {
    const rec = await this._own(id, user);
    if (rec.status === "uploading") throw new HttpError(409, "UPLOAD_IN_PROGRESS", "This file is still uploading.");
    if (rec.storage && rec.storage.remoteId) {
      try {
        await this.storage.remove(rec.storage.remoteId);
      } catch (err) {
        // keep the record so nothing is orphaned in the cloud; the user can retry
        throw new HttpError(502, "STORAGE_DELETE_FAILED", `Could not delete the file from cloud storage. ${err.message}`);
      }
    }
    await this.store.remove(rec.id);
    return { id: rec.id, deleted: true, backupRecordNote: rec.backup && rec.backup.id ? "The linked backup record was left untouched (the Backup API has no delete endpoint)." : null };
  }

  /* ---------- DOWNLOAD ---------- */
  async openDownload(id, user) {
    const rec = await this._own(id, user);
    if (rec.status !== "completed") throw new HttpError(409, "NOT_AVAILABLE", "File is not available for download.");
    try {
      const { stream } = await this.storage.getStream(rec.storage.remoteId);
      return { record: rec, stream };
    } catch (err) {
      throw new HttpError(err.status === 404 ? 404 : 502, "STORAGE_READ_FAILED", `Could not read the file from storage. ${err.message}`);
    }
  }

  /* ---------- BACKUP API PASS-THROUGH ---------- */
  async linkedBackup(id, user) {
    const rec = await this._own(id, user);
    if (!rec.backup || !rec.backup.id) throw new HttpError(404, "NO_BACKUP", "This file is not linked to a backup record.");
    return this.backupClient.get(rec.backup.id, user);
  }
  async listBackups(user) { return this.backupClient.list(user); }
}

module.exports = { FileService, toPublic };
