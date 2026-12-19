# Test Report - File Upload & Cloud Storage Module

| | |
|---|---|
| **Project** | Cloud-Based Disaster Recovery & Backup Management System |
| **Module under test** | File Upload & Cloud Storage (Google Drive), file listing, deletion, metadata, Backup API integration |
| **Report generated** | 2026-12-19T05:07:01.643Z (by `npm run test:report`) |
| **Environment** | Node v22.23.5, Linux 6.18.44-fc-v3140, Chromium (headless, Playwright 1.63.0) |
| **Storage used in the automated run** | Local-disk driver (identical interface to the Google Drive driver); Google Drive driver tested against a mocked Drive API |
| **Backup API used in the automated run** | A fake server implementing the agreed contract (`POST /api/backups`, `GET /api/backups`, `GET /api/backups/<id>`) and the built-in development mock |

## 1. Summary

**Overall result of the automated tests: ALL PASSED** - 170 of 170 passed.

| Level | Tests | Passed | Failed |
|---|---|---|---|
| Unit + API / integration (Jest) | 140 | 140 | 0 |
| Browser end-to-end (Playwright) | 30 | 30 | 0 |
| **Total automated** | **170** | **170** | **0** |
| Manual (see TEST_CASES.md, MAN-01..12) | 12 | **not executed** | - |

**Important:** the manual tests need a real Google account and the teammate's real Backup API, which were not available when this report was produced. Until they are run, **the live Google Drive upload path is verified only against a mock of the Drive API**, and the Backup API integration only against the agreed contract.

## 2. Results by area (Jest)

| Area | Tests | Passed | Failed |
|---|---|---|---|
| Google Drive driver & configuration | 20 | 20 | 0 |
| Authentication & user isolation | 5 | 5 | 0 |
| Health | 1 | 1 | 0 |
| Upload | 14 | 14 | 0 |
| File validation | 11 | 11 | 0 |
| Listing / search / filter / sort / stats | 8 | 8 | 0 |
| Metadata management | 9 | 9 | 0 |
| Download | 3 | 3 | 0 |
| Delete | 5 | 5 | 0 |
| Security | 6 | 6 | 0 |
| Backup API integration | 15 | 15 | 0 |
| Local storage driver (unit) | 4 | 4 | 0 |
| Metadata store (unit) | 5 | 5 | 0 |
| Validation (unit) | 13 | 13 | 0 |
| Sanitising helpers (unit) | 6 | 6 | 0 |
| Browser helpers (unit) | 7 | 7 | 0 |
| Backup client (unit) | 8 | 8 | 0 |

## 3. Browser end-to-end results

| ID | Scenario | Result | Time |
|---|---|---|---|
| E2E-01 | Existing signup -> login -> dashboard flow still works and shows name/email/Logout | PASS | 1.6 s |
| E2E-02 | Dashboard shows the new Files & Cloud Storage card with a working link | PASS | 0.2 s |
| E2E-03 | files.html loads for a logged-in user with name, storage badge and upload rules | PASS | 0.2 s |
| E2E-04 | Upload a valid file: progress item completes, file is listed, stats update | PASS | 0.3 s |
| E2E-05 | Upload with description and tags: both are shown in the list | PASS | 0.1 s |
| E2E-06 | Client-side validation rejects a .exe instantly with a clear message; nothing is uploaded | PASS | 0.2 s |
| E2E-07 | Empty file is rejected client-side | PASS | 0.0 s |
| E2E-08 | Server-side validation: a fake PDF passes the browser check but is refused by the server with its reason | PASS | 0.2 s |
| E2E-09 | Several files at once are uploaded one after another and all complete | PASS | 0.1 s |
| E2E-10 | Drag & drop onto the drop zone uploads the file | PASS | 0.1 s |
| E2E-11 | Upload progress bar advances (0-100%) while a 12 MB file is sent over a throttled connection | PASS | 4.3 s |
| E2E-12 | Search narrows the list; clearing the search restores it | PASS | 1.0 s |
| E2E-13 | Type filter and sort (largest first) work | PASS | 0.1 s |
| E2E-14 | Pagination: 10 per page; with 11+ files the Next/Previous buttons navigate | PASS | 0.6 s |
| E2E-14b | Out-of-order responses: a slow old search result must not overwrite the newest list | PASS | 2.1 s |
| E2E-14c | 'Clear finished' removes completed/rejected items from the upload queue | PASS | 0.0 s |
| E2E-15 | Edit metadata dialog: rename, change description and tags; validation blocks an empty name | PASS | 1.0 s |
| E2E-16 | Download returns a file with exactly the same bytes that were uploaded | PASS | 0.7 s |
| E2E-17 | Delete: Cancel keeps the file, Confirm removes it and updates list and stats | PASS | 0.6 s |
| E2E-18 | Backup records panel shows the records created by the uploads (GET /api/backups) | PASS | 0.2 s |
| E2E-19 | XSS: HTML in a file name and description is shown as text and never executed | PASS | 0.2 s |
| E2E-20 | No JavaScript errors were raised in the browser during the whole session | PASS | 0.0 s |
| E2E-21 | A second user sees none of the first user's files (isolation in the UI) | PASS | 1.6 s |
| E2E-22 | Logout from the file page returns to login, and files.html is then protected | PASS | 0.1 s |
| E2E-23 | Opening files.html without logging in redirects to login (page protection) | PASS | 0.1 s |
| E2E-24 | Existing login page still rejects a wrong password with its own message | PASS | 0.2 s |
| E2E-25 | Backup API down: the upload still succeeds, shows 'Backup not linked' + a Link backup button | PASS | 1.9 s |
| E2E-26 | Server unreachable: the page shows a clear 'cannot reach the server' message instead of failing silently | PASS | 1.6 s |
| E2E-27 | Mobile layout (375px wide): no horizontal page scrolling and controls are visible | PASS | 1.7 s |
| E2E-28 | Keyboard access: the drop zone is focusable and Enter / Space activate the file picker | PASS | 1.6 s |

