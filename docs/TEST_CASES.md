# Test Cases

> **Generated** by `npm run test:report` from the test code - do not edit by hand.
> Every automated case below is a real test in `tests/`. The ID in square brackets is also in the test name, so a case can be found with
> `npx jest -t "TC-UP-06"`.

Total automated cases: **170** (140 unit/API + 30 browser end-to-end), plus the manual cases at the end.

## Unit and API / integration tests (Jest)

### Google Drive driver & configuration

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-DRV-01 | upload creates root + per-user folders, uploads the bytes and returns id/link | Unit | PASS |
| TC-DRV-02 | folder ids are cached - a second upload does not look up or create folders again | Unit | PASS |
| TC-DRV-03 | existing folders are reused (a fresh process does not duplicate them) | Unit | PASS |
| TC-DRV-04 | different users get different folders | Unit | PASS |
| TC-DRV-05 | transient errors (503) are retried and then succeed | Unit | PASS |
| TC-DRV-06 | after 3 failed attempts the error is reported with a friendly message | Unit | PASS |
| TC-DRV-07 | permanent errors (403) are not retried and explain the cause | Unit | PASS |
| TC-DRV-08 | an expired/revoked refresh token gives an actionable message | Unit | PASS |
| TC-DRV-09 | remove() moves the file to Trash by default (recoverable) | Unit | PASS |
| TC-DRV-10 | remove() deletes permanently when DRIVE_DELETE_MODE=delete | Unit | PASS |
| TC-DRV-11 | removing a file that is already gone (404) is not an error | Unit | PASS |
| TC-DRV-12 | other delete errors (500 x3) are surfaced so the record is kept | Unit | PASS |
| TC-DRV-13 | getStream requests alt=media as a stream and returns the bytes | Unit | PASS |
| TC-DRV-14 | health() reports account and quota; failures are reported, not thrown | Unit | PASS |
| TC-DRV-15 | folder names with quotes are escaped in the Drive query | Unit | PASS |
| TC-DRV-16 | uses only files the app creates: queries are limited to non-trashed folders in a parent | Unit | PASS |
| TC-DRV-17 | STORAGE_DRIVER=auto uses local disk without credentials and Drive with all three values | Unit | PASS |
| TC-DRV-18 | STORAGE_DRIVER=drive without credentials fails fast with instructions | Unit | PASS |
| TC-DRV-19 | partial credentials do not enable Drive in auto mode | Unit | PASS |
| TC-DRV-20 | invalid numeric settings fall back to safe defaults | Unit | PASS |

### Authentication & user isolation

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-AUTH-01 | request without identity is rejected with 401 | API / integration | PASS |
| TC-AUTH-02 | malformed e-mail identity is rejected with 401 | API / integration | PASS |
| TC-AUTH-03 | upload without identity is rejected and nothing is stored | API / integration | PASS |
| TC-AUTH-04 | /api/files/config is public and lists limits | API / integration | PASS |
| TC-AUTH-05 | a user cannot read, edit, download or delete another user's file | API / integration | PASS |

### Health

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-HEALTH-01 | /api/health reports storage status | API / integration | PASS |

### Upload

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UP-01 | valid text file uploads, is stored and gets status completed | API / integration | PASS |
| TC-UP-02 | PDF, PNG, JPG, ZIP, GZ and JSON with correct signatures are accepted | API / integration | PASS |
| TC-UP-03 | description and tags are saved, trimmed, lower-cased and de-duplicated | API / integration | PASS |
| TC-UP-04 | request without a file returns 400 NO_FILE | API / integration | PASS |
| TC-UP-05 | file sent in a wrong field name returns 400 | API / integration | PASS |
| TC-UP-06 | file over the size limit returns 413 and leaves no temp file | API / integration | PASS |
| TC-UP-07 | file exactly at the size limit is accepted | API / integration | PASS |
| TC-UP-08 | identical content uploaded twice returns a duplicate warning (still stored) | API / integration | PASS |
| TC-UP-09 | unicode file names are preserved | API / integration | PASS |
| TC-UP-10 | path-traversal file names are reduced to a safe base name | API / integration | PASS |
| TC-UP-11 | temp files are removed after successful and rejected uploads | API / integration | PASS |
| TC-UP-12 | storage failure returns 502, record is kept with status failed and error | API / integration | PASS |
| TC-UP-13 | upload rate limit returns 429 | API / integration | PASS |
| TC-UP-14 | several uploads at the same time are all stored without corrupting metadata | API / integration | PASS |

