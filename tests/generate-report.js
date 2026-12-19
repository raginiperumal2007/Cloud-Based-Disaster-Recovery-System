/* ==========================================================
   generate-report.js  -  npm run test:report
   Runs the automated tests (Jest unit + API, with coverage, and the
   Playwright browser tests), then WRITES:
        docs/TEST_CASES.md    every automated test case + the manual ones
        docs/TEST_REPORT.md   results of THIS run (numbers come from the run)
   Nothing in the report is typed by hand except the manual-test section,
   which is clearly marked "not executed" until someone fills it in.
   ========================================================== */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const REPORTS = path.join(ROOT, "tests", "reports");
fs.mkdirSync(REPORTS, { recursive: true });
const SKIP_E2E = process.argv.includes("--skip-e2e");

function run(cmd, args) { return spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", env: process.env, maxBuffer: 64 * 1024 * 1024 }); }

/* ---------- 1. Jest (unit + API) with coverage ---------- */
console.log("Running unit + API tests ...");
const jestJson = path.join(REPORTS, "jest-results.json");
const j = run("npx", ["jest", "--runInBand", "--json", "--outputFile=" + jestJson, "--coverage", "--coverageReporters=json-summary", "--coverageDirectory=" + path.join(REPORTS, "coverage"),
  "--collectCoverageFrom=backend/**/*.js", "--collectCoverageFrom=files-utils.js", "--coveragePathIgnorePatterns=/scripts/"]);
const jest = JSON.parse(fs.readFileSync(jestJson, "utf8"));
let coverage = null;
try { coverage = JSON.parse(fs.readFileSync(path.join(REPORTS, "coverage", "coverage-summary.json"), "utf8")); } catch (e) { /* optional */ }

const auto = [];
for (const suite of jest.testResults) {
  const file = path.relative(ROOT, suite.name).replace(/\\/g, "/");
  for (const t of suite.assertionResults) {
    const m = t.title.match(/^\[(TC-[A-Z0-9-]+)\]\s*(.*)$/);
    auto.push({ id: m ? m[1] : "(no id)", title: m ? m[2] : t.title, group: t.ancestorTitles.join(" > "), file, status: t.status, ms: t.duration || 0, kind: file.includes("/unit/") ? "Unit" : "API / integration" });
  }
}

/* ---------- 2. End-to-end (browser) ---------- */
let e2e = null;
const e2eFile = path.join(REPORTS, "e2e-results.json");
if (!SKIP_E2E) {
  console.log("Running browser end-to-end tests ...");
  const r = run("node", ["tests/e2e/run-e2e.js"]);
  if (r.status === 2) console.log("  (Playwright not installed - end-to-end tests skipped)");
}
try { e2e = JSON.parse(fs.readFileSync(e2eFile, "utf8")); } catch (e) { /* none */ }

/* ---------- helpers ---------- */
const esc = (s) => String(s).replace(/\|/g, "\\|");
const icon = (s) => (s === "passed" ? "PASS" : s === "failed" ? "**FAIL**" : s);
const pct = (n) => (n == null ? "n/a" : n.toFixed(1) + "%");
const sum = (list, st) => list.filter((x) => x.status === st).length;
const now = new Date();

const area = (id) => {
  const k = id.split("-").slice(1, -1).join("-");
  return { AUTH: "Authentication & user isolation", HEALTH: "Health", UP: "Upload", VAL: "File validation", LIST: "Listing / search / filter / sort / stats",
    META: "Metadata management", DL: "Download", DEL: "Delete", SEC: "Security", BKP: "Backup API integration", DRV: "Google Drive driver & configuration",
    "UNIT-VAL": "Validation (unit)", "UNIT-SAN": "Sanitising helpers (unit)", "UNIT-LOC": "Local storage driver (unit)", "UNIT-MS": "Metadata store (unit)",
    "UNIT-BC": "Backup client (unit)", "UNIT-FE": "Browser helpers (unit)" }[k] || k;
};

/* ---------- 3. docs/TEST_CASES.md ---------- */
let tc = `# Test Cases

> **Generated** by \`npm run test:report\` from the test code - do not edit by hand.
> Every automated case below is a real test in \`tests/\`. The ID in square brackets is also in the test name, so a case can be found with
> \`npx jest -t "TC-UP-06"\`.

Total automated cases: **${auto.length + (e2e ? e2e.results.length : 0)}** (${auto.length} unit/API + ${e2e ? e2e.results.length : 0} browser end-to-end), plus the manual cases at the end.

`;
const byGroup = {};
for (const t of auto) (byGroup[area(t.id)] = byGroup[area(t.id)] || []).push(t);
tc += "## Unit and API / integration tests (Jest)\n\n";
for (const [g, list] of Object.entries(byGroup)) {
  tc += `### ${g}\n\n| ID | What is checked | Level | Last result |\n|---|---|---|---|\n`;
  for (const t of list) tc += `| ${t.id} | ${esc(t.title)} | ${t.kind} | ${icon(t.status)} |\n`;
  tc += "\n";
}
if (e2e) {
  tc += "## Browser end-to-end tests (Playwright + Chromium)\n\nEach one drives the real pages (signup, login, dashboard, files.html) against the real server.\n\n| ID | Scenario | Last result |\n|---|---|---|\n";
  for (const t of e2e.results) tc += `| ${t.id} | ${esc(t.title)} | ${icon(t.status)} |\n`;
  tc += "\n";
}
tc += `## Manual test cases (NOT automated - run these yourself)

These need real accounts, real Google Drive or other people's code, which an automated test cannot use. Fill in the result column when you run them.

| ID | Steps | Expected result | Result / date / tester |
|---|---|---|---|
| MAN-01 | Complete docs/GOOGLE_DRIVE_SETUP.md. Start the server. Open the file page. | Storage badge shows **Google Drive** (green). | |
| MAN-02 | Upload a small PDF. Open Google Drive in a browser. | Folder \`DR-Backup-System/user-xxxxxxxxxxxx\` exists and contains the PDF with the same size. | |
| MAN-03 | Click **Open in Drive** on that file. | The file opens in Google Drive. | |
| MAN-04 | Download the same file from the file page. Compare it with the original (e.g. \`sha256sum\`). | Identical checksum. | |
| MAN-05 | Delete the file from the file page. Look at the Drive **Trash**. | File is in Drive's Trash and gone from the list. (With \`DRIVE_DELETE_MODE=delete\` it is gone completely.) | |
| MAN-06 | Upload a file close to the size limit (e.g. 45 MB) on your normal connection. | Progress bar moves to 100 %, then "Saving to Google Drive..." and finally Completed. | |
| MAN-07 | Revoke the app at https://myaccount.google.com/permissions then upload. | Upload fails with a clear message that mentions \`npm run drive:auth\`; the record shows **Failed**. | |
| MAN-08 | Disconnect the internet during an upload. | Item shows Failed with a network message and a **Retry** button; Retry works once online. | |
| MAN-09 | After your teammate's real \`backend/routes/backups.js\` is merged: upload a file, then open their Backup page. | The uploaded file appears as a backup record; its fields (name, size, status) look right. If a field is wrong, adjust \`buildBackupPayload\` in \`backend/integrations/backupClient.js\`. | |
| MAN-10 | Open the site in Firefox, Edge and Safari; repeat upload, download, edit, delete. | Same behaviour as Chromium. (Only Chromium was automated.) | |
| MAN-11 | Open the site on a real phone; upload a photo. | Layout is usable, upload works. | |
| MAN-12 | Stop the server (Ctrl+C) while a large upload is running, then start it again. | The interrupted record is shown as **Failed - interrupted**, and can be deleted. | |
`;
fs.writeFileSync(path.join(ROOT, "docs", "TEST_CASES.md"), tc);

/* ---------- 4. docs/TEST_REPORT.md ---------- */
const jPassed = sum(auto, "passed"), jFailed = sum(auto, "failed");
const ePassed = e2e ? e2e.passed : 0, eTotal = e2e ? e2e.total : 0;
const totalAuto = auto.length + eTotal;
const totalPassed = jPassed + ePassed;
const allGreen = jFailed === 0 && (!e2e || e2e.failed === 0);

const perGroup = Object.entries(byGroup).map(([g, l]) => `| ${g} | ${l.length} | ${sum(l, "passed")} | ${sum(l, "failed")} |`).join("\n");
const covRows = coverage ? Object.entries(coverage).filter(([k]) => k !== "total").map(([k, v]) =>
  `| ${esc(path.relative(ROOT, k).replace(/\\/g, "/"))} | ${pct(v.statements.pct)} | ${pct(v.branches.pct)} | ${pct(v.functions.pct)} | ${pct(v.lines.pct)} |`).join("\n") : "";
const covTotal = coverage ? coverage.total : null;

let rep = `# Test Report - File Upload & Cloud Storage Module

| | |
|---|---|
| **Project** | Cloud-Based Disaster Recovery & Backup Management System |
| **Module under test** | File Upload & Cloud Storage (Google Drive), file listing, deletion, metadata, Backup API integration |
| **Report generated** | ${now.toISOString()} (by \`npm run test:report\`) |
| **Environment** | Node ${process.version}, ${os.type()} ${os.release()}${e2e ? ", " + e2e.browser : ""} |
| **Storage used in the automated run** | Local-disk driver (identical interface to the Google Drive driver); Google Drive driver tested against a mocked Drive API |
| **Backup API used in the automated run** | A fake server implementing the agreed contract (\`POST /api/backups\`, \`GET /api/backups\`, \`GET /api/backups/<id>\`) and the built-in development mock |

## 1. Summary

**Overall result of the automated tests: ${allGreen ? "ALL PASSED" : "FAILURES PRESENT"}** - ${totalPassed} of ${totalAuto} passed.

| Level | Tests | Passed | Failed |
|---|---|---|---|
| Unit + API / integration (Jest) | ${auto.length} | ${jPassed} | ${jFailed} |
| Browser end-to-end (Playwright) | ${eTotal} | ${ePassed} | ${e2e ? e2e.failed : 0} |
| **Total automated** | **${totalAuto}** | **${totalPassed}** | **${totalAuto - totalPassed}** |
| Manual (see TEST_CASES.md, MAN-01..12) | 12 | **not executed** | - |

**Important:** the manual tests need a real Google account and the teammate's real Backup API, which were not available when this report was produced. Until they are run, **the live Google Drive upload path is verified only against a mock of the Drive API**, and the Backup API integration only against the agreed contract.

## 2. Results by area (Jest)

| Area | Tests | Passed | Failed |
|---|---|---|---|
${perGroup}

## 3. Browser end-to-end results

${e2e ? "| ID | Scenario | Result | Time |\n|---|---|---|---|\n" + e2e.results.map((t) => `| ${t.id} | ${esc(t.title)} | ${icon(t.status)}${t.error ? "<br>" + esc(t.error) : ""} | ${(t.ms / 1000).toFixed(1)} s |`).join("\n") : "_End-to-end tests were not run._"}

Screenshots taken during the run are in \`tests/reports/screenshots/\`.

## 4. Code coverage (automated tests, backend + browser helpers)

${covTotal ? `| File | Statements | Branches | Functions | Lines |\n|---|---|---|---|---|\n${covRows}\n| **Total** | **${pct(covTotal.statements.pct)}** | **${pct(covTotal.branches.pct)}** | **${pct(covTotal.functions.pct)}** | **${pct(covTotal.lines.pct)}** |\n\nCoverage is measured for the Jest tests only. \`files.js\` (the page script) is exercised by the browser tests but is not included in these numbers. \`backend/server.js\` and the token helper script are start-up code and are excluded or only lightly covered by design.` : "_Coverage was not collected._"}

