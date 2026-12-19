const { BackupClient, BackupApiError, buildBackupPayload, extractId, extractList } = require("../../backend/integrations/backupClient");

const rec = { id: "f1", displayName: "x.txt", originalName: "x.txt", description: "d", size: 5, mimeType: "text/plain", sha256: "ab", ownerEmail: "a@x.com",
  createdAt: "2026-01-01T00:00:00Z", storage: { provider: "google-drive", remoteId: "R1", webViewLink: "https://l" } };
const resp = (status, body, text) => ({ ok: status >= 200 && status < 300, status, text: async () => (text !== undefined ? text : JSON.stringify(body)) });

describe("backupClient", () => {
  test("[TC-UNIT-BC-01] extractId understands id, _id, backupId and nested data/backup/result", () => {
    expect(extractId({ id: 5 })).toBe("5");
    expect(extractId({ _id: "m" })).toBe("m");
    expect(extractId({ backupId: "b" })).toBe("b");
    expect(extractId({ data: { id: "d" } })).toBe("d");
    expect(extractId({ result: { backup: { _id: "deep" } } })).toBe("deep");
    expect(extractId({})).toBeNull();
    expect(extractId(null)).toBeNull();
    expect(extractId("str")).toBeNull();
  });
  test("[TC-UNIT-BC-02] extractList understands array, data, backups, items", () => {
    expect(extractList([1])).toEqual([1]);
    expect(extractList({ data: [2] })).toEqual([2]);
    expect(extractList({ backups: [3] })).toEqual([3]);
    expect(extractList({ items: [4] })).toEqual([4]);
    expect(extractList({ nothing: 1 })).toEqual([]);
    expect(extractList(null)).toEqual([]);
  });
  test("[TC-UNIT-BC-03] payload contains the fields the Backup API needs", () => {
    expect(buildBackupPayload(rec)).toMatchObject({ name: "x.txt", size: 5, checksum: "ab", fileId: "f1", storageProvider: "google-drive", storageRef: "R1", createdBy: "a@x.com" });
  });
  test("[TC-UNIT-BC-04] create() POSTs JSON to /api/backups and sends identity headers", async () => {
    const calls = [];
    const c = new BackupClient({ baseUrl: "http://api.test/", fetchImpl: async (u, o) => { calls.push([u, o]); return resp(201, { id: "B1" }); } });
    const out = await c.create(rec, { email: "a@x.com", name: "A" });
    expect(out.id).toBe("B1");
    expect(calls[0][0]).toBe("http://api.test/api/backups");
    expect(calls[0][1].method).toBe("POST");
    expect(calls[0][1].headers["Content-Type"]).toBe("application/json");
    expect(calls[0][1].headers["X-User-Email"]).toBe("a@x.com");
    expect(JSON.parse(calls[0][1].body).fileId).toBe("f1");
  });
  test("[TC-UNIT-BC-05] baseUrl may be a function (resolved lazily after the server starts)", async () => {
    let port = 0; const urls = [];
    const c = new BackupClient({ baseUrl: () => `http://127.0.0.1:${port}`, fetchImpl: async (u) => { urls.push(u); return resp(200, []); } });
    port = 4321; await c.list({ email: "a@x.com" });
    expect(urls[0]).toBe("http://127.0.0.1:4321/api/backups");
  });
  test("[TC-UNIT-BC-06] get() encodes the id and a 404 becomes BackupApiError(404)", async () => {
    const urls = [];
    const c = new BackupClient({ baseUrl: "http://x", fetchImpl: async (u) => { urls.push(u); return resp(404, { error: "nope" }); } });
    await expect(c.get("a/b", {})).rejects.toMatchObject({ name: "BackupApiError", status: 404 });
    expect(urls[0]).toBe("http://x/api/backups/a%2Fb");
  });
  test("[TC-UNIT-BC-07] network failure, timeout and non-JSON error body are all reported as BackupApiError", async () => {
    const net = new BackupClient({ baseUrl: "http://x", fetchImpl: async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }); } });
    await expect(net.list({})).rejects.toThrow(/unreachable \(ECONNREFUSED\)/);
    const to = new BackupClient({ baseUrl: "http://x", fetchImpl: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } });
    await expect(to.list({})).rejects.toThrow(/timed out/);
    const html = new BackupClient({ baseUrl: "http://x", fetchImpl: async () => resp(502, null, "<html>Bad gateway</html>") });
    await expect(html.list({})).rejects.toBeInstanceOf(BackupApiError);
  });
  test("[TC-UNIT-BC-08] a 200 response with an empty body on create is treated as missing id", async () => {
    const c = new BackupClient({ baseUrl: "http://x", fetchImpl: async () => resp(200, null, "") });
    await expect(c.create(rec, {})).rejects.toThrow(/did not return a backup id/);
  });
});
