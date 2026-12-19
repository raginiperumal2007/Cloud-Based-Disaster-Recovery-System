/* ==========================================================
   backupClient.js - talks to the teammate's Backup API:
       POST /api/backups        create a backup record
       GET  /api/backups        list backup records
       GET  /api/backups/<id>   read one backup record

   !! The exact JSON fields of the teammate's API were not in the
   !! repository, so ALL field mapping lives in this one file
   !! (buildBackupPayload / extractId). If their field names differ,
   !! change them here - nothing else needs to change.
   ========================================================== */

class BackupApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "BackupApiError";
    this.code = "BACKUP_API_ERROR";
    this.status = status || 502;
    this.body = body;
  }
}

/** What we send to POST /api/backups when a file has been stored in the cloud. */
function buildBackupPayload(fileRecord) {
  return {
    name: fileRecord.displayName,
    description: fileRecord.description || "",
    source: "file-upload-module",
    status: "completed",
    size: fileRecord.size,
    sizeBytes: fileRecord.size,
    mimeType: fileRecord.mimeType,
    checksum: fileRecord.sha256,
    fileId: fileRecord.id,
    fileName: fileRecord.originalName,
    storageProvider: fileRecord.storage.provider,
    storageRef: fileRecord.storage.remoteId,
    storageLink: fileRecord.storage.webViewLink || null,
    createdBy: fileRecord.ownerEmail,
    createdAt: fileRecord.createdAt,
  };
}

/** Accepts {id}, {_id}, {backupId}, {data:{id}}, {backup:{id}} ... */
function extractId(body) {
  if (!body || typeof body !== "object") return null;
  const direct = body.id || body._id || body.backupId || body.backup_id;
  if (direct) return String(direct);
  for (const key of ["data", "backup", "result"]) {
    if (body[key] && typeof body[key] === "object") {
      const nested = extractId(body[key]);
      if (nested) return nested;
    }
  }
  return null;
}

/** Accepts [..], {data:[..]}, {backups:[..]}, {items:[..]} */
function extractList(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    for (const key of ["data", "backups", "items", "results"]) {
      if (Array.isArray(body[key])) return body[key];
    }
  }
  return [];
}

class BackupClient {
  /**
   * @param {{baseUrl: string|function, timeoutMs?: number, fetchImpl?: function}} opts
   * baseUrl can be a function so it can be resolved after the server starts listening.
   */
  constructor(opts) {
    this.baseUrl = opts.baseUrl;
    this.timeoutMs = opts.timeoutMs || 8000;
    this.fetch = opts.fetchImpl || globalThis.fetch;
  }

  _url(suffix = "") {
    const base = typeof this.baseUrl === "function" ? this.baseUrl() : this.baseUrl;
    return `${String(base).replace(/\/+$/, "")}/api/backups${suffix}`;
  }

  async _request(method, url, user, body) {
    let res;
    try {
      res = await this.fetch(url, {
        method,
        headers: {
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          // Same identity headers the file module uses; swap for a token once real auth exists.
          ...(user ? { "X-User-Email": user.email, "X-User-Name": user.name || "" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const reason = err.name === "TimeoutError" ? "timed out" : (err.cause && err.cause.code) || err.message;
      throw new BackupApiError(`Backup API is unreachable (${reason}).`, 503);
    }

    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { /* non-JSON body */ }

    if (!res.ok) {
      const msg = (json && (json.error && json.error.message || json.error || json.message)) || `HTTP ${res.status}`;
      throw new BackupApiError(`Backup API returned an error: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`, res.status === 404 ? 404 : 502, json);
    }
    return json;
  }

  /** POST /api/backups  ->  { id, raw } */
  async create(fileRecord, user) {
    const body = await this._request("POST", this._url(), user, buildBackupPayload(fileRecord));
    const id = extractId(body);
    if (!id) throw new BackupApiError("Backup API did not return a backup id.", 502, body);
    return { id, raw: body };
  }

  /** GET /api/backups */
  async list(user) {
    return extractList(await this._request("GET", this._url(), user));
  }

  /** GET /api/backups/<id> */
  async get(id, user) {
    return this._request("GET", this._url(`/${encodeURIComponent(id)}`), user);
  }
}

module.exports = { BackupClient, BackupApiError, buildBackupPayload, extractId, extractList };
