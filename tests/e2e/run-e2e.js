/* ==========================================================
   run-e2e.js - REAL-BROWSER end-to-end tests (Playwright + Chromium).
   Starts the real server on a temp folder, then drives the actual
   pages: signup -> login -> dashboard -> files.html.

   Run:   npm run test:e2e
   First time only:   npx playwright install chromium     (free)
   Output: tests/reports/e2e-results.json + tests/reports/screenshots/
   ========================================================== */
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

let playwright;
try { playwright = require("playwright"); } catch (e) {
  try { playwright = require(require("child_process").execSync("npm root -g").toString().trim() + "/playwright"); }
  catch (e2) { console.error("Playwright is not installed. Run:  npm i -D playwright && npx playwright install chromium"); process.exit(2); }
}
const { chromium } = playwright;

const ROOT = path.resolve(__dirname, "..", "..");
const SHOTS = path.join(ROOT, "tests", "reports", "screenshots");
const RESULTS = path.join(ROOT, "tests", "reports", "e2e-results.json");
fs.mkdirSync(SHOTS, { recursive: true });

/* ---------- start / stop the real server ---------- */
function startServer(port, extraEnv = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dre2e-"));
  const env = Object.assign({}, process.env, {
    PORT: String(port), STORAGE_DRIVER: "local", DATA_DIR: path.join(tmp, "data"), TMP_DIR: path.join(tmp, "tmp"),
    LOCAL_STORAGE_DIR: path.join(tmp, "store"), MAX_FILE_SIZE_MB: "50", BACKUP_API_URL: "",
    GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_REFRESH_TOKEN: "",
  }, extraEnv);
  const child = spawn("node", ["backend/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  const ready = (async () => {
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(base + "/api/health"); if (r.ok) return; } catch (e) { /* retry */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("Server did not start:\n" + log);
  })();
  return { base, ready, tmp, stop: () => { child.kill("SIGTERM"); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

/* ---------- tiny test harness ---------- */
const results = [];
let currentPage = null;
async function test(id, title, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ id, title, status: "passed", ms: Date.now() - started });
    console.log(`  PASS  ${id}  ${title}`);
  } catch (err) {
    let shot = null;
    try { if (currentPage) { shot = `FAIL-${id}.png`; await currentPage.screenshot({ path: path.join(SHOTS, shot), fullPage: true }); } } catch (e) { /* ignore */ }
    results.push({ id, title, status: "failed", ms: Date.now() - started, error: String(err.message || err).split("\n").slice(0, 6).join(" | "), screenshot: shot });
    console.log(`  FAIL  ${id}  ${title}\n        ${String(err.message || err).split("\n")[0]}`);
  }
}
function expect(cond, message) { if (!cond) throw new Error(message || "expectation failed"); }
const eq = (a, b, what) => expect(a === b, `${what || "value"}: expected ${JSON.stringify(b)} but got ${JSON.stringify(a)}`);

/* ---------- helpers that drive the existing UI ---------- */
async function signupAndLogin(page, base, name, email, password = "secret123") {
  await page.goto(base + "/signup.html");
  await page.fill("#name", name); await page.fill("#email", email);
  await page.fill("#password", password); await page.fill("#confirmPassword", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/login.html", { timeout: 5000 });
  await page.fill("#email", email); await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard.html", { timeout: 5000 });
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), fullPage: true });

function makeFixtures(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const w = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; };
  return {
    txt: w("notes.txt", "hello from the browser test\n"),
    txt2: w("second.txt", "second file contents\n"),
    pdf: w("report.pdf", Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(4000, 65), Buffer.from("\n%%EOF")])),
    zip: w("archive.zip", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(9000, 1)])),
    exe: w("setup.exe", Buffer.from("MZ fake")),
    fakePdf: w("fake.pdf", Buffer.from("definitely not a pdf")),
    empty: w("empty.txt", Buffer.alloc(0)),
    xss: w("img-src-x-onerror-window-xss-1.txt", "xss test\n"),
    huge: w("huge.zip", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(12 * 1024 * 1024, 9)])),
  };
}

