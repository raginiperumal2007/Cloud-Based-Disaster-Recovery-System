/* Google Drive driver tested against a MOCK Drive client (no network, no credentials).
   A live test against real Google Drive is a manual test - see docs/TEST_CASES.md (TC-DRV-LIVE-*). */
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { GoogleDriveStorage } = require("../../backend/storage/googleDriveStorage");
const { tmpDir, rmrf } = require("../helpers");

function makeFakeDrive() {
  const calls = { list: [], create: [], get: [], update: [], delete: [], about: 0 };
  const folders = {};     // name -> id (so lookups find what was created)
  let n = 0;
  const behaviour = { createErrors: [], listErrors: [], deleteError: null, updateError: null };
  const drive = {
    files: {
      list: async (p) => {
        calls.list.push(p);
        if (behaviour.listErrors.length) throw behaviour.listErrors.shift();
        const m = p.q.match(/name = '((?:[^'\\]|\\.)*)'/);
        const key = m && m[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
        return { data: { files: folders[key] ? [{ id: folders[key], name: key }] : [] } };
      },
      create: async (p) => {
        calls.create.push({ requestBody: p.requestBody, hasMedia: !!p.media, fields: p.fields });
        if (p.media && behaviour.createErrors.length) throw behaviour.createErrors.shift();
        if (p.media) {
          const chunks = []; for await (const c of p.media.body) chunks.push(c);
          calls.create[calls.create.length - 1].uploadedBytes = Buffer.concat(chunks).length;
          calls.create[calls.create.length - 1].mimeType = p.media.mimeType;
          return { data: { id: "file-" + ++n, size: String(Buffer.concat(chunks).length), md5Checksum: "abc", webViewLink: "https://drive.google.com/file/d/file-" + n } };
        }
        const id = "folder-" + ++n; folders[p.requestBody.name] = id; return { data: { id } };
      },
      get: async (p, o) => { calls.get.push({ p, o }); return { data: Readable.from([Buffer.from("remote-bytes")]) }; },
      update: async (p) => { calls.update.push(p); if (behaviour.updateError) throw behaviour.updateError; return { data: {} }; },
      delete: async (p) => { calls.delete.push(p); if (behaviour.deleteError) throw behaviour.deleteError; return { data: {} }; },
    },
    about: { get: async () => { calls.about++; return { data: { user: { emailAddress: "me@gmail.com" }, storageQuota: { usage: "100", limit: "16106127360" } } }; } },
  };
  return { drive, calls, folders, behaviour };
}
const apiError = (code, extra = {}) => Object.assign(new Error("api " + code), { code }, extra);

