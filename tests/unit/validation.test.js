const fs = require("fs");
const path = require("path");
const { tmpDir, rmrf, sample } = require("../helpers");
const { validateDescriptor, validateSavedFile, allowedExtensions, getExtension } = require("../../backend/utils/validation");

const MAX = 1024 * 1024;
const codes = (r) => r.errors.map((e) => e.code);

describe("validateDescriptor (name / size / mime)", () => {
  test("[TC-UNIT-VAL-01] accepts normal names and returns the extension", () => {
    const r = validateDescriptor({ originalName: "Report 2026.PDF", size: 10, mimeType: "application/pdf" }, MAX);
    expect(r.errors).toEqual([]);
    expect(r.ext).toBe("pdf");
  });
  test("[TC-UNIT-VAL-02] rejects every dangerous executable/script extension", () => {
    for (const ext of ["exe", "bat", "sh", "js", "php", "html", "svg", "jar", "ps1", "dll"]) {
      const r = validateDescriptor({ originalName: "x." + ext, size: 5 }, MAX);
      expect([ext, r.errors.length > 0]).toEqual([ext, true]);
    }
  });
  test("[TC-UNIT-VAL-03] rejects dangerous middle extensions anywhere in the name", () => {
    expect(codes(validateDescriptor({ originalName: "a.exe.pdf", size: 5 }, MAX))).toContain("DANGEROUS_NAME");
    expect(codes(validateDescriptor({ originalName: "a.js.b.txt", size: 5 }, MAX))).toContain("DANGEROUS_NAME");
    expect(validateDescriptor({ originalName: "my.report.v2.txt", size: 5 }, MAX).errors).toEqual([]);
  });
  test("[TC-UNIT-VAL-04] size boundaries: 0 rejected, limit accepted, limit+1 rejected", () => {
    expect(codes(validateDescriptor({ originalName: "a.txt", size: 0 }, MAX))).toContain("EMPTY_FILE");
    expect(validateDescriptor({ originalName: "a.txt", size: MAX }, MAX).errors).toEqual([]);
    expect(codes(validateDescriptor({ originalName: "a.txt", size: MAX + 1 }, MAX))).toContain("FILE_TOO_LARGE");
  });
  test("[TC-UNIT-VAL-05] names that are empty, only dots/spaces or hidden files are handled", () => {
    expect(codes(validateDescriptor({ originalName: "", size: 5 }, MAX))).toContain("INVALID_NAME");
    expect(codes(validateDescriptor({ originalName: "...", size: 5 }, MAX))).toContain("INVALID_NAME");
    expect(codes(validateDescriptor({ originalName: "   ", size: 5 }, MAX))).toContain("INVALID_NAME");
    expect(codes(validateDescriptor({ originalName: ".htaccess", size: 5 }, MAX))).toContain("NO_EXTENSION");
  });
  test("[TC-UNIT-VAL-06] MIME: octet-stream and missing MIME pass, wrong MIME fails, parameters are ignored", () => {
    expect(validateDescriptor({ originalName: "a.csv", size: 5, mimeType: "application/octet-stream" }, MAX).errors).toEqual([]);
    expect(validateDescriptor({ originalName: "a.csv", size: 5 }, MAX).errors).toEqual([]);
    expect(validateDescriptor({ originalName: "a.txt", size: 5, mimeType: "text/plain; charset=utf-8" }, MAX).errors).toEqual([]);
    expect(codes(validateDescriptor({ originalName: "a.pdf", size: 5, mimeType: "image/png" }, MAX))).toContain("MIME_MISMATCH");
  });
  test("[TC-UNIT-VAL-07] Windows quirk: .csv sent as application/vnd.ms-excel is accepted", () => {
    expect(validateDescriptor({ originalName: "a.csv", size: 5, mimeType: "application/vnd.ms-excel" }, MAX).errors).toEqual([]);
  });
  test("[TC-UNIT-VAL-08] allow-list contains no executable types and helper functions behave", () => {
    const list = allowedExtensions();
    for (const bad of ["exe", "bat", "sh", "js", "php", "html"]) expect(list).not.toContain(bad);
    expect(getExtension("a.b.TAR.GZ")).toBe("gz");
    expect(getExtension("noext")).toBe("");
  });
});

describe("validateSavedFile (content checks)", () => {
  let dir;
  beforeAll(() => { dir = tmpDir(); });
  afterAll(() => rmrf(dir));
  const save = (buf) => { const p = path.join(dir, Math.random().toString(36).slice(2)); fs.writeFileSync(p, buf); return p; };
  const check = (buf, name, mime) => validateSavedFile(save(buf), { originalName: name, mimeType: mime, size: buf.length }, MAX);

  test("[TC-UNIT-VAL-09] correct signatures pass for pdf, png, jpg, gif, zip, gz, 7z, webp, office-ole", async () => {
    const mk = (...b) => Buffer.concat([Buffer.from(b), Buffer.alloc(24)]);
    const cases = {
      "a.pdf": Buffer.from("%PDF-1.7 x"), "a.png": mk(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "a.jpg": mk(0xff, 0xd8, 0xff),
      "a.gif": Buffer.from("GIF89a....."), "a.zip": mk(0x50, 0x4b, 0x03, 0x04), "a.gz": mk(0x1f, 0x8b), "a.7z": mk(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c),
      "a.webp": Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(8)]),
      "a.doc": mk(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), "a.xlsx": mk(0x50, 0x4b, 0x03, 0x04),
    };
    for (const [name, buf] of Object.entries(cases)) {
      const r = await check(buf, name);
      expect([name, r.ok]).toEqual([name, true]);
    }
  });
  test("[TC-UNIT-VAL-10] wrong signatures fail with CONTENT_MISMATCH", async () => {
    for (const name of ["a.pdf", "a.png", "a.jpg", "a.gif", "a.zip", "a.gz", "a.7z", "a.webp", "a.docx", "a.doc"]) {
      const r = await check(Buffer.from("plain text content here"), name);
      expect([name, codes(r)]).toEqual([name, ["CONTENT_MISMATCH"]]);
    }
  });
  test("[TC-UNIT-VAL-11] JSON: valid passes, BOM is tolerated, invalid fails", async () => {
    expect((await check(sample.json(), "a.json")).ok).toBe(true);
    expect((await check(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), sample.json()]), "a.json")).ok).toBe(true);
    expect(codes(await check(Buffer.from("{'single': 'quotes'}"), "a.json"))).toContain("INVALID_JSON");
  });
  test("[TC-UNIT-VAL-12] .bak accepts arbitrary binary data (database dumps)", async () => {
    expect((await check(Buffer.from([0, 1, 2, 3, 250, 251]), "db.bak", "application/octet-stream")).ok).toBe(true);
  });
  test("[TC-UNIT-VAL-13] a tiny file shorter than its signature is rejected, not crashed on", async () => {
    expect(codes(await check(Buffer.from("%P"), "a.pdf"))).toContain("CONTENT_MISMATCH");
  });
});