/* ========================================================== */
(async () => {
  const main = startServer(3200);
  const noBackup = startServer(3201, { BACKUP_API_URL: "http://127.0.0.1:1" });   // Backup API "down"
  await Promise.all([main.ready, noBackup.ready]);
  const fx = makeFixtures(fs.mkdtempSync(path.join(os.tmpdir(), "drfx-")));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  currentPage = page;
  const base = main.base;
  const pageErrors = []; page.on("pageerror", (e) => pageErrors.push(e.message));

  console.log("\nEnd-to-end tests (real Chromium, real server)\n");

  /* ---- existing modules must keep working ---- */
  await test("E2E-01", "Existing signup -> login -> dashboard flow still works and shows name/email/Logout", async () => {
    await signupAndLogin(page, base, "Alice Tester", "alice@example.com");
    eq(await page.textContent("#userName"), "Alice Tester", "dashboard name");
    eq(await page.textContent("#userEmail"), "alice@example.com", "dashboard email");
    expect(await page.isVisible("#logoutBtn"), "Logout button visible");
    expect((await page.textContent("body")).includes("Protected Page"), "teammate's dashboard text intact");
  });
  await test("E2E-02", "Dashboard shows the new Files & Cloud Storage card with a working link", async () => {
    await page.waitForSelector("#fmWidget");
    expect((await page.textContent("#fmWidget")).includes("Files & Cloud Storage"), "widget title");
    await shot(page, "01-dashboard-with-files-card.png");
    await page.click("#fmWidget a");
    await page.waitForURL("**/files.html");
  });
  await test("E2E-03", "files.html loads for a logged-in user with name, storage badge and upload rules", async () => {
    await page.waitForFunction(() => document.getElementById("storageBadge").textContent !== "checking...");
    eq(await page.textContent("#userEmail"), "alice@example.com");
    expect((await page.textContent("#storageBadge")).includes("Local disk"), "storage badge");
    expect((await page.textContent("#limitsHint")).includes("50 MB"), "limits hint");
    expect((await page.textContent("#fileRows")).includes("No files yet"), "empty state");
    await shot(page, "02-files-page-empty.png");
  });

  /* ---- upload ---- */
  await test("E2E-04", "Upload a valid file: progress item completes, file is listed, stats update", async () => {
    await page.setInputFiles("#fileInput", fx.txt);
    await page.waitForSelector(".fm-q-item .fm-badge.ok");
    expect((await page.textContent(".fm-q-item")).includes("Stored successfully"), "success message");
    await page.waitForSelector("#fileRows tr td.fm-fname, #fileRows .fm-fname");
    eq((await page.textContent("#fileRows .fm-fname")).trim(), "notes.txt");
    eq((await page.textContent("#statFiles")).trim(), "1", "stat files");
    expect((await page.textContent("#fileRows")).includes("Completed"), "status badge");
    expect((await page.textContent("#fileRows")).includes("Backup linked"), "backup badge");
    await shot(page, "03-upload-completed.png");
  });
  await test("E2E-05", "Upload with description and tags: both are shown in the list", async () => {
    await page.fill("#uploadDescription", "Quarterly report");
    await page.fill("#uploadTags", "Finance, Q4");
    await page.setInputFiles("#fileInput", fx.pdf);
    await page.waitForFunction(() => document.querySelectorAll("#fileRows .fm-fname").length === 2);
    const text = await page.textContent("#fileRows");
    expect(text.includes("Quarterly report"), "description shown");
    expect(text.includes("finance") && text.includes("q4"), "tags shown lower-cased");
    await page.fill("#uploadDescription", ""); await page.fill("#uploadTags", "");
  });
  await test("E2E-06", "Client-side validation rejects a .exe instantly with a clear message; nothing is uploaded", async () => {
    await page.setInputFiles("#fileInput", fx.exe);
    await page.waitForSelector(".fm-q-item .fm-badge.err");
    const item = await page.textContent(".fm-q-item");
    expect(item.includes("Rejected") && item.includes('".exe" is not allowed'), "rejection message: " + item);
    eq((await page.textContent("#statFiles")).trim(), "2", "no new file counted");
    await shot(page, "04-client-rejection.png");
    await page.click(".fm-q-item button:has-text('Dismiss')");
  });
  await test("E2E-07", "Empty file is rejected client-side", async () => {
    await page.setInputFiles("#fileInput", fx.empty);
    await page.waitForSelector(".fm-q-item .fm-badge.err");
    expect((await page.textContent(".fm-q-item")).includes("empty"), "empty message");
    await page.click(".fm-q-item button:has-text('Dismiss')");
  });
  await test("E2E-08", "Server-side validation: a fake PDF passes the browser check but is refused by the server with its reason", async () => {
    await page.setInputFiles("#fileInput", fx.fakePdf);
    await page.waitForSelector(".fm-q-item .fm-badge.err");
    const item = await page.textContent(".fm-q-item");
    expect(item.includes("Failed") && item.includes("signature check failed"), "server message: " + item);
    expect(await page.isVisible(".fm-q-item button:has-text('Retry')"), "Retry button");
    await shot(page, "05-server-rejection.png");
    await page.click(".fm-q-item button:has-text('Dismiss')");
    eq((await page.textContent("#statFiles")).trim(), "2", "file not stored");
  });
  await test("E2E-09", "Several files at once are uploaded one after another and all complete", async () => {
    await page.setInputFiles("#fileInput", [fx.txt2, fx.zip]);
    await page.waitForFunction(() => document.querySelectorAll(".fm-q-item .fm-badge.ok").length >= 2, null, { timeout: 15000 });
    await page.waitForFunction(() => document.getElementById("statFiles").textContent.trim() === "4");
  });
  await test("E2E-10", "Drag & drop onto the drop zone uploads the file", async () => {
    const buf = fs.readFileSync(fx.txt);
    const dt = await page.evaluateHandle((b) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(b)], "dropped.txt", { type: "text/plain" })); return d; }, [...buf]);
    await page.dispatchEvent("#dropZone", "dragenter", { dataTransfer: dt });
    expect((await page.getAttribute("#dropZone", "class")).includes("over"), "drop zone highlights");
    await page.dispatchEvent("#dropZone", "drop", { dataTransfer: dt });
    await page.waitForFunction(() => [...document.querySelectorAll("#fileRows .fm-fname")].some((e) => e.textContent === "dropped.txt"));
  });
  await test("E2E-11", "Upload progress bar advances (0-100%) while a 12 MB file is sent over a throttled connection", async () => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: 3 * 1024 * 1024 });
    const seen = new Set();
    const poll = setInterval(async () => {
      try { const v = await page.getAttribute(".fm-q-item:first-child .fm-bar", "aria-valuenow"); if (v) seen.add(Number(v)); } catch (e) { /* ignore */ }
    }, 120);
    await page.setInputFiles("#fileInput", fx.huge);
    await page.waitForSelector(".fm-q-item:first-child .fm-badge.ok", { timeout: 30000 });
    clearInterval(poll);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    const mid = [...seen].filter((v) => v > 0 && v < 100);
    expect(mid.length >= 2, "expected intermediate progress values, saw: " + [...seen].join(","));
    expect(seen.has(100), "reached 100%");
    await page.waitForFunction(() => document.getElementById("statFiles").textContent.trim() === "6");
  });

  /* ---- list / search / sort / filter ---- */
  await test("E2E-12", "Search narrows the list; clearing the search restores it", async () => {
    await page.fill("#searchBox", "report");
    await page.waitForFunction(() => document.querySelectorAll("#fileRows .fm-fname").length === 1);
    eq((await page.textContent("#fileRows .fm-fname")).trim(), "report.pdf");
    await page.fill("#searchBox", "zzzz-nothing");
    await page.waitForFunction(() => document.querySelector("#fileRows .fm-empty"));
    expect((await page.textContent("#fileRows")).includes("No files match"), "empty search message");
    await page.fill("#searchBox", "");
    await page.waitForFunction(() => document.querySelectorAll("#fileRows .fm-fname").length === 6);
  });
  await test("E2E-13", "Type filter and sort (largest first) work", async () => {
    await page.selectOption("#typeFilter", "pdf");
    await page.waitForFunction(() => document.querySelectorAll("#fileRows .fm-fname").length === 1);
    await page.selectOption("#typeFilter", "");
    await page.selectOption("#sortSelect", "size:desc");
    await page.waitForFunction(() => document.querySelector("#fileRows .fm-fname").textContent === "huge.zip");
    await page.selectOption("#sortSelect", "name:asc");
    await page.waitForFunction(() => document.querySelector("#fileRows .fm-fname").textContent === "archive.zip");
    await page.selectOption("#sortSelect", "createdAt:desc");
  });
  await test("E2E-14", "Pagination: 10 per page; with 11+ files the Next/Previous buttons navigate", async () => {
    for (let i = 0; i < 5; i++) {
      const p = path.join(path.dirname(fx.txt), `bulk-${i}.txt`); fs.writeFileSync(p, "bulk " + i);
      await page.setInputFiles("#fileInput", p);
      await page.waitForFunction((n) => document.getElementById("statFiles").textContent.trim() === String(7 + n), i, { timeout: 10000 });
    }
    await page.waitForFunction(() => document.getElementById("pageInfo").textContent.includes("page 1 of 2"));
    eq(await page.locator("#fileRows .fm-fname").count(), 10, "rows on page 1");
    expect(await page.isDisabled("#prevBtn"), "Previous disabled on first page");
    await page.click("#nextBtn");
    await page.waitForFunction(() => document.getElementById("pageInfo").textContent.includes("page 2 of 2"));
    eq(await page.locator("#fileRows .fm-fname").count(), 1, "rows on page 2");
    expect(await page.isDisabled("#nextBtn"), "Next disabled on last page");
    await shot(page, "06-pagination.png");
    await page.click("#prevBtn");
    await page.waitForFunction(() => document.getElementById("pageInfo").textContent.includes("page 1 of 2"));
  });

  /* ---- metadata / download / delete ---- */
  // search, then wait until the list shows exactly the expected single file (a row COUNT alone can match a stale list)
  const searchUntil = async (text, onlyName) => {
    await page.fill("#searchBox", text);
    await page.waitForFunction((n) => { const r = document.querySelectorAll("#fileRows .fm-fname"); return r.length === 1 && r[0].textContent === n; }, onlyName);
  };
  const clearSearch = async (expectedRows) => {
    await page.fill("#searchBox", "");
    await page.waitForFunction((n) => document.querySelectorAll("#fileRows .fm-fname").length === n, expectedRows);
  };
  await test("E2E-14b", "Out-of-order responses: a slow old search result must not overwrite the newest list", async () => {
    // delay ONLY the request that has q=slowterm, so it answers after the newer (unfiltered) request
    await page.route("**/api/files?*q=slowterm*", async (route) => { await new Promise((r) => setTimeout(r, 1200)); route.continue(); });
    await page.fill("#searchBox", "slowterm");
    await page.waitForTimeout(450);                 // debounce fires, slow request is now in flight
    await page.fill("#searchBox", "");              // newer request (all files) completes first
    await page.waitForFunction(() => document.querySelectorAll("#fileRows .fm-fname").length === 10);
    await page.waitForTimeout(1600);                // the stale slow response has now arrived
    eq(await page.locator("#fileRows .fm-fname").count(), 10, "list still shows the newest results");
    expect(!(await page.textContent("#fileRows")).includes("No files match"), "stale empty-state not shown");
    await page.unroute("**/api/files?*q=slowterm*");
  });
  await test("E2E-14c", "'Clear finished' removes completed/rejected items from the upload queue", async () => {
    expect(await page.locator(".fm-q-item").count() > 0, "queue has items");
    await page.click("#clearFinishedBtn");
    eq(await page.locator(".fm-q-item").count(), 0, "queue emptied");
    expect(await page.isHidden("#clearFinishedBtn"), "button hides itself");
  });
  await test("E2E-15", "Edit metadata dialog: rename, change description and tags; validation blocks an empty name", async () => {
    await searchUntil("notes", "notes.txt");
    await page.click("#fileRows button:has-text('Edit')");
    await page.waitForSelector("#editDialog[open]");
    await page.fill("#editName", "   ");
    await page.click("#editSave");
    expect((await page.textContent("#editError")).includes("empty"), "empty-name error");
    await page.fill("#editName", "renamed-notes.txt");
    await page.fill("#editDesc", "Edited description");
    await page.fill("#editTags", "alpha, Beta");
    await shot(page, "07-edit-dialog.png");
    await page.click("#editSave");
    await page.waitForFunction(() => !document.getElementById("editDialog").open);
    await searchUntil("renamed", "renamed-notes.txt");
    const t = await page.textContent("#fileRows");
    expect(t.includes("Edited description") && t.includes("alpha") && t.includes("beta"), "new metadata shown");
    expect(t.includes("Original: notes.txt"), "original name preserved");
    await clearSearch(10);   // page size is 10
  });
  await test("E2E-16", "Download returns a file with exactly the same bytes that were uploaded", async () => {
    await searchUntil("report.pdf", "report.pdf");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#fileRows button:has-text('Download')")]);
    eq(dl.suggestedFilename(), "report.pdf", "download file name");
    const saved = path.join(os.tmpdir(), "dl-" + Date.now() + ".pdf");
    await dl.saveAs(saved);
    expect(Buffer.compare(fs.readFileSync(saved), fs.readFileSync(fx.pdf)) === 0, "downloaded bytes differ from original");
    await clearSearch(10);
  });
  await test("E2E-17", "Delete: Cancel keeps the file, Confirm removes it and updates list and stats", async () => {
    await searchUntil("second", "second.txt");
    await page.click("#fileRows button:has-text('Delete')");
    await page.waitForSelector("#deleteDialog[open]");
    expect((await page.textContent("#deleteText")).includes("second.txt"), "dialog names the file");
    await shot(page, "08-delete-dialog.png");
    await page.click("#deleteCancel");
    await page.waitForFunction(() => !document.getElementById("deleteDialog").open);
    eq(await page.locator("#fileRows .fm-fname").count(), 1, "file kept after cancel");
    const before = Number((await page.textContent("#statFiles")).trim());
    await page.click("#fileRows button:has-text('Delete')");
    await page.click("#deleteConfirm");
    await page.waitForFunction(() => document.querySelector("#fileRows .fm-empty"));
    await page.fill("#searchBox", "");
    await page.waitForFunction((b) => Number(document.getElementById("statFiles").textContent.trim()) === b - 1, before);
  });
  await test("E2E-18", "Backup records panel shows the records created by the uploads (GET /api/backups)", async () => {
    await page.click("#refreshBackupsBtn");
    await page.waitForFunction(() => document.querySelectorAll("#backupRows tr").length >= 3);
    const t = await page.textContent("#backupRows");
    expect(t.includes("report.pdf") && t.includes("completed"), "backup rows: " + t.slice(0, 200));
    await shot(page, "09-full-page.png");
  });

  /* ---- security ---- */
  await test("E2E-19", "XSS: HTML in a file name and description is shown as text and never executed", async () => {
    await page.fill("#uploadDescription", "<script>window.__xss=2</script><b>bold?</b>");
    await page.setInputFiles("#fileInput", fx.xss);
    await page.waitForFunction(() => [...document.querySelectorAll("#fileRows .fm-fname")].some((e) => e.textContent.includes("onerror")));
    eq(await page.evaluate(() => window.__xss), undefined, "window.__xss must stay undefined");
    eq(await page.locator("#fileRows img").count(), 0, "no <img> element created from the file name");
    eq(await page.locator("#fileRows b").count(), 0, "no <b> element created from the description");
    expect((await page.textContent("#fileRows")).includes("<script>window.__xss=2</script>"), "description shown literally");
    await page.fill("#uploadDescription", "");
  });
  await test("E2E-20", "No JavaScript errors were raised in the browser during the whole session", async () => {
    eq(pageErrors.length, 0, "page errors: " + pageErrors.join(" | "));
  });

  /* ---- auth ---- */
  await test("E2E-21", "A second user sees none of the first user's files (isolation in the UI)", async () => {
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p2 = await ctx2.newPage();
    await signupAndLogin(p2, base, "Bob Tester", "bob@example.com");
    await p2.goto(base + "/files.html");
    await p2.waitForFunction(() => document.getElementById("storageBadge").textContent !== "checking...");
    await p2.waitForSelector("#fileRows .fm-empty");
    expect((await p2.textContent("#fileRows")).includes("No files yet"), "Bob's list is empty");
    eq((await p2.textContent("#statFiles")).trim(), "0");
    await ctx2.close();
  });
  await test("E2E-22", "Logout from the file page returns to login, and files.html is then protected", async () => {
    await page.click("#logoutBtn");
    await page.waitForURL("**/login.html");
    await page.goto(base + "/files.html");
    await page.waitForURL("**/login.html");
  });
  await test("E2E-23", "Opening files.html without logging in redirects to login (page protection)", async () => {
    const c = await browser.newContext(); const p = await c.newPage();
    await p.goto(base + "/files.html"); await p.waitForURL("**/login.html");
    await c.close();
  });
  await test("E2E-24", "Existing login page still rejects a wrong password with its own message", async () => {
    await page.goto(base + "/login.html");
    await page.fill("#email", "alice@example.com"); await page.fill("#password", "wrong-password");
    await page.click("button[type=submit]");
    await page.waitForSelector("#message.error");
    eq((await page.textContent("#message")).trim(), "Invalid email or password.");
  });

  /* ---- resilience ---- */
  await test("E2E-25", "Backup API down: the upload still succeeds, shows 'Backup not linked' + a Link backup button", async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c.newPage(); currentPage = p;
    await signupAndLogin(p, noBackup.base, "Carol", "carol@example.com");
    await p.goto(noBackup.base + "/files.html");
    await p.waitForFunction(() => document.getElementById("storageBadge").textContent !== "checking...");
    await p.setInputFiles("#fileInput", fx.txt);
    await p.waitForSelector(".fm-q-item .fm-badge.ok");
    expect((await p.textContent(".fm-q-item")).includes("could not be registered"), "warning shown in queue");
    await p.waitForSelector("#fileRows .fm-badge.warn");
    expect((await p.textContent("#fileRows")).includes("Backup not linked"), "badge");
    expect(await p.isVisible("#fileRows button:has-text('Link backup')"), "Link backup button");
    expect((await p.textContent("#backupRows")).includes("Backup API unavailable"), "backup panel error message");
    await shot(p, "10-backup-api-down.png");
    await c.close(); currentPage = page;
  });
  await test("E2E-26", "Server unreachable: the page shows a clear 'cannot reach the server' message instead of failing silently", async () => {
    const c = await browser.newContext(); const p = await c.newPage(); currentPage = p;
    await signupAndLogin(p, base, "Dave", "dave@example.com");
    await p.route("**/api/**", (r) => r.abort());
    await p.goto(base + "/files.html");
    await p.waitForFunction(() => document.getElementById("storageBadge").textContent === "Server offline");
    expect((await p.textContent("#limitsHint")).includes("Cannot reach the server"), "hint text");
    await c.close(); currentPage = page;
  });
  await test("E2E-27", "Mobile layout (375px wide): no horizontal page scrolling and controls are visible", async () => {
    const c = await browser.newContext({ viewport: { width: 375, height: 800 } }); const p = await c.newPage(); currentPage = p;
    await signupAndLogin(p, base, "Eve", "eve@example.com");
    await p.goto(base + "/files.html");
    await p.waitForFunction(() => document.getElementById("storageBadge").textContent !== "checking...");
    await p.setInputFiles("#fileInput", fx.txt);
    await p.waitForSelector("#fileRows .fm-fname");
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow <= 1, "page overflows horizontally by " + overflow + "px");
    expect(await p.isVisible("#dropZone"), "drop zone visible");
    await shot(p, "11-mobile.png");
    await c.close(); currentPage = page;
  });
  await test("E2E-28", "Keyboard access: the drop zone is focusable and Enter / Space activate the file picker", async () => {
    const c = await browser.newContext(); const p = await c.newPage(); currentPage = p;
    await signupAndLogin(p, base, "Frank", "frank@example.com");
    await p.goto(base + "/files.html");
    await p.waitForFunction(() => document.getElementById("storageBadge").textContent !== "checking...");
    // Count calls to the hidden file input's click(). (Asserting on Chromium's native chooser popup is
    // intermittent in headless mode, so we verify our handler's behaviour directly.)
    await p.evaluate(() => { window.__pickerOpens = 0; HTMLInputElement.prototype.click = function () { if (this.id === "fileInput") window.__pickerOpens++; }; });
    await p.focus("#dropZone");
    eq(await p.evaluate(() => document.activeElement.id), "dropZone", "drop zone is focusable");
    await p.keyboard.press("Enter");
    await p.keyboard.press("Space");
    eq(await p.evaluate(() => window.__pickerOpens), 2, "picker activations from Enter and Space");
    eq(await p.getAttribute("#dropZone", "role"), "button", "role=button for screen readers");
    expect((await p.getAttribute("#dropZone", "aria-label")).length > 5, "has an accessible label");
    await c.close(); currentPage = page;
  });

  await browser.close();
  main.stop(); noBackup.stop();

  const passed = results.filter((r) => r.status === "passed").length;
  fs.writeFileSync(RESULTS, JSON.stringify({ generatedAt: new Date().toISOString(), browser: "Chromium (headless, Playwright " + require(path.dirname(require.resolve("playwright")) + "/package.json").version + ")", total: results.length, passed, failed: results.length - passed, results }, null, 2));
  console.log(`\n${passed}/${results.length} end-to-end tests passed.  Results: tests/reports/e2e-results.json\n`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