### File validation

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-VAL-01 | executable (.exe) is rejected with 415 | API / integration | PASS |
| TC-VAL-02 | double extension (.php.txt) is rejected | API / integration | PASS |
| TC-VAL-03 | empty file is rejected | API / integration | PASS |
| TC-VAL-04 | a .pdf whose content is not a PDF is rejected (signature check) | API / integration | PASS |
| TC-VAL-05 | a .png sent with a text/plain content type is rejected (MIME mismatch) | API / integration | PASS |
| TC-VAL-06 | invalid JSON in a .json file is rejected | API / integration | PASS |
| TC-VAL-07 | binary data in a .txt file is rejected | API / integration | PASS |
| TC-VAL-08 | file without an extension is rejected | API / integration | PASS |
| TC-VAL-09 | application/octet-stream is accepted when the content matches the extension | API / integration | PASS |
| TC-VAL-10 | a .docx must be a ZIP container; plain text renamed to .docx is rejected | API / integration | PASS |
| TC-VAL-11 | rejected files are not stored, listed, or registered | API / integration | PASS |

### Listing / search / filter / sort / stats

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-LIST-01 | user with no files gets an empty list | API / integration | PASS |
| TC-LIST-02 | pagination splits results and clamps out-of-range pages | API / integration | PASS |
| TC-LIST-03 | search matches name, description and tags (case-insensitive) | API / integration | PASS |
| TC-LIST-04 | search treats regular-expression characters literally | API / integration | PASS |
| TC-LIST-05 | filter by extension, tag and status | API / integration | PASS |
| TC-LIST-06 | sort by name and by size in both directions | API / integration | PASS |
| TC-LIST-07 | default order is newest first and limit is capped at 100 | API / integration | PASS |
| TC-LIST-08 | statistics reflect the user's files only | API / integration | PASS |

### Metadata management

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-META-01 | GET one file returns its metadata | API / integration | PASS |
| TC-META-02 | PATCH updates name, description and tags and changes updatedAt | API / integration | PASS |
| TC-META-03 | PATCH rejects empty name, long description and more than 10 tags | API / integration | PASS |
| TC-META-04 | PATCH with nothing to update returns 400 | API / integration | PASS |
| TC-META-05 | PATCH cannot change protected fields (size, status, sha256) | API / integration | PASS |
| TC-META-06 | special characters in the name are neutralised | API / integration | PASS |
| TC-META-07 | invalid id returns 400 and unknown id returns 404 | API / integration | PASS |
| TC-META-08 | metadata survives a server restart (reload from disk) | API / integration | PASS |
| TC-META-09 | malformed JSON body returns 400 | API / integration | PASS |

### Download

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-DL-01 | downloaded bytes are identical to the uploaded bytes, with safe headers | API / integration | PASS |
| TC-DL-02 | downloading a failed upload returns 409 | API / integration | PASS |
| TC-DL-03 | a file missing from storage returns 404 instead of crashing | API / integration | PASS |

### Delete

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-DEL-01 | delete removes the file from storage and from the list | API / integration | PASS |
| TC-DEL-02 | deleting the same file twice returns 404 the second time | API / integration | PASS |
| TC-DEL-03 | if cloud deletion fails the record is kept and 502 is returned | API / integration | PASS |
| TC-DEL-04 | a failed-upload record (nothing in cloud) can be deleted | API / integration | PASS |
| TC-DEL-05 | a record stuck in 'uploading' cannot be deleted (409) and is marked failed on restart | API / integration | PASS |