describe("GoogleDriveStorage (mocked Drive API)", () => {
  let dir, localFile, fake, store;
  const cfg = { rootFolderName: "DR-Backup-System", deleteMode: "trash" };
  beforeAll(() => { dir = tmpDir(); localFile = path.join(dir, "up.bin"); fs.writeFileSync(localFile, Buffer.alloc(2048, 5)); });
  afterAll(() => rmrf(dir));
  beforeEach(() => { fake = makeFakeDrive(); store = new GoogleDriveStorage(cfg, { driveClient: fake.drive, retryDelayMs: 1 }); });

  test("[TC-DRV-01] upload creates root + per-user folders, uploads the bytes and returns id/link", async () => {
    const r = await store.upload({ localPath: localFile, fileName: "dump.bin", mimeType: "application/zip", ownerEmail: "a@x.com" });
    const folderCreates = fake.calls.create.filter((c) => !c.hasMedia);
    expect(folderCreates.map((c) => c.requestBody.name)).toEqual(["DR-Backup-System", expect.stringMatching(/^user-[a-f0-9]{12}$/)]);
    expect(folderCreates[0].requestBody.mimeType).toBe("application/vnd.google-apps.folder");
    const up = fake.calls.create.find((c) => c.hasMedia);
    expect(up).toMatchObject({ uploadedBytes: 2048, mimeType: "application/zip" });
    expect(up.requestBody.name).toBe("dump.bin");
    expect(up.requestBody.parents).toEqual([fake.folders[folderCreates[1].requestBody.name]]);
    expect(r).toMatchObject({ remoteId: expect.stringMatching(/^file-/), webViewLink: expect.stringContaining("drive.google.com"), remoteSize: 2048 });
  });
  test("[TC-DRV-02] folder ids are cached - a second upload does not look up or create folders again", async () => {
    await store.upload({ localPath: localFile, fileName: "a.bin", ownerEmail: "a@x.com" });
    const listsAfterFirst = fake.calls.list.length;
    await store.upload({ localPath: localFile, fileName: "b.bin", ownerEmail: "a@x.com" });
    expect(fake.calls.list.length).toBe(listsAfterFirst);
    expect(fake.calls.create.filter((c) => !c.hasMedia)).toHaveLength(2);
  });
  test("[TC-DRV-03] existing folders are reused (a fresh process does not duplicate them)", async () => {
    await store.upload({ localPath: localFile, fileName: "a.bin", ownerEmail: "a@x.com" });
    const store2 = new GoogleDriveStorage(cfg, { driveClient: fake.drive, retryDelayMs: 1 });
    await store2.upload({ localPath: localFile, fileName: "b.bin", ownerEmail: "a@x.com" });
    expect(fake.calls.create.filter((c) => !c.hasMedia)).toHaveLength(2);
  });
  test("[TC-DRV-04] different users get different folders", async () => {
    await store.upload({ localPath: localFile, fileName: "a.bin", ownerEmail: "a@x.com" });
    await store.upload({ localPath: localFile, fileName: "b.bin", ownerEmail: "b@x.com" });
    const names = fake.calls.create.filter((c) => !c.hasMedia).map((c) => c.requestBody.name);
    expect(new Set(names).size).toBe(3);   // root + 2 user folders
  });
  test("[TC-DRV-05] transient errors (503) are retried and then succeed", async () => {
    fake.behaviour.createErrors.push(apiError(503), apiError(429));
    const r = await store.upload({ localPath: localFile, fileName: "retry.bin", ownerEmail: "a@x.com" });
    expect(r.remoteId).toBeDefined();
    expect(fake.calls.create.filter((c) => c.hasMedia)).toHaveLength(3);
    expect(fake.calls.create.filter((c) => c.hasMedia).every((c) => c.uploadedBytes === 2048 || c.uploadedBytes === undefined)).toBe(true);
  });
  test("[TC-DRV-06] after 3 failed attempts the error is reported with a friendly message", async () => {
    fake.behaviour.createErrors.push(apiError(503), apiError(503), apiError(503));
    await expect(store.upload({ localPath: localFile, fileName: "x.bin", ownerEmail: "a@x.com" })).rejects.toThrow(/Google Drive upload failed/);
    expect(fake.calls.create.filter((c) => c.hasMedia)).toHaveLength(3);
  });
  test("[TC-DRV-07] permanent errors (403) are not retried and explain the cause", async () => {
    fake.behaviour.createErrors.push(apiError(403));
    await expect(store.upload({ localPath: localFile, fileName: "x.bin", ownerEmail: "a@x.com" })).rejects.toThrow(/access denied or Drive quota/);
    expect(fake.calls.create.filter((c) => c.hasMedia)).toHaveLength(1);
  });
  test("[TC-DRV-08] an expired/revoked refresh token gives an actionable message", async () => {
    fake.behaviour.listErrors.push(Object.assign(new Error("invalid_grant"), { code: 400, response: { data: { error: "invalid_grant" } } }));
    await expect(store.upload({ localPath: localFile, fileName: "x.bin", ownerEmail: "a@x.com" })).rejects.toThrow(/npm run drive:auth/);
  });
  test("[TC-DRV-09] remove() moves the file to Trash by default (recoverable)", async () => {
    await store.remove("file-9");
    expect(fake.calls.update[0]).toMatchObject({ fileId: "file-9", requestBody: { trashed: true } });
    expect(fake.calls.delete).toHaveLength(0);
  });
  test("[TC-DRV-10] remove() deletes permanently when DRIVE_DELETE_MODE=delete", async () => {
    const s = new GoogleDriveStorage({ ...cfg, deleteMode: "delete" }, { driveClient: fake.drive, retryDelayMs: 1 });
    await s.remove("file-9");
    expect(fake.calls.delete[0]).toEqual({ fileId: "file-9" });
  });
  test("[TC-DRV-11] removing a file that is already gone (404) is not an error", async () => {
    fake.behaviour.updateError = apiError(404);
    await expect(store.remove("gone")).resolves.toBeUndefined();
  });
  test("[TC-DRV-12] other delete errors (500 x3) are surfaced so the record is kept", async () => {
    fake.behaviour.updateError = apiError(500);
    await expect(store.remove("x")).rejects.toThrow(/Google Drive delete failed/);
  });
  test("[TC-DRV-13] getStream requests alt=media as a stream and returns the bytes", async () => {
    const { stream } = await store.getStream("file-1");
    const chunks = []; for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).toString()).toBe("remote-bytes");
    expect(fake.calls.get[0]).toMatchObject({ p: { fileId: "file-1", alt: "media" }, o: { responseType: "stream" } });
  });
  test("[TC-DRV-14] health() reports account and quota; failures are reported, not thrown", async () => {
    expect(await store.health()).toMatchObject({ ok: true, account: "me@gmail.com", usedBytes: 100 });
    fake.drive.about.get = async () => { throw apiError(401); };
    const h = await store.health();
    expect(h.ok).toBe(false);
    expect(h.error).toMatch(/not authorised/);
  });
  test("[TC-DRV-15] folder names with quotes are escaped in the Drive query", async () => {
    const s = new GoogleDriveStorage({ ...cfg, rootFolderName: "Bob's \\ backups" }, { driveClient: fake.drive, retryDelayMs: 1 });
    await s.ensureReady();
    expect(fake.calls.list[0].q).toContain("name = 'Bob\\'s \\\\ backups'");
  });
  test("[TC-DRV-16] uses only files the app creates: queries are limited to non-trashed folders in a parent", async () => {
    await store.ensureReady();
    expect(fake.calls.list[0].q).toMatch(/trashed = false/);
    expect(fake.calls.list[0].q).toMatch(/'root' in parents/);
  });
});

