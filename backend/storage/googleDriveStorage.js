/* ==========================================================
   googleDriveStorage.js - stores files in the user's own Google
   Drive (free 15 GB) using the Google Drive API v3.

   - Auth: OAuth2 with a long-lived refresh token (see docs/GOOGLE_DRIVE_SETUP.md).
   - Scope: drive.file only -> the app can see ONLY files it created itself.
   - Layout: My Drive / <DRIVE_ROOT_FOLDER_NAME> / user-<hash> / <file>
   ========================================================== */
const fs = require("fs");
const { google } = require("googleapis");
const { ownerKey } = require("../utils/sanitize");

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class GoogleDriveStorage {
  /**
   * @param {object} cfg  config.drive
   * @param {object} [deps] { driveClient } - injected in tests to avoid real network calls
   */
  constructor(cfg, deps = {}) {
    this.name = "google-drive";
    this.cfg = cfg;
    this.retryDelayMs = deps.retryDelayMs != null ? deps.retryDelayMs : 500;
    this.folderCache = new Map();
    if (deps.driveClient) {
      this.drive = deps.driveClient;
    } else {
      const auth = new google.auth.OAuth2(cfg.clientId, cfg.clientSecret);
      auth.setCredentials({ refresh_token: cfg.refreshToken });
      this.drive = google.drive({ version: "v3", auth });
    }
  }

  async _withRetry(label, fn) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        const status = err.code || (err.response && err.response.status);
        const transient = RETRYABLE.has(Number(status)) || ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ENOTFOUND"].includes(err.code);
        if (!transient || attempt === 3) break;
        await sleep(this.retryDelayMs * Math.pow(2, attempt - 1));
      }
    }
    throw this._friendly(label, lastErr);
  }

  _friendly(label, err) {
    const status = Number(err && (err.code || (err.response && err.response.status)));
    const apiMsg = err && err.response && err.response.data && err.response.data.error;
    let msg = `Google Drive ${label} failed`;
    if (apiMsg === "invalid_grant" || /invalid_grant/.test(String(err && err.message))) {
      msg += ": the refresh token is invalid or expired. Run `npm run drive:auth` again.";
    } else if (status === 401) msg += ": not authorised (check your Google credentials).";
    else if (status === 403) msg += ": access denied or Drive quota/rate limit reached.";
    else if (status === 404) msg += ": item not found.";
    else if (status === 429) msg += ": rate limit reached, try again shortly.";
    else msg += `: ${err && err.message ? err.message : "unknown error"}`;
    const e = new Error(msg);
    e.status = status || 502;
    e.cause = err;
    return e;
  }

  async _findOrCreateFolder(name, parentId) {
    const key = `${parentId || "root"}/${name}`;
    if (this.folderCache.has(key)) return this.folderCache.get(key);

    const safe = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const q = [
      `name = '${safe}'`,
      "mimeType = 'application/vnd.google-apps.folder'",
      "trashed = false",
      parentId ? `'${parentId}' in parents` : "'root' in parents",
    ].join(" and ");

    const found = await this._withRetry("folder lookup", () =>
      this.drive.files.list({ q, fields: "files(id,name)", pageSize: 1, spaces: "drive" }));
    let id = found.data.files && found.data.files[0] && found.data.files[0].id;

    if (!id) {
      const created = await this._withRetry("folder creation", () =>
        this.drive.files.create({
          requestBody: { name, mimeType: "application/vnd.google-apps.folder", parents: parentId ? [parentId] : undefined },
          fields: "id",
        }));
      id = created.data.id;
    }
    this.folderCache.set(key, id);
    return id;
  }

  async ensureReady() {
    await this._findOrCreateFolder(this.cfg.rootFolderName, null);
  }

  async _userFolder(email) {
    const rootId = await this._findOrCreateFolder(this.cfg.rootFolderName, null);
    return this._findOrCreateFolder(`user-${ownerKey(email)}`, rootId);
  }

  async upload({ localPath, fileName, mimeType, ownerEmail }) {
    const parent = await this._userFolder(ownerEmail);
    const res = await this._withRetry("upload", () =>
      this.drive.files.create({
        requestBody: { name: fileName, parents: [parent] },
        media: { mimeType: mimeType || "application/octet-stream", body: fs.createReadStream(localPath) },
        fields: "id,name,size,md5Checksum,webViewLink",
      }));
    return {
      remoteId: res.data.id,
      webViewLink: res.data.webViewLink || null,
      remoteSize: res.data.size ? Number(res.data.size) : null,
      md5: res.data.md5Checksum || null,
      location: `${this.cfg.rootFolderName}/user-${ownerKey(ownerEmail)}`,
    };
  }

  async getStream(remoteId) {
    const res = await this._withRetry("download", () =>
      this.drive.files.get({ fileId: remoteId, alt: "media" }, { responseType: "stream" }));
    return { stream: res.data };
  }

  /** Idempotent: a file that is already gone counts as removed. */
  async remove(remoteId) {
    try {
      await this._withRetry("delete", () =>
        this.cfg.deleteMode === "delete"
          ? this.drive.files.delete({ fileId: remoteId })
          : this.drive.files.update({ fileId: remoteId, requestBody: { trashed: true } }));
    } catch (err) {
      if (err.status === 404) return;
      throw err;
    }
  }

  async health() {
    try {
      const about = await this._withRetry("health check", () =>
        this.drive.about.get({ fields: "storageQuota,user(emailAddress)" }));
      const q = about.data.storageQuota || {};
      return {
        ok: true,
        account: about.data.user && about.data.user.emailAddress,
        usedBytes: q.usage ? Number(q.usage) : null,
        limitBytes: q.limit ? Number(q.limit) : null,
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

module.exports = { GoogleDriveStorage };
