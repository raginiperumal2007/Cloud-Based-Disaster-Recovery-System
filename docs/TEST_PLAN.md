# Test Plan - File Upload & Cloud Storage

## 1. Objectives
Show that the module uploads files to cloud storage reliably, rejects bad input safely, keeps each user's files private, manages metadata, deletes cleanly, and cooperates with the authentication, dashboard and Backup API modules - and that failures of external services are handled without data loss.

## 2. Scope
**In scope:** upload (single, multiple, drag & drop), validation, upload status/progress, listing/search/filter/sort/paging, metadata edit, download, delete, statistics, dashboard widget, Backup API integration (3 endpoints), Google Drive driver, configuration, security headers/static-file exposure, basic accessibility and responsive layout.
**Out of scope:** the internals of the authentication, dashboard and backup/restore modules (only their interfaces are tested); load/performance testing beyond a 12 MB throttled upload; malware scanning; penetration testing.

## 3. Test levels and tools (all free)
| Level | Tool | Folder | What |
|---|---|---|---|
| Unit | Jest | `tests/unit` | validation, sanitising, metadata store, drivers (Drive API mocked), backup client, browser helpers |
| API / integration | Jest + Supertest + a fake Backup API server | `tests/api` | real HTTP against the real Express app |
| End-to-end | Playwright (headless Chromium) | `tests/e2e` | real pages + real server: signup -> login -> dashboard -> file manager |
| Manual | people | `docs/TEST_CASES.md` (MAN-xx) | live Google Drive, real Backup API, other browsers, phone |

## 4. Test environments
* **Automated:** local disk storage, fake/mock Backup API, temp folders (nothing is written to your project or Drive).
* **Manual:** your own Google account (free) following GOOGLE_DRIVE_SETUP.md, and the teammate's merged Backup API.

## 5. Test design techniques used
Equivalence classes and boundary values (size 0 / limit / limit+1), negative testing (bad types, fake signatures, double extensions, malformed JSON), state-based tests (uploading -> completed/failed), error-guessing (path traversal, regex characters in search, XSS in file names), concurrency tests (parallel uploads, 50 concurrent metadata writes), fault injection (Drive down, Backup API down/500/no id, disk write failure, server unreachable), and mutation checks (deliberately breaking protections to prove tests detect it).

## 6. Entry / exit criteria
* **Entry:** `npm install` succeeds; the server starts.
* **Exit:** all automated tests pass; no open high-severity defect; manual cases MAN-01..MAN-12 executed and recorded before final submission; coverage of backend code >= 85 % lines.

## 7. Risks
| Risk | Mitigation |
|---|---|
| Teammate's Backup API differs from the contract | Mapping isolated in one file; manual case MAN-09 |
| Google refresh token expires (Testing mode, 7 days) | Documented; clear error message; publish app |
| Identity is header-based (no backend auth) | Documented limitation; single replacement point `middleware/auth.js` |
| Only Chromium automated | MAN-10, MAN-11 |

## 8. Deliverables
This plan, `TEST_CASES.md` (generated), `TEST_REPORT.md` (generated from a real run), `tests/reports/` (raw JSON + screenshots).

## 9. How to run
```
npm test               # unit + API (about 4 s)
npm run test:e2e       # browser tests (needs: npx playwright install chromium, once)
npm run test:report    # everything, then rewrites TEST_CASES.md and TEST_REPORT.md
```
