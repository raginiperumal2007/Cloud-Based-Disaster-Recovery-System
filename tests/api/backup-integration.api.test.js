/* ==========================================================
   Integration tests with the teammate's Backup API contract:
     POST /api/backups   GET /api/backups   GET /api/backups/<id>
   A fake Backup API runs on a real HTTP port (external mode),
   plus tests of the built-in development mock.
   ========================================================== */
const request = require("supertest");
const { ALICE, BOB, sample, buildTestApp, startFakeBackupApi } = require("../helpers");

describe("Backup API integration (external server)", () => {
  let fake, t, api;
  beforeAll(async () => {
    fake = await startFakeBackupApi();
    t = await buildTestApp({ backupApiUrl: fake.url });
    api = request(t.base);
  });
  afterAll(async () => { await t.close(); await fake.close(); });
  beforeEach(() => { fake.state.mode = "ok"; fake.state.requests.length = 0; });

  const up = (name = "b.txt", body = "b-" + Math.random()) =>
    api.post("/api/files/upload").set(ALICE).field("description", "nightly").attach("file", sample.txt(body), name);

  test("[TC-BKP-01] a completed upload calls POST /api/backups with file details and identity", async () => {
    const r = await up("db-dump.txt", "payload");
    expect(r.status).toBe(201);
    const post = fake.state.requests.find((x) => x.method === "POST");
    expect(post.url).toBe("/api/backups");
    expect(post.headers["x-user-email"]).toBe("alice@example.com");
    expect(post.body).toMatchObject({ name: "db-dump.txt", description: "nightly", source: "file-upload-module", size: 7,
      mimeType: expect.any(String), storageProvider: "local-disk", createdBy: "alice@example.com" });
    expect(post.body.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(post.body.fileId).toBe(r.body.file.id);
  });
  test("[TC-BKP-02] the backup id returned by the API (even when nested) is saved on the file", async () => {
    const r = await up();
    expect(r.body.file.backup).toMatchObject({ status: "linked", id: expect.stringMatching(/^bk-/) });
    expect(r.body.warnings).toEqual([]);
  });
  test("[TC-BKP-03] if the Backup API is unreachable the upload still succeeds with a warning", async () => {
    fake.state.mode = "down";
    const r = await up();
    expect(r.status).toBe(201);
    expect(r.body.file.status).toBe("completed");
    expect(r.body.file.backup.status).toBe("failed");
    expect(r.body.file.backup.error).toMatch(/unreachable/i);
    expect(r.body.warnings.map((w) => w.code)).toContain("BACKUP_NOT_LINKED");
  });
  test("[TC-BKP-04] if the Backup API returns HTTP 500 the upload still succeeds, backup marked failed", async () => {
    fake.state.mode = "error500";
    const r = await up();
    expect(r.status).toBe(201);
    expect(r.body.file.backup.status).toBe("failed");
  });
  test("[TC-BKP-05] a Backup API response without an id is treated as a failed link", async () => {
    fake.state.mode = "noid";
    const r = await up();
    expect(r.body.file.backup.status).toBe("failed");
    expect(r.body.file.backup.error).toMatch(/did not return/i);
  });
  test("[TC-BKP-06] POST /api/files/:id/backup retries the link after the API recovers", async () => {
    fake.state.mode = "down";
    const first = await up();
    expect(first.body.file.backup.status).toBe("failed");
    fake.state.mode = "ok";
    const r = await api.post(`/api/files/${first.body.file.id}/backup`).set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body.file.backup.status).toBe("linked");
  });
  test("[TC-BKP-07] retrying an already-linked file does not create a second backup record", async () => {
    const first = await up();
    fake.state.requests.length = 0;
    await api.post(`/api/files/${first.body.file.id}/backup`).set(ALICE);
    expect(fake.state.requests.filter((x) => x.method === "POST")).toHaveLength(0);
  });
  test("[TC-BKP-08] GET /api/files/backups returns the list from GET /api/backups", async () => {
    await up("listed.txt");
    const r = await api.get("/api/files/backups").set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body.data.length).toBeGreaterThan(0);
    expect(fake.state.requests.some((x) => x.method === "GET" && x.url === "/api/backups")).toBe(true);
  });
  test("[TC-BKP-09] GET /api/files/:id/backup returns the linked record from GET /api/backups/<id>", async () => {
    const u = await up("detail.txt");
    const r = await api.get(`/api/files/${u.body.file.id}/backup`).set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body.backup).toMatchObject({ id: u.body.file.backup.id, name: "detail.txt" });
    expect(fake.state.requests.some((x) => x.url === `/api/backups/${u.body.file.backup.id}`)).toBe(true);
  });
  test("[TC-BKP-10] listing backup records while the API is down returns a clean error", async () => {
    fake.state.mode = "down";
    const r = await api.get("/api/files/backups").set(ALICE);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("BACKUP_API_ERROR");
    expect(r.body.error.message).toMatch(/unreachable/i);
  });
  test("[TC-BKP-11] a file with no backup link returns 404 from /api/files/:id/backup", async () => {
    fake.state.mode = "down";
    const u = await up();
    fake.state.mode = "ok";
    const r = await api.get(`/api/files/${u.body.file.id}/backup`).set(ALICE);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("NO_BACKUP");
  });
  test("[TC-BKP-12] deleting a file leaves the backup record alone and says so", async () => {
    const u = await up();
    fake.state.requests.length = 0;
    const r = await api.delete(`/api/files/${u.body.file.id}`).set(ALICE);
    expect(r.status).toBe(200);
    expect(r.body.backupRecordNote).toMatch(/left untouched/i);
    expect(fake.state.requests.filter((x) => x.method !== "GET")).toHaveLength(0);
  });
});