### Security

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-SEC-01 | .env, package.json, backend source, tests and docs are not served over HTTP | API / integration | PASS |
| TC-SEC-02 | existing pages and scripts are still served (login, dashboard, auth.js, files.html) | API / integration | PASS |
| TC-SEC-03 | unknown API route returns JSON 404 | API / integration | PASS |
| TC-SEC-04 | security headers are set and X-Powered-By is hidden | API / integration | PASS |
| TC-SEC-05 | CORS allows only configured origins | API / integration | PASS |
| TC-SEC-06 | HTML/script in file name and description is stored as plain text (no execution server-side) | API / integration | PASS |

### Backup API integration

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-BKP-01 | a completed upload calls POST /api/backups with file details and identity | API / integration | PASS |
| TC-BKP-02 | the backup id returned by the API (even when nested) is saved on the file | API / integration | PASS |
| TC-BKP-03 | if the Backup API is unreachable the upload still succeeds with a warning | API / integration | PASS |
| TC-BKP-04 | if the Backup API returns HTTP 500 the upload still succeeds, backup marked failed | API / integration | PASS |
| TC-BKP-05 | a Backup API response without an id is treated as a failed link | API / integration | PASS |
| TC-BKP-06 | POST /api/files/:id/backup retries the link after the API recovers | API / integration | PASS |
| TC-BKP-07 | retrying an already-linked file does not create a second backup record | API / integration | PASS |
| TC-BKP-08 | GET /api/files/backups returns the list from GET /api/backups | API / integration | PASS |
| TC-BKP-09 | GET /api/files/:id/backup returns the linked record from GET /api/backups/<id> | API / integration | PASS |
| TC-BKP-10 | listing backup records while the API is down returns a clean error | API / integration | PASS |
| TC-BKP-11 | a file with no backup link returns 404 from /api/files/:id/backup | API / integration | PASS |
| TC-BKP-12 | deleting a file leaves the backup record alone and says so | API / integration | PASS |
| TC-BKP-13 | REGISTER_BACKUP_ON_UPLOAD=false skips registration | API / integration | PASS |
| TC-BKP-14 | mock is mounted when no teammate route exists and uploads link to it end-to-end | API / integration | PASS |
| TC-BKP-15 | mock contract: POST 201 / GET list / GET by id / 404 / 400, scoped per user | API / integration | PASS |

### Local storage driver (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-LOC-01 | upload -> getStream -> remove round trip | Unit | PASS |
| TC-UNIT-LOC-02 | remove is idempotent | Unit | PASS |
| TC-UNIT-LOC-03 | path traversal in a storage id is refused | Unit | PASS |
| TC-UNIT-LOC-04 | health reports ok for a writable folder | Unit | PASS |

### Metadata store (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-MS-01 | insert/get/update/remove persist to disk and reload | Unit | PASS |
| TC-UNIT-MS-02 | 50 concurrent writes all persist and the file stays valid JSON | Unit | PASS |
| TC-UNIT-MS-03 | a corrupted metadata file is set aside and the store starts clean (no crash) | Unit | PASS |
| TC-UNIT-MS-05 | one failed disk write does not block later writes | Unit | PASS |
| TC-UNIT-MS-04 | update/get of an unknown id returns null | Unit | PASS |

### Validation (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-VAL-01 | accepts normal names and returns the extension | Unit | PASS |
| TC-UNIT-VAL-02 | rejects every dangerous executable/script extension | Unit | PASS |
| TC-UNIT-VAL-03 | rejects dangerous middle extensions anywhere in the name | Unit | PASS |
| TC-UNIT-VAL-04 | size boundaries: 0 rejected, limit accepted, limit+1 rejected | Unit | PASS |
| TC-UNIT-VAL-05 | names that are empty, only dots/spaces or hidden files are handled | Unit | PASS |
| TC-UNIT-VAL-06 | MIME: octet-stream and missing MIME pass, wrong MIME fails, parameters are ignored | Unit | PASS |
| TC-UNIT-VAL-07 | Windows quirk: .csv sent as application/vnd.ms-excel is accepted | Unit | PASS |
| TC-UNIT-VAL-08 | allow-list contains no executable types and helper functions behave | Unit | PASS |
| TC-UNIT-VAL-09 | correct signatures pass for pdf, png, jpg, gif, zip, gz, 7z, webp, office-ole | Unit | PASS |
| TC-UNIT-VAL-10 | wrong signatures fail with CONTENT_MISMATCH | Unit | PASS |
| TC-UNIT-VAL-11 | JSON: valid passes, BOM is tolerated, invalid fails | Unit | PASS |
| TC-UNIT-VAL-12 | .bak accepts arbitrary binary data (database dumps) | Unit | PASS |
| TC-UNIT-VAL-13 | a tiny file shorter than its signature is rejected, not crashed on | Unit | PASS |

