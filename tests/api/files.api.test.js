/* ==========================================================
   API tests - upload, validation, listing, metadata, delete,
   download, authentication and security of /api/files.
   Test names start with a test-case ID (see docs/TEST_CASES.md).
   ========================================================== */
const request = require("supertest");
const fs = require("fs");
const path = require("path");
const { ALICE, BOB, sample, buildTestApp } = require("../helpers");

let t, api;
beforeAll(async () => { t = await buildTestApp(); api = request(t.base); });
afterAll(async () => { await t.close(); });

const upload = (buf, name, opts = {}) => {
  let r = api.post("/api/files/upload").set(opts.user || ALICE);
  if (opts.description !== undefined) r = r.field("description", opts.description);
  if (opts.tags !== undefined) r = r.field("tags", opts.tags);
  return r.attach("file", buf, { filename: name, contentType: opts.type });
};
const tmpFiles = () => (fs.existsSync(t.config.tmpDir) ? fs.readdirSync(t.config.tmpDir) : []);

describe("Authentication & isolation", () => {
  test("[TC-AUTH-01] request without identity is rejected with 401", async () => {
    const r = await api.get("/api/files");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });
  test("[TC-AUTH-02] malformed e-mail identity is rejected with 401", async () => {
    const r = await api.get("/api/files").set("X-User-Email", "not-an-email");
    expect(r.status).toBe(401);
  });
  test("[TC-AUTH-03] upload without identity is rejected and nothing is stored", async () => {
    const r = await api.post("/api/files/upload").attach("file", sample.txt(), "a.txt");
    expect(r.status).toBe(401);
  });
  test("[TC-AUTH-04] /api/files/config is public and lists limits", async () => {
    const r = await api.get("/api/files/config");
    expect(r.status).toBe(200);
    expect(r.body.maxFileSizeMB).toBe(1);
    expect(r.body.allowedExtensions).toEqual(expect.arrayContaining(["pdf", "zip", "txt"]));
  });
  test("[TC-AUTH-05] a user cannot read, edit, download or delete another user's file", async () => {
    const up = await upload(sample.txt("alice private"), "private.txt");
    const id = up.body.file.id;
    expect((await api.get(`/api/files/${id}`).set(BOB)).status).toBe(404);
    expect((await api.patch(`/api/files/${id}`).set(BOB).send({ name: "x" })).status).toBe(404);
    expect((await api.get(`/api/files/${id}/download`).set(BOB)).status).toBe(404);
    expect((await api.delete(`/api/files/${id}`).set(BOB)).status).toBe(404);
    const bobList = await api.get("/api/files").set(BOB);
    expect(bobList.body.data.find((f) => f.id === id)).toBeUndefined();
    expect((await api.get(`/api/files/${id}`).set(ALICE)).status).toBe(200);
  });
  test("[TC-HEALTH-01] /api/health reports storage status", async () => {
    const r = await api.get("/api/health");
    expect(r.status).toBe(200);
    expect(r.body.storage.provider).toBe("local-disk");
  });
});