describe("Backup API disabled by configuration", () => {
  test("[TC-BKP-13] REGISTER_BACKUP_ON_UPLOAD=false skips registration", async () => {
    const fake = await startFakeBackupApi();
    const t = await buildTestApp({ backupApiUrl: fake.url, config: { registerBackupOnUpload: false } });
    try {
      const r = await request(t.base).post("/api/files/upload").set(ALICE).attach("file", sample.txt("s"), "s.txt");
      expect(r.status).toBe(201);
      expect(r.body.file.backup.status).toBe("skipped");
      expect(fake.state.requests).toHaveLength(0);
    } finally { await t.close(); await fake.close(); }
  });
});

describe("Built-in development mock of the Backup API (same contract)", () => {
  let t, api;
  beforeAll(async () => { t = await buildTestApp(); api = request(t.base); });
  afterAll(async () => { await t.close(); });

  test("[TC-BKP-14] mock is mounted when no teammate route exists and uploads link to it end-to-end", async () => {
    expect(t.app.locals.backupMode).toBe("development-mock");
    const r = await api.post("/api/files/upload").set(ALICE).attach("file", sample.txt("m1"), "m1.txt");
    expect(r.body.file.backup.status).toBe("linked");
  });
  test("[TC-BKP-15] mock contract: POST 201 / GET list / GET by id / 404 / 400, scoped per user", async () => {
    const c = await api.post("/api/backups").set(ALICE).send({ name: "manual" });
    expect(c.status).toBe(201);
    expect((await api.post("/api/backups").set(ALICE).send({})).status).toBe(400);
    expect((await api.get(`/api/backups/${c.body.id}`).set(ALICE)).body.name).toBe("manual");
    expect((await api.get(`/api/backups/${c.body.id}`).set(BOB)).status).toBe(404);
    expect((await api.get("/api/backups").set(ALICE)).body.some((b) => b.id === c.body.id)).toBe(true);
    expect((await api.get("/api/backups").set(BOB)).body.some((b) => b.id === c.body.id)).toBe(false);
  });
});
