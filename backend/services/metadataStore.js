/* ==========================================================
   metadataStore.js - file metadata saved in a JSON file
   (free, no database server). Writes are queued one at a time
   and written atomically (temp file + rename) so a crash can
   not leave a half-written file.
   ========================================================== */
const fs = require("fs");
const path = require("path");

class MetadataStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.records = null;
    this.loading = null;
    this.queue = Promise.resolve();
  }

  // The file is read ONCE. Every caller awaits the same promise, so concurrent first
  // requests can never overwrite each other's records.
  _load() {
    if (!this.loading) this.loading = this._read();
    return this.loading;
  }

  async _read() {
    try {
      const raw = await fs.promises.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      this.records = Array.isArray(parsed.files) ? parsed.files : [];
    } catch (err) {
      if (err.code === "ENOENT") this.records = [];
      else if (err instanceof SyntaxError) {
        // keep the damaged file for inspection and start clean
        await fs.promises.rename(this.filePath, this.filePath + ".corrupt-" + Date.now()).catch(() => {});
        this.records = [];
      } else {
        this.loading = null;     // allow a retry after a transient read error
        throw err;
      }
    }
  }

  _flush() {
    const snapshot = JSON.stringify({ version: 1, files: this.records }, null, 2);
    // `.catch` first: one failed write must not block every write after it.
    const run = this.queue.catch(() => {}).then(async () => {
      await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
      const tmp = this.filePath + ".tmp";
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, this.filePath);
    });
    this.queue = run;
    return run;
  }

  async insert(record) {
    await this._load();
    this.records.push(record);
    await this._flush();
    return record;
  }

  async get(id) {
    await this._load();
    return this.records.find((r) => r.id === id) || null;
  }

  async update(id, patch) {
    await this._load();
    const rec = this.records.find((r) => r.id === id);
    if (!rec) return null;
    Object.assign(rec, patch, { updatedAt: new Date().toISOString() });
    await this._flush();
    return rec;
  }

  async remove(id) {
    await this._load();
    const i = this.records.findIndex((r) => r.id === id);
    if (i === -1) return false;
    this.records.splice(i, 1);
    await this._flush();
    return true;
  }

  async all() {
    await this._load();
    return this.records.slice();
  }
}

module.exports = { MetadataStore };