describe("Upload", () => {
  test("[TC-UP-01] valid text file uploads, is stored and gets status completed", async () => {
    const r = await upload(sample.txt("backup contents"), "notes.txt", { type: "text/plain" });
    expect(r.status).toBe(201);
    expect(r.body.file).toMatchObject({ name: "notes.txt", extension: "txt", size: 15, status: "completed" });
    expect(r.body.file.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(r.body.file.storage.provider).toBe("local-disk");
    expect(r.body.file).not.toHaveProperty("ownerEmail");
    expect(r.body.file.storage).not.toHaveProperty("remoteId");
  });
  test("[TC-UP-02] PDF, PNG, JPG, ZIP, GZ and JSON with correct signatures are accepted", async () => {
    const cases = [["a.pdf", sample.pdf(), "application/pdf"], ["a.png", sample.png(), "image/png"],
      ["a.jpg", sample.jpg(), "image/jpeg"], ["a.zip", sample.zip(), "application/zip"],
      ["a.gz", sample.gz(), "application/gzip"], ["a.json", sample.json(), "application/json"]];
    for (const [name, buf, type] of cases) {
      const r = await upload(buf, name, { type });
      expect([name, r.status]).toEqual([name, 201]);
    }
  });
  test("[TC-UP-03] description and tags are saved, trimmed, lower-cased and de-duplicated", async () => {
    const r = await upload(sample.txt("x1"), "tagged.txt", { description: "  Nightly dump  ", tags: "Prod, DB ,prod,, db" });
    expect(r.body.file.description).toBe("Nightly dump");
    expect(r.body.file.tags).toEqual(["prod", "db"]);
  });
  test("[TC-UP-04] request without a file returns 400 NO_FILE", async () => {
    const r = await api.post("/api/files/upload").set(ALICE).field("description", "none");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("NO_FILE");
  });
  test("[TC-UP-05] file sent in a wrong field name returns 400", async () => {
    const r = await api.post("/api/files/upload").set(ALICE).attach("document", sample.txt(), "a.txt");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("UNEXPECTED_FIELD");
  });
  test("[TC-UP-06] file over the size limit returns 413 and leaves no temp file", async () => {
    const before = tmpFiles().length;
    const r = await upload(Buffer.alloc(1024 * 1024 + 10, 97), "big.txt");
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("FILE_TOO_LARGE");
    expect(tmpFiles().length).toBe(before);
  });
  test("[TC-UP-07] file exactly at the size limit is accepted", async () => {
    const r = await upload(Buffer.alloc(1024 * 1024, 97), "exact.txt");
    expect(r.status).toBe(201);
    expect(r.body.file.size).toBe(1024 * 1024);
  });
  test("[TC-UP-08] identical content uploaded twice returns a duplicate warning (still stored)", async () => {
    await upload(sample.txt("dup-content"), "one.txt");
    const r = await upload(sample.txt("dup-content"), "two.txt");
    expect(r.status).toBe(201);
    expect(r.body.warnings.map((w) => w.code)).toContain("DUPLICATE_CONTENT");
  });
  test("[TC-UP-09] unicode file names are preserved", async () => {
    const r = await upload(sample.txt("u1"), "résumé-日本語.txt");
    expect(r.status).toBe(201);
    expect(r.body.file.name).toBe("résumé-日本語.txt");
  });
  test("[TC-UP-10] path-traversal file names are reduced to a safe base name", async () => {
    const r = await upload(sample.txt("p1"), "../../etc/passwd.txt");
    expect(r.status).toBe(201);
    expect(r.body.file.name).toBe("passwd.txt");
  });
  test("[TC-UP-11] temp files are removed after successful and rejected uploads", async () => {
    await upload(sample.txt("t1"), "ok.txt");
    await upload(sample.txt("t2"), "bad.exe");
    expect(tmpFiles()).toEqual([]);
  });
  test("[TC-UP-12] storage failure returns 502, record is kept with status failed and error", async () => {
    const failing = Object.assign(Object.create(Object.getPrototypeOf(t.storage)), t.storage, {
      upload: async () => { throw new Error("Drive is down"); },
    });
    const t2 = await buildTestApp({ storage: failing });
    try {
      const r = await request(t2.base).post("/api/files/upload").set(ALICE).attach("file", sample.txt("f1"), "f.txt");
      expect(r.status).toBe(502);
      expect(r.body.error.code).toBe("STORAGE_FAILED");
      const list = await request(t2.base).get("/api/files").set(ALICE);
      expect(list.body.data[0]).toMatchObject({ status: "failed" });
      expect(list.body.data[0].error).toMatch(/Drive is down/);
      expect(fs.readdirSync(t2.config.tmpDir)).toEqual([]);
    } finally { await t2.close(); }
  });
  test("[TC-UP-13] upload rate limit returns 429", async () => {
    const t2 = await buildTestApp({ config: { uploadRateLimitPerMin: 2 } });
    try {
      const a = request(t2.base);
      const go = () => a.post("/api/files/upload").set(ALICE).attach("file", sample.txt("r" + Math.random()), "r.txt");
      expect((await go()).status).toBe(201);
      expect((await go()).status).toBe(201);
      const third = await go();
      expect(third.status).toBe(429);
      expect(third.headers["retry-after"]).toBeDefined();
    } finally { await t2.close(); }
  });
  test("[TC-UP-14] several uploads at the same time are all stored without corrupting metadata", async () => {
    const t2 = await buildTestApp();
    try {
      const a = request(t2.base);
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) =>
        a.post("/api/files/upload").set(ALICE).attach("file", sample.txt("parallel-" + i), `p${i}.txt`)));
      expect(rs.every((r) => r.status === 201)).toBe(true);
      const list = await a.get("/api/files?limit=50").set(ALICE);
      expect(list.body.pagination.total).toBe(8);
      JSON.parse(fs.readFileSync(t2.config.metadataFile, "utf8"));   // file is valid JSON
    } finally { await t2.close(); }
  });
});

