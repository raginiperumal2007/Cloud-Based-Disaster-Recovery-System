/* ==========================================================
   localDiskStorage.js - FREE offline fallback driver.
   Same interface as GoogleDriveStorage, but saves files in
   backend/local-storage/. Used when Google credentials are not
   configured (development, demos, automated tests).
   ========================================================== */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pipeline } = require("stream/promises");
const { ownerKey } = require("../utils/sanitize");

const ID_RE = /^[a-f0-9]{32}$/;

class LocalDiskStorage {
  constructor(dir) {
    this.name = "local-disk";
    this.dir = dir;
  }

  async ensureReady() {
    await fs.promises.mkdir(this.dir, { recursive: true });
  }

  _pathFor(remoteId) {
    if (!ID_RE.test(remoteId)) throw Object.assign(new Error("Invalid storage id."), { status: 400 });
    return path.join(this.dir, remoteId.slice(0, 2), remoteId);
  }

  async upload({ localPath, ownerEmail }) {
    const remoteId = crypto.randomBytes(16).toString("hex");
    const dest = this._pathFor(remoteId);
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await pipeline(fs.createReadStream(localPath), fs.createWriteStream(dest, { flags: "wx" }));
    const st = await fs.promises.stat(dest);
    return { remoteId, webViewLink: null, remoteSize: st.size, md5: null, location: `local-storage/user-${ownerKey(ownerEmail)}` };
  }

  async getStream(remoteId) {
    const p = this._pathFor(remoteId);
    await fs.promises.access(p).catch(() => { throw Object.assign(new Error("Stored file not found."), { status: 404 }); });
    return { stream: fs.createReadStream(p) };
  }

  async remove(remoteId) {
    try {
      await fs.promises.unlink(this._pathFor(remoteId));
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }

  async health() {
    try {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.access(this.dir, fs.constants.W_OK);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

module.exports = { LocalDiskStorage };
