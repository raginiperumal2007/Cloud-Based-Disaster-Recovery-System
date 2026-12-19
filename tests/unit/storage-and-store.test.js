const fs = require("fs");
const path = require("path");
const { tmpDir, rmrf } = require("../helpers");
const { LocalDiskStorage } = require("../../backend/storage/localDiskStorage");
const { MetadataStore } = require("../../backend/services/metadataStore");

describe("LocalDiskStorage", () => {
  let dir, st, src;
  beforeAll(async () => { dir = tmpDir(); st = new LocalDiskStorage(path.join(dir, "s")); await st.ensureReady(); src = path.join(dir, "src.bin"); fs.writeFileSync(src, "local-data"); });
  afterAll(() => rmrf(dir));
  test("[TC-UNIT-LOC-01] upload -> getStream -> remove round trip", async () => {
    const r = await st.upload({ localPath: src, ownerEmail: "a@x.com" });
    expect(r.remoteId).toMatch(/^[a-f0-9]{32}$/);
    const { stream } = await st.getStream(r.remoteId);
    const chunks = []; for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).toString()).toBe("local-data");
    await st.remove(r.remoteId);
    await expect(st.getStream(r.remoteId)).rejects.toMatchObject({ status: 404 });
  });
  test("[TC-UNIT-LOC-02] remove is idempotent", async () => { await expect(st.remove("a".repeat(32))).resolves.toBeUndefined(); });
  test("[TC-UNIT-LOC-03] path traversal in a storage id is refused", async () => {
    for (const bad of ["../../etc/passwd", "..", "a/b", "", "ZZZ", "a".repeat(31)]) {
      await expect(st.getStream(bad)).rejects.toMatchObject({ status: 400 });
    }
  });
  test("[TC-UNIT-LOC-04] health reports ok for a writable folder", async () => { expect((await st.health()).ok).toBe(true); });
});

describe("MetadataStore", () => {
  let dir, file;
  beforeEach(() => { dir = tmpDir(); file = path.join(dir, "d", "files.json"); });
  afterEach(() => rmrf(dir));
  test("[TC-UNIT-MS-01] insert/get/update/remove persist to disk and reload", async () => {
    const s = new MetadataStore(file);
    await s.insert({ id: "1", displayName: "a" });
    await s.update("1", { displayName: "b" });
    const s2 = new MetadataStore(file);
    expect((await s2.get("1")).displayName).toBe("b");
    expect((await s2.get("1")).updatedAt).toBeDefined();
    expect(await s2.remove("1")).toBe(true);
    expect(await s2.remove("1")).toBe(false);
    expect(await new MetadataStore(file).all()).toEqual([]);
  });
  test("[TC-UNIT-MS-02] 50 concurrent writes all persist and the file stays valid JSON", async () => {
    const s = new MetadataStore(file);
    await Promise.all(Array.from({ length: 50 }, (_, i) => s.insert({ id: String(i) })));
    expect(JSON.parse(fs.readFileSync(file, "utf8")).files).toHaveLength(50);
    expect(fs.existsSync(file + ".tmp")).toBe(false);
  });
  test("[TC-UNIT-MS-03] a corrupted metadata file is set aside and the store starts clean (no crash)", async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ this is not json");
    const s = new MetadataStore(file);
    expect(await s.all()).toEqual([]);
    expect(fs.readdirSync(path.dirname(file)).some((f) => f.includes(".corrupt-"))).toBe(true);
  });
  test("[TC-UNIT-MS-05] one failed disk write does not block later writes", async () => {
    const s = new MetadataStore(file);
    await s.insert({ id: "ok-1" });
    const realRename = fs.promises.rename;
    fs.promises.rename = async () => { throw new Error("disk full"); };
    await expect(s.insert({ id: "fails" })).rejects.toThrow(/disk full/);
    fs.promises.rename = realRename;
    await s.insert({ id: "ok-2" });
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8")).files.map((f) => f.id);
    expect(onDisk).toEqual(expect.arrayContaining(["ok-1", "ok-2"]));
  });
  test("[TC-UNIT-MS-04] update/get of an unknown id returns null", async () => {
    const s = new MetadataStore(file);
    expect(await s.update("nope", {})).toBeNull();
    expect(await s.get("nope")).toBeNull();
  });
});
