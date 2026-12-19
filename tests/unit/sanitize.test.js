const { sanitizeFileName, cleanText, parseTags, ownerKey, escapeRegex } = require("../../backend/utils/sanitize");

describe("sanitize helpers", () => {
  test("[TC-UNIT-SAN-01] sanitizeFileName strips paths, control chars, reserved characters and leading dots", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("C:\\Users\\me\\doc.txt")).toBe("doc.txt");
    expect(sanitizeFileName("a\u0000b\u001f.txt")).toBe("ab.txt");
    expect(sanitizeFileName('we<ir>d:"na|me?*.txt')).toBe("we_ir_d__na_me__.txt");
    expect(sanitizeFileName(".hidden.txt")).toBe("hidden.txt");
    expect(sanitizeFileName(null)).toBe("");
  });
  test("[TC-UNIT-SAN-02] very long names are shortened but keep their extension", () => {
    const out = sanitizeFileName("a".repeat(400) + ".pdf");
    expect(out.length).toBeLessThanOrEqual(150);
    expect(out.endsWith(".pdf")).toBe(true);
  });
  test("[TC-UNIT-SAN-03] parseTags handles strings, arrays, JSON, limits and junk", () => {
    expect(parseTags("A, b ,B,,c")).toEqual(["a", "b", "c"]);
    expect(parseTags(["X", "x", " y "])).toEqual(["x", "y"]);
    expect(parseTags('["Json","tag"]')).toEqual(["json", "tag"]);
    expect(parseTags("")).toEqual([]);
    expect(parseTags(undefined)).toEqual([]);
    expect(parseTags(Array.from({ length: 30 }, (_, i) => "t" + i))).toHaveLength(10);
    expect(parseTags("<script>")).toEqual(["script"]);
    expect(parseTags("x".repeat(100))[0]).toHaveLength(30);
  });
  test("[TC-UNIT-SAN-04] cleanText trims, limits and removes control characters but keeps newlines/tabs", () => {
    expect(cleanText("  hi\u0007there  ", 50)).toBe("hithere");
    expect(cleanText("a".repeat(600), 500)).toHaveLength(500);
    expect(cleanText(null, 10)).toBe("");
    expect(cleanText("l1\nl2\tx", 50)).toBe("l1\nl2\tx");
  });
  test("[TC-UNIT-SAN-05] ownerKey is stable, case-insensitive and does not leak the address", () => {
    expect(ownerKey("A@x.com")).toBe(ownerKey("a@x.com"));
    expect(ownerKey("a@x.com")).toMatch(/^[a-f0-9]{12}$/);
    expect(ownerKey("a@x.com")).not.toContain("a@x");
  });
  test("[TC-UNIT-SAN-06] escapeRegex neutralises every special character", () => {
    const s = ".*+?^${}()|[]\\";
    expect(new RegExp(escapeRegex(s)).test(s)).toBe(true);
    expect(new RegExp(escapeRegex(".*")).test("abc")).toBe(false);
  });
});