Screenshots taken during the run are in `tests/reports/screenshots/`.

## 4. Code coverage (automated tests, backend + browser helpers)

| File | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| files-utils.js | 96.0% | 86.3% | 100.0% | 97.1% |
| backend/app.js | 86.6% | 64.7% | 88.9% | 91.5% |
| backend/server.js | 0.0% | 0.0% | 0.0% | 0.0% |
| backend/config/index.js | 100.0% | 94.3% | 100.0% | 100.0% |
| backend/integrations/backupClient.js | 100.0% | 90.9% | 100.0% | 100.0% |
| backend/integrations/mockBackupApi.js | 100.0% | 87.5% | 100.0% | 100.0% |
| backend/middleware/auth.js | 100.0% | 100.0% | 100.0% | 100.0% |
| backend/middleware/rateLimit.js | 100.0% | 85.7% | 100.0% | 100.0% |
| backend/middleware/upload.js | 88.5% | 78.6% | 83.3% | 92.0% |
| backend/routes/files.js | 91.8% | 50.0% | 88.9% | 100.0% |
| backend/services/fileService.js | 98.7% | 88.8% | 94.7% | 100.0% |
| backend/services/metadataStore.js | 96.3% | 85.7% | 93.3% | 95.7% |
| backend/storage/googleDriveStorage.js | 98.8% | 82.7% | 100.0% | 100.0% |
| backend/storage/index.js | 81.8% | 75.0% | 100.0% | 90.0% |
| backend/storage/localDiskStorage.js | 93.8% | 75.0% | 100.0% | 96.5% |
| backend/utils/errors.js | 100.0% | 100.0% | 100.0% | 100.0% |
| backend/utils/sanitize.js | 97.3% | 95.5% | 100.0% | 100.0% |
| backend/utils/validation.js | 100.0% | 100.0% | 100.0% | 100.0% |
| **Total** | **92.9%** | **85.5%** | **92.6%** | **94.6%** |

Coverage is measured for the Jest tests only. `files.js` (the page script) is exercised by the browser tests but is not included in these numbers. `backend/server.js` and the token helper script are start-up code and are excluded or only lightly covered by design.

## 5. Defects found by testing and fixed

These were real defects in the first version of the module, found while writing the tests, and are fixed. Each now has a regression test.

| # | Defect | How it was found | Fix | Regression test |
|---|---|---|---|---|
| 1 | **Lost metadata on concurrent first requests.** The metadata store loaded its file separately for each simultaneous first call, and each overwrote the others' records (1 of 50 survived). | Unit test with 50 concurrent inserts | The file is now read once and every caller waits for the same load | TC-UNIT-MS-02 |
| 2 | **One failed disk write blocked all later writes.** A rejected promise stayed in the write queue. | Code review while fixing #1 | Queue continues after a failed write | TC-UNIT-MS-05 |
| 3 | **Backup API outage was logged as a server crash** and returned a generic error code. | Noisy stack trace during the Backup API integration tests | `BackupApiError` has its own code (`BACKUP_API_ERROR`); only unexpected HTTP 500s are logged as errors | TC-BKP-10 |
| 4 | **Stale list shown after typing/clearing a search quickly.** An older, slower response could overwrite the newest one (list showed "0 files" while the stats said 10). | Visual check of a test screenshot | Each list request has a sequence number; only the newest is displayed | E2E-14b |
| 5 | Upload queue grew without limit. | Same screenshot | Added a "Clear finished" button | E2E-14c |

Mutation check: to confirm the tests can actually fail, the following were deliberately broken one at a time and each was caught - ownership check removed (TC-AUTH-05 failed), file-signature check disabled (4 tests failed), temp-file cleanup removed (2 tests failed), static serving opened to all files (TC-SEC-01 failed), stale-response protection removed (E2E-14b failed). All were restored afterwards.

## 6. Known limitations and risks (not defects of the tests)

1. **Authentication is demo-grade.** The existing login (`auth.js`) is browser-only; there is no server session or token. The file API therefore trusts the identity headers (`X-User-Email`) sent by the page. Anyone who can reach the server could impersonate a user. The single place to replace is `backend/middleware/auth.js` once the team adds real backend auth (e.g. JWT). Files are still strictly separated per user *given* a trustworthy identity (TC-AUTH-05, E2E-21).
2. **Backup API field names are assumed.** The teammate's API was not in the repository. Field mapping is isolated in `backend/integrations/backupClient.js` (see docs/BACKUP_API_INTEGRATION.md). A failed registration never fails an upload; the file shows "Backup not linked" and can be re-linked with one click (TC-BKP-03, TC-BKP-06).
3. **No delete endpoint exists in the agreed Backup API**, so deleting a file leaves its backup record in place (TC-BKP-12). The response says so.
4. **Metadata is kept in a JSON file** (free, no database). It is fine for a course project and hundreds of files; for many users a real database would be better.
5. **Only Chromium was automated.** Firefox, Edge, Safari and real mobile devices: MAN-10, MAN-11.
6. Files are limited to 50 MB by default (`MAX_FILE_SIZE_MB`) because they are sent through the server. A 12 MB upload was exercised in the browser tests over a throttled connection.
7. Antivirus scanning is not included. Validation checks name, type, size and file signature, which blocks disguised and executable files but is not malware detection.

## 7. How to reproduce this report

```
npm install
npx playwright install chromium     # one time, free
npm run test:report                 # runs everything and rewrites docs/TEST_CASES.md and this file
```

Faster, without the browser: `npm test` (unit + API only, about 4 seconds).