### Sanitising helpers (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-SAN-01 | sanitizeFileName strips paths, control chars, reserved characters and leading dots | Unit | PASS |
| TC-UNIT-SAN-02 | very long names are shortened but keep their extension | Unit | PASS |
| TC-UNIT-SAN-03 | parseTags handles strings, arrays, JSON, limits and junk | Unit | PASS |
| TC-UNIT-SAN-04 | cleanText trims, limits and removes control characters but keeps newlines/tabs | Unit | PASS |
| TC-UNIT-SAN-05 | ownerKey is stable, case-insensitive and does not leak the address | Unit | PASS |
| TC-UNIT-SAN-06 | escapeRegex neutralises every special character | Unit | PASS |

### Browser helpers (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-FE-01 | formatBytes | Unit | PASS |
| TC-UNIT-FE-02 | formatDate handles good and bad input | Unit | PASS |
| TC-UNIT-FE-03 | validateClient accepts a good file | Unit | PASS |
| TC-UNIT-FE-04 | validateClient rejects type, extension-less, double extension, empty and oversize | Unit | PASS |
| TC-UNIT-FE-05 | validateClient reports several problems at once | Unit | PASS |
| TC-UNIT-FE-06 | labels | Unit | PASS |
| TC-UNIT-FE-07 | client rules match the server allow-list and dangerous list | Unit | PASS |

### Backup client (unit)

| ID | What is checked | Level | Last result |
|---|---|---|---|
| TC-UNIT-BC-01 | extractId understands id, _id, backupId and nested data/backup/result | Unit | PASS |
| TC-UNIT-BC-02 | extractList understands array, data, backups, items | Unit | PASS |
| TC-UNIT-BC-03 | payload contains the fields the Backup API needs | Unit | PASS |
| TC-UNIT-BC-04 | create() POSTs JSON to /api/backups and sends identity headers | Unit | PASS |
| TC-UNIT-BC-05 | baseUrl may be a function (resolved lazily after the server starts) | Unit | PASS |
| TC-UNIT-BC-06 | get() encodes the id and a 404 becomes BackupApiError(404) | Unit | PASS |
| TC-UNIT-BC-07 | network failure, timeout and non-JSON error body are all reported as BackupApiError | Unit | PASS |
| TC-UNIT-BC-08 | a 200 response with an empty body on create is treated as missing id | Unit | PASS |

## Browser end-to-end tests (Playwright + Chromium)

Each one drives the real pages (signup, login, dashboard, files.html) against the real server.