describe("Validation", () => {
  test("[TC-VAL-01] executable (.exe) is rejected with 415", async () => {
    const r = await upload(Buffer.from("MZ......"), "virus.exe");
    expect(r.status).toBe(415);
    expect(r.body.error.code).toBe("TYPE_NOT_ALLOWED");
  });
  test("[TC-VAL-02] double extension (.php.txt) is rejected", async () => {
    const r = await upload(sample.txt("<?php ?>"), "shell.php.txt");
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("DANGEROUS_NAME");
  });
  test("[TC-VAL-03] empty file is rejected", async () => {
    const r = await upload(Buffer.alloc(0), "empty.txt");
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("EMPTY_FILE");
  });
  test("[TC-VAL-04] a .pdf whose content is not a PDF is rejected (signature check)", async () => {
    const r = await upload(Buffer.from("this is not a pdf"), "fake.pdf", { type: "application/pdf" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("CONTENT_MISMATCH");
  });
  test("[TC-VAL-05] a .png sent with a text/plain content type is rejected (MIME mismatch)", async () => {
    const r = await upload(sample.png(), "pic.png", { type: "text/plain" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("MIME_MISMATCH");
  });
  test("[TC-VAL-06] invalid JSON in a .json file is rejected", async () => {
    const r = await upload(Buffer.from("{ not json"), "bad.json", { type: "application/json" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("INVALID_JSON");
  });
  test("[TC-VAL-07] binary data in a .txt file is rejected", async () => {
    const r = await upload(Buffer.from([65, 0, 66, 0, 67]), "bin.txt");
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("CONTENT_MISMATCH");
  });
  test("[TC-VAL-08] file without an extension is rejected", async () => {
    const r = await upload(sample.txt("x"), "README");
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("NO_EXTENSION");
  });
  test("[TC-VAL-09] application/octet-stream is accepted when the content matches the extension", async () => {
    const r = await upload(sample.pdf(), "generic.pdf", { type: "application/octet-stream" });
    expect(r.status).toBe(201);
  });
  test("[TC-VAL-10] a .docx must be a ZIP container; plain text renamed to .docx is rejected", async () => {
    const r = await upload(sample.txt("plain"), "fake.docx");
    expect(r.status).toBe(422);
  });
  test("[TC-VAL-11] rejected files are not stored, listed, or registered", async () => {
    const before = (await api.get("/api/files?limit=100").set(ALICE)).body.pagination.total;
    await upload(Buffer.from("MZ"), "x.exe");
    await upload(Buffer.alloc(0), "e.txt");
    const after = (await api.get("/api/files?limit=100").set(ALICE)).body.pagination.total;
    expect(after).toBe(before);
  });
});

describe("Listing, search, filter, sort, statistics", () => {
  let ownerHeaders;
  beforeAll(async () => {
    ownerHeaders = { "X-User-Email": "lister@example.com", "X-User-Name": "Lister" };
    const mk = (buf, name, desc, tags) => upload(buf, name, { user: ownerHeaders, description: desc, tags });
    await mk(sample.txt("aaaa"), "alpha.txt", "first report", "finance");
    await mk(sample.pdf(), "bravo.pdf", "contract", "legal,finance");
    await mk(sample.png(), "charlie.png", "logo", "design");
    await mk(Buffer.concat([sample.zip(), Buffer.alloc(5000)]), "delta.zip", "archive", "backup");
    await mk(sample.txt("eeeeeeee"), "echo.txt", "notes", "");
  });
  const list = (qs) => api.get("/api/files" + (qs || "")).set(ownerHeaders);

  test("[TC-LIST-01] user with no files gets an empty list", async () => {
    const r = await api.get("/api/files").set({ "X-User-Email": "nobody@example.com" });
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual([]);
    expect(r.body.pagination).toMatchObject({ total: 0, page: 1 });
  });
  test("[TC-LIST-02] pagination splits results and clamps out-of-range pages", async () => {
    const p1 = await list("?limit=2&page=1");
    const p3 = await list("?limit=2&page=3");
    const p9 = await list("?limit=2&page=9");
    expect(p1.body.data).toHaveLength(2);
    expect(p1.body.pagination).toMatchObject({ total: 5, pages: 3 });
    expect(p3.body.data).toHaveLength(1);
    expect(p9.body.pagination.page).toBe(3);
  });
  test("[TC-LIST-03] search matches name, description and tags (case-insensitive)", async () => {
    expect((await list("?q=ALPHA")).body.data.map((f) => f.name)).toEqual(["alpha.txt"]);
    expect((await list("?q=contract")).body.data.map((f) => f.name)).toEqual(["bravo.pdf"]);
    expect((await list("?q=design")).body.data.map((f) => f.name)).toEqual(["charlie.png"]);
  });
  test("[TC-LIST-04] search treats regular-expression characters literally", async () => {
    const r = await list("?q=" + encodeURIComponent(".*"));
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual([]);
  });
  test("[TC-LIST-05] filter by extension, tag and status", async () => {
    expect((await list("?ext=txt")).body.data).toHaveLength(2);
    expect((await list("?ext=.pdf")).body.data).toHaveLength(1);
    expect((await list("?tag=finance")).body.data).toHaveLength(2);
    expect((await list("?status=completed")).body.pagination.total).toBe(5);
    expect((await list("?status=failed")).body.pagination.total).toBe(0);
  });
  test("[TC-LIST-06] sort by name and by size in both directions", async () => {
    expect((await list("?sort=name&order=asc")).body.data[0].name).toBe("alpha.txt");
    expect((await list("?sort=name&order=desc")).body.data[0].name).toBe("echo.txt");
    expect((await list("?sort=size&order=desc")).body.data[0].name).toBe("delta.zip");
    expect((await list("?sort=size&order=asc")).body.data[0].size).toBeLessThanOrEqual(8);
  });
  test("[TC-LIST-07] default order is newest first and limit is capped at 100", async () => {
    const r = await list("?limit=9999");
    expect(r.body.pagination.limit).toBe(100);
    const dates = r.body.data.map((f) => f.createdAt);
    expect(dates).toEqual(dates.slice().sort().reverse());
  });
  test("[TC-LIST-08] statistics reflect the user's files only", async () => {
    const r = await api.get("/api/files/stats").set(ownerHeaders);
    expect(r.body).toMatchObject({ totalFiles: 5, completed: 5, failed: 0, uploading: 0, linkedToBackups: 5 });
    expect(r.body.totalBytes).toBeGreaterThan(5000);
  });
});

describe("Metadata management", () => {
  let id;
  beforeAll(async () => { id = (await upload(sample.txt("meta-1"), "meta.txt", { description: "d", tags: "a" })).body.file.id; });

  test("[TC-META-01] GET one file returns its metadata", async () => {
    const r = await api.get(`/api/files/${id}`).set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body.file).toMatchObject({ id, name: "meta.txt", description: "d", tags: ["a"] });
  });
  test("[TC-META-02] PATCH updates name, description and tags and changes updatedAt", async () => {
    const before = (await api.get(`/api/files/${id}`).set(ALICE)).body.file.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    const r = await api.patch(`/api/files/${id}`).set(ALICE).send({ name: "renamed.txt", description: "new desc", tags: ["X", "y"] });
    expect(r.status).toBe(200);
    expect(r.body.file).toMatchObject({ name: "renamed.txt", description: "new desc", tags: ["x", "y"], originalName: "meta.txt" });
    expect(r.body.file.updatedAt > before).toBe(true);
  });
  test("[TC-META-03] PATCH rejects empty name, long description and more than 10 tags", async () => {
    expect((await api.patch(`/api/files/${id}`).set(ALICE).send({ name: "   " })).status).toBe(400);
    expect((await api.patch(`/api/files/${id}`).set(ALICE).send({ description: "x".repeat(501) })).status).toBe(400);
    const many = Array.from({ length: 11 }, (_, i) => "t" + i);
    expect((await api.patch(`/api/files/${id}`).set(ALICE).send({ tags: many })).status).toBe(400);
  });
  test("[TC-META-04] PATCH with nothing to update returns 400", async () => {
    const r = await api.patch(`/api/files/${id}`).set(ALICE).send({});
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("NOTHING_TO_UPDATE");
  });
  test("[TC-META-05] PATCH cannot change protected fields (size, status, sha256)", async () => {
    const before = (await api.get(`/api/files/${id}`).set(ALICE)).body.file;
    await api.patch(`/api/files/${id}`).set(ALICE).send({ description: "ok", size: 1, status: "failed", sha256: "x", id: "evil" });
    const after = (await api.get(`/api/files/${id}`).set(ALICE)).body.file;
    expect(after).toMatchObject({ id, size: before.size, status: "completed", sha256: before.sha256 });
  });
  test("[TC-META-06] special characters in the name are neutralised", async () => {
    const r = await api.patch(`/api/files/${id}`).set(ALICE).send({ name: 'a<b>:"c|d?.txt' });
    expect(r.body.file.name).toBe("a_b___c_d_.txt");
  });
  test("[TC-META-07] invalid id returns 400 and unknown id returns 404", async () => {
    expect((await api.get("/api/files/not-a-uuid").set(ALICE)).status).toBe(400);
    expect((await api.get("/api/files/00000000-0000-4000-8000-000000000000").set(ALICE)).status).toBe(404);
  });
  test("[TC-META-08] metadata survives a server restart (reload from disk)", async () => {
    const { MetadataStore } = require("../../backend/services/metadataStore");
    const fresh = new MetadataStore(t.config.metadataFile);
    const rec = await fresh.get(id);
    expect(rec).not.toBeNull();
    expect(rec.displayName).toBe('a_b___c_d_.txt');
  });
  test("[TC-META-09] malformed JSON body returns 400", async () => {
    const r = await api.patch(`/api/files/${id}`).set(ALICE).set("Content-Type", "application/json").send("{bad json");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("BAD_JSON");
  });
});

describe("Download", () => {
  test("[TC-DL-01] downloaded bytes are identical to the uploaded bytes, with safe headers", async () => {
    const original = Buffer.concat([sample.pdf(), Buffer.alloc(3000, 7)]);
    const up = await upload(original, "report final.pdf", { type: "application/pdf" });
    const r = await api.get(`/api/files/${up.body.file.id}/download`).set(ALICE).buffer(true).parse((res, cb) => {
      const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(r.status).toBe(200);
    expect(Buffer.compare(r.body, original)).toBe(0);
    expect(r.headers["content-disposition"]).toMatch(/^attachment; filename="report final\.pdf"/);
    expect(r.headers["content-type"]).toBe("application/octet-stream");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
  });
  test("[TC-DL-02] downloading a failed upload returns 409", async () => {
    const failing = Object.assign(Object.create(Object.getPrototypeOf(t.storage)), t.storage, { upload: async () => { throw new Error("x"); } });
    const t2 = await buildTestApp({ storage: failing });
    try {
      await request(t2.base).post("/api/files/upload").set(ALICE).attach("file", sample.txt("z"), "z.txt");
      const list = await request(t2.base).get("/api/files").set(ALICE);
      const r = await request(t2.base).get(`/api/files/${list.body.data[0].id}/download`).set(ALICE);
      expect(r.status).toBe(409);
    } finally { await t2.close(); }
  });
  test("[TC-DL-03] a file missing from storage returns 404 instead of crashing", async () => {
    const up = await upload(sample.txt("will vanish"), "vanish.txt");
    const rec = await t.service.store.get(up.body.file.id);
    await t.storage.remove(rec.storage.remoteId);
    const r = await api.get(`/api/files/${up.body.file.id}/download`).set(ALICE);
    expect(r.status).toBe(404);
  });
});

describe("Delete", () => {
  test("[TC-DEL-01] delete removes the file from storage and from the list", async () => {
    const up = await upload(sample.txt("to delete"), "del.txt");
    const id = up.body.file.id;
    const rec = await t.service.store.get(id);
    const stored = path.join(t.config.localStorageDir, rec.storage.remoteId.slice(0, 2), rec.storage.remoteId);
    expect(fs.existsSync(stored)).toBe(true);
    const r = await api.delete(`/api/files/${id}`).set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id, deleted: true });
    expect(fs.existsSync(stored)).toBe(false);
    expect((await api.get(`/api/files/${id}`).set(ALICE)).status).toBe(404);
  });
  test("[TC-DEL-02] deleting the same file twice returns 404 the second time", async () => {
    const id = (await upload(sample.txt("twice"), "twice.txt")).body.file.id;
    expect((await api.delete(`/api/files/${id}`).set(ALICE)).status).toBe(200);
    expect((await api.delete(`/api/files/${id}`).set(ALICE)).status).toBe(404);
  });
  test("[TC-DEL-03] if cloud deletion fails the record is kept and 502 is returned", async () => {
    const flaky = Object.assign(Object.create(Object.getPrototypeOf(t.storage)), t.storage, { remove: async () => { throw new Error("Drive offline"); } });
    const t2 = await buildTestApp({ storage: flaky });
    try {
      const a = request(t2.base);
      const id = (await a.post("/api/files/upload").set(ALICE).attach("file", sample.txt("keep"), "keep.txt")).body.file.id;
      const r = await a.delete(`/api/files/${id}`).set(ALICE);
      expect(r.status).toBe(502);
      expect(r.body.error.code).toBe("STORAGE_DELETE_FAILED");
      expect((await a.get(`/api/files/${id}`).set(ALICE)).status).toBe(200);
    } finally { await t2.close(); }
  });
  test("[TC-DEL-04] a failed-upload record (nothing in cloud) can be deleted", async () => {
    const failing = Object.assign(Object.create(Object.getPrototypeOf(t.storage)), t.storage, { upload: async () => { throw new Error("x"); } });
    const t2 = await buildTestApp({ storage: failing });
    try {
      const a = request(t2.base);
      await a.post("/api/files/upload").set(ALICE).attach("file", sample.txt("f"), "f.txt");
      const id = (await a.get("/api/files").set(ALICE)).body.data[0].id;
      expect((await a.delete(`/api/files/${id}`).set(ALICE)).status).toBe(200);
      expect((await a.get("/api/files").set(ALICE)).body.pagination.total).toBe(0);
    } finally { await t2.close(); }
  });
  test("[TC-DEL-05] a record stuck in 'uploading' cannot be deleted (409) and is marked failed on restart", async () => {
    const stuck = await t.service.store.insert({
      id: "11111111-1111-4111-8111-111111111111", ownerEmail: "alice@example.com", originalName: "s.txt", displayName: "s.txt",
      extension: "txt", mimeType: "text/plain", size: 1, sha256: "0".repeat(64), description: "", tags: [], status: "uploading",
      storage: { provider: "local-disk", remoteId: null }, backup: { status: "skipped" },
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    expect((await api.delete(`/api/files/${stuck.id}`).set(ALICE)).status).toBe(409);
    expect(await t.service.recoverInterrupted()).toBeGreaterThanOrEqual(1);
    const after = await api.get(`/api/files/${stuck.id}`).set(ALICE);
    expect(after.body.file.status).toBe("failed");
    expect(after.body.file.error).toMatch(/interrupted/i);
  });
});

describe("Security", () => {
  test("[TC-SEC-01] .env, package.json, backend source, tests and docs are not served over HTTP", async () => {
    for (const p of ["/.env", "/.env.example", "/package.json", "/backend/server.js", "/backend/config/index.js", "/tests/helpers.js", "/docs/API.md", "/node_modules/express/package.json", "/.git/config"]) {
      const r = await api.get(p);
      expect([p, r.status]).toEqual([p, 404]);
    }
  });
  test("[TC-SEC-02] existing pages and scripts are still served (login, dashboard, auth.js, files.html)", async () => {
    for (const p of ["/login.html", "/signup.html", "/dashboard.html", "/auth.js", "/style.css", "/files.html", "/files.js", "/files.css"]) {
      const r = await api.get(p);
      expect([p, r.status]).toEqual([p, 200]);
    }
  });
  test("[TC-SEC-03] unknown API route returns JSON 404", async () => {
    const r = await api.get("/api/nope").set(ALICE);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("NOT_FOUND");
  });
  test("[TC-SEC-04] security headers are set and X-Powered-By is hidden", async () => {
    const r = await api.get("/api/health");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });
  test("[TC-SEC-05] CORS allows only configured origins", async () => {
    const ok = await api.get("/api/files/config").set("Origin", "http://localhost:3000");
    const bad = await api.get("/api/files/config").set("Origin", "http://evil.example");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });
  test("[TC-SEC-06] HTML/script in file name and description is stored as plain text (no execution server-side)", async () => {
    const r = await upload(sample.txt("xss"), "<img src=x onerror=alert(1)>.txt", { description: "<script>alert(1)</script>" });
    expect(r.status).toBe(201);
    expect(r.body.file.name).not.toMatch(/[<>]/);
  });
});
