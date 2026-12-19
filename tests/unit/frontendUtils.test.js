const U = require("../../files-utils.js");
const cfg = { maxFileSizeMB: 2, allowedExtensions: ["pdf", "txt", "zip", "png"] };

describe("files-utils.js (browser helpers)", () => {
  test("[TC-UNIT-FE-01] formatBytes", () => {
    expect(U.formatBytes(0)).toBe("0 B");
    expect(U.formatBytes(1023)).toBe("1023 B");
    expect(U.formatBytes(1024)).toBe("1 KB");
    expect(U.formatBytes(1536)).toBe("1.5 KB");
    expect(U.formatBytes(5 * 1024 * 1024)).toBe("5 MB");
    expect(U.formatBytes(150 * 1024 * 1024)).toBe("150 MB");
    expect(U.formatBytes(3 * 1024 ** 3)).toBe("3 GB");
    expect(U.formatBytes(-1)).toBe("-");
    expect(U.formatBytes(NaN)).toBe("-");
    expect(U.formatBytes("5")).toBe("-");
  });
  test("[TC-UNIT-FE-02] formatDate handles good and bad input", () => {
    expect(U.formatDate("2026-12-18T08:20:50Z")).toMatch(/2026/);
    expect(U.formatDate(null)).toBe("-");
    expect(U.formatDate("garbage")).toBe("-");
  });
  test("[TC-UNIT-FE-03] validateClient accepts a good file", () => {
    expect(U.validateClient({ name: "a.pdf", size: 100 }, cfg)).toEqual({ ok: true, errors: [] });
  });
  test("[TC-UNIT-FE-04] validateClient rejects type, extension-less, double extension, empty and oversize", () => {
    expect(U.validateClient({ name: "a.exe", size: 5 }, cfg).ok).toBe(false);
    expect(U.validateClient({ name: "README", size: 5 }, cfg).errors[0]).toMatch(/extension/);
    expect(U.validateClient({ name: "x.php.txt", size: 5 }, cfg).errors[0]).toMatch(/blocked/);
    expect(U.validateClient({ name: "a.txt", size: 0 }, cfg).errors[0]).toMatch(/empty/);
    expect(U.validateClient({ name: "a.txt", size: 2 * 1024 * 1024 + 1 }, cfg).errors[0]).toMatch(/limit is 2 MB/);
    expect(U.validateClient({ name: "a.txt", size: 2 * 1024 * 1024 }, cfg).ok).toBe(true);
  });
  test("[TC-UNIT-FE-05] validateClient reports several problems at once", () => {
    expect(U.validateClient({ name: "a.exe", size: 0 }, cfg).errors.length).toBeGreaterThanOrEqual(2);
  });
  test("[TC-UNIT-FE-06] labels", () => {
    expect(U.statusLabel("completed")).toBe("Completed");
    expect(U.statusLabel("weird")).toBe("weird");
    expect(U.backupLabel("linked")).toBe("Backup linked");
    expect(U.backupLabel(undefined)).toBe("No backup record");
  });
  test("[TC-UNIT-FE-07] client rules match the server allow-list and dangerous list", () => {
    const server = require("../../backend/utils/validation");
    const dangerousServerSide = ["exe", "bat", "sh", "js", "php", "html", "svg", "jar", "ps1", "dll", "py", "vbs"];
    const full = { maxFileSizeMB: 50, allowedExtensions: server.allowedExtensions() };
    for (const e of dangerousServerSide) expect([e, U.validateClient({ name: "a." + e, size: 5 }, full).ok]).toEqual([e, false]);
    for (const e of server.allowedExtensions()) expect([e, U.validateClient({ name: "a." + e, size: 5 }, full).ok]).toEqual([e, true]);
  });
});