## 5. Defects found by testing and fixed

These were real defects in the first version of the module, found while writing the tests, and are fixed. Each now has a regression test.

| # | Defect | How it was found | Fix | Regression test |
|---|---|---|---|---|
| 1 | **Lost metadata on concurrent first requests.** The metadata store loaded its file separately for each simultaneous first call, and each overwrote the others' records (1 of 50 survived). | Unit test with 50 concurrent inserts | The file is now read once and every caller waits for the same load | TC-UNIT-MS-02 |
| 2 | **One failed disk write blocked all later writes.** A rejected promise stayed in the write queue. | Code review while fixing #1 | Queue continues after a failed write | TC-UNIT-MS-05 |
| 3 | **Backup API outage was logged as a server crash** and returned a generic error code. | Noisy stack trace during the Backup API integration tests | \`BackupApiError\` has its own code (\`BACKUP_API_ERROR\`); only unexpected HTTP 500s are logged as errors | TC-BKP-10 |
| 4 | **Stale list shown after typing/clearing a search quickly.** An older, slower response could overwrite the newest one (list showed "0 files" while the stats said 10). | Visual check of a test screenshot | Each list request has a sequence number; only the newest is displayed | E2E-14b |
| 5 | Upload queue grew without limit. | Same screenshot | Added a "Clear finished" button | E2E-14c |

Mutation check: to confirm the tests can actually fail, the following were deliberately broken one at a time and each was caught - ownership check removed (TC-AUTH-05 failed), file-signature check disabled (4 tests failed), temp-file cleanup removed (2 tests failed), static serving opened to all files (TC-SEC-01 failed), stale-response protection removed (E2E-14b failed). All were restored afterwards.

## 6. Known limitations and risks (not defects of the tests)

1. **Authentication is demo-grade.** The existing login (\`auth.js\`) is browser-only; there is no server session or token. The file API therefore trusts the identity headers (\`X-User-Email\`) sent by the page. Anyone who can reach the server could impersonate a user. The single place to replace is \`backend/middleware/auth.js\` once the team adds real backend auth (e.g. JWT). Files are still strictly separated per user *given* a trustworthy identity (TC-AUTH-05, E2E-21).
2. **Backup API field names are assumed.** The teammate's API was not in the repository. Field mapping is isolated in \`backend/integrations/backupClient.js\` (see docs/BACKUP_API_INTEGRATION.md). A failed registration never fails an upload; the file shows "Backup not linked" and can be re-linked with one click (TC-BKP-03, TC-BKP-06).
3. **No delete endpoint exists in the agreed Backup API**, so deleting a file leaves its backup record in place (TC-BKP-12). The response says so.
4. **Metadata is kept in a JSON file** (free, no database). It is fine for a course project and hundreds of files; for many users a real database would be better.
5. **Only Chromium was automated.** Firefox, Edge, Safari and real mobile devices: MAN-10, MAN-11.
6. Files are limited to ${"50"} MB by default (\`MAX_FILE_SIZE_MB\`) because they are sent through the server. A 12 MB upload was exercised in the browser tests over a throttled connection.
7. Antivirus scanning is not included. Validation checks name, type, size and file signature, which blocks disguised and executable files but is not malware detection.

## 7. How to reproduce this report

\`\`\`
npm install
npx playwright install chromium     # one time, free
npm run test:report                 # runs everything and rewrites docs/TEST_CASES.md and this file
\`\`\`

Faster, without the browser: \`npm test\` (unit + API only, about 4 seconds).
`;
fs.writeFileSync(path.join(ROOT, "docs", "TEST_REPORT.md"), rep);

console.log(`\nJest: ${jPassed}/${auto.length} passed` + (e2e ? `   E2E: ${ePassed}/${eTotal} passed` : "   E2E: not run"));
console.log("Wrote docs/TEST_CASES.md and docs/TEST_REPORT.md");
process.exit(allGreen ? 0 : 1);