| ID | Scenario | Last result |
|---|---|---|
| E2E-01 | Existing signup -> login -> dashboard flow still works and shows name/email/Logout | PASS |
| E2E-02 | Dashboard shows the new Files & Cloud Storage card with a working link | PASS |
| E2E-03 | files.html loads for a logged-in user with name, storage badge and upload rules | PASS |
| E2E-04 | Upload a valid file: progress item completes, file is listed, stats update | PASS |
| E2E-05 | Upload with description and tags: both are shown in the list | PASS |
| E2E-06 | Client-side validation rejects a .exe instantly with a clear message; nothing is uploaded | PASS |
| E2E-07 | Empty file is rejected client-side | PASS |
| E2E-08 | Server-side validation: a fake PDF passes the browser check but is refused by the server with its reason | PASS |
| E2E-09 | Several files at once are uploaded one after another and all complete | PASS |
| E2E-10 | Drag & drop onto the drop zone uploads the file | PASS |
| E2E-11 | Upload progress bar advances (0-100%) while a 12 MB file is sent over a throttled connection | PASS |
| E2E-12 | Search narrows the list; clearing the search restores it | PASS |
| E2E-13 | Type filter and sort (largest first) work | PASS |
| E2E-14 | Pagination: 10 per page; with 11+ files the Next/Previous buttons navigate | PASS |
| E2E-14b | Out-of-order responses: a slow old search result must not overwrite the newest list | PASS |
| E2E-14c | 'Clear finished' removes completed/rejected items from the upload queue | PASS |
| E2E-15 | Edit metadata dialog: rename, change description and tags; validation blocks an empty name | PASS |
| E2E-16 | Download returns a file with exactly the same bytes that were uploaded | PASS |
| E2E-17 | Delete: Cancel keeps the file, Confirm removes it and updates list and stats | PASS |
| E2E-18 | Backup records panel shows the records created by the uploads (GET /api/backups) | PASS |
| E2E-19 | XSS: HTML in a file name and description is shown as text and never executed | PASS |
| E2E-20 | No JavaScript errors were raised in the browser during the whole session | PASS |
| E2E-21 | A second user sees none of the first user's files (isolation in the UI) | PASS |
| E2E-22 | Logout from the file page returns to login, and files.html is then protected | PASS |
| E2E-23 | Opening files.html without logging in redirects to login (page protection) | PASS |
| E2E-24 | Existing login page still rejects a wrong password with its own message | PASS |
| E2E-25 | Backup API down: the upload still succeeds, shows 'Backup not linked' + a Link backup button | PASS |
| E2E-26 | Server unreachable: the page shows a clear 'cannot reach the server' message instead of failing silently | PASS |
| E2E-27 | Mobile layout (375px wide): no horizontal page scrolling and controls are visible | PASS |
| E2E-28 | Keyboard access: the drop zone is focusable and Enter / Space activate the file picker | PASS |

## Manual test cases (NOT automated - run these yourself)

These need real accounts, real Google Drive or other people's code, which an automated test cannot use. Fill in the result column when you run them.

| ID | Steps | Expected result | Result / date / tester |
|---|---|---|---|
| MAN-01 | Complete docs/GOOGLE_DRIVE_SETUP.md. Start the server. Open the file page. | Storage badge shows **Google Drive** (green). | |
| MAN-02 | Upload a small PDF. Open Google Drive in a browser. | Folder `DR-Backup-System/user-xxxxxxxxxxxx` exists and contains the PDF with the same size. | |
| MAN-03 | Click **Open in Drive** on that file. | The file opens in Google Drive. | |
| MAN-04 | Download the same file from the file page. Compare it with the original (e.g. `sha256sum`). | Identical checksum. | |
| MAN-05 | Delete the file from the file page. Look at the Drive **Trash**. | File is in Drive's Trash and gone from the list. (With `DRIVE_DELETE_MODE=delete` it is gone completely.) | |
| MAN-06 | Upload a file close to the size limit (e.g. 45 MB) on your normal connection. | Progress bar moves to 100 %, then "Saving to Google Drive..." and finally Completed. | |
| MAN-07 | Revoke the app at https://myaccount.google.com/permissions then upload. | Upload fails with a clear message that mentions `npm run drive:auth`; the record shows **Failed**. | |
| MAN-08 | Disconnect the internet during an upload. | Item shows Failed with a network message and a **Retry** button; Retry works once online. | |
| MAN-09 | After your teammate's real `backend/routes/backups.js` is merged: upload a file, then open their Backup page. | The uploaded file appears as a backup record; its fields (name, size, status) look right. If a field is wrong, adjust `buildBackupPayload` in `backend/integrations/backupClient.js`. | |
| MAN-10 | Open the site in Firefox, Edge and Safari; repeat upload, download, edit, delete. | Same behaviour as Chromium. (Only Chromium was automated.) | |
| MAN-11 | Open the site on a real phone; upload a photo. | Layout is usable, upload works. | |
| MAN-12 | Stop the server (Ctrl+C) while a large upload is running, then start it again. | The interrupted record is shown as **Failed - interrupted**, and can be deleted. | |