describe("storage factory & configuration", () => {
  const { createStorage } = require("../../backend/storage");
  const { loadConfig } = require("../../backend/config");
  test("[TC-DRV-17] STORAGE_DRIVER=auto uses local disk without credentials and Drive with all three values", () => {
    expect(createStorage(loadConfig({})).name).toBe("local-disk");
    const withCreds = loadConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", GOOGLE_REFRESH_TOKEN: "c" });
    expect(createStorage(withCreds).name).toBe("google-drive");
  });
  test("[TC-DRV-18] STORAGE_DRIVER=drive without credentials fails fast with instructions", () => {
    expect(() => createStorage(loadConfig({ STORAGE_DRIVER: "drive" }))).toThrow(/GOOGLE_REFRESH_TOKEN.*GOOGLE_DRIVE_SETUP|GOOGLE_DRIVE_SETUP/s);
  });
  test("[TC-DRV-19] partial credentials do not enable Drive in auto mode", () => {
    expect(createStorage(loadConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).name).toBe("local-disk");
  });
  test("[TC-DRV-20] invalid numeric settings fall back to safe defaults", () => {
    const c = loadConfig({ MAX_FILE_SIZE_MB: "abc", PORT: "-5" });
    expect(c.maxFileSizeMB).toBe(50);
    expect(c.port).toBe(3000);
  });
});
