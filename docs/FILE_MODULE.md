# Module documentation: File Upload & Cloud Storage

Owner: *(your name)* - Part of the Cloud-Based Disaster Recovery & Backup Management System.

## 1. What it does
| Requirement | Where |
|---|---|
| Upload files (click, drag & drop, several at once) | `files.html`, `files.js` |
| Cloud storage in **Google Drive** (free) | `backend/storage/googleDriveStorage.js` |
| File validation (type, size, name, real content) | browser: `files-utils.js`; server: `backend/utils/validation.js` |
| Upload status + progress | queue in `files.js`; status stored per file (`uploading / completed / failed`) |
| File listing with search, filter, sort, paging | `GET /api/files`, "My files" table |
| Deletion | `DELETE /api/files/:id` (removes from Drive, then the record) |
| Metadata management | name, description, tags edit dialog (`PATCH /api/files/:id`); size, type, checksum, dates stored automatically |
| Integration with authentication | `requireLogin()` from `auth.js` protects the page; the user's e-mail scopes every file |
| Integration with dashboard | `files-widget.js` card on `dashboard.html` |
| Integration with Backup API | `backend/integrations/backupClient.js` (see BACKUP_API_INTEGRATION.md) |

## 2. Architecture
```
 Browser (static pages)                         Node.js / Express server (backend/)
 ┌──────────────────────────┐   fetch/XHR       ┌──────────────────────────────────────────────┐
 │ login/signup (teammate)  │                   │ middleware/auth.js    who is the user?        │
 │ dashboard.html + widget  │ ───────────────►  │ routes/files.js       REST endpoints          │
 │ files.html / files.js    │  X-User-Email     │ services/fileService  upload workflow         │
 └──────────────────────────┘                   │   ├─ utils/validation  checks                 │
                                                │   ├─ storage/*         Google Drive | local   │
                                                │   ├─ services/metadataStore  JSON file        │
                                                │   └─ integrations/backupClient → /api/backups │
                                                └──────────────────────────────────────────────┘
```
**Upload flow:** browser validates -> XHR sends file (progress bar) -> server saves to a temp file -> validates name/size/type/signature/content -> creates record `uploading` -> sends to Google Drive -> record `completed` -> `POST /api/backups` -> record gets the backup id -> temp file deleted -> response.

**Why this design**
* *Free and simple:* Express + a JSON metadata file + the free Drive API. No database server, no paid service.
* *Drivers:* Google Drive and local disk share one small interface, so the app (and the tests) work with or without Google credentials.
* *Failure-tolerant:* a Backup API problem never loses an upload; a Drive problem leaves a visible `failed` record.
* *Safe by default:* least-privilege Drive scope, files served only as downloads, user text never inserted as HTML.

## 3. Folder map (new files only)
```
backend/                server and module code
  server.js app.js      start-up and wiring
  config/index.js       all settings (from .env)
  middleware/           auth, upload (multer), rate limit
  routes/files.js       REST API
  services/             fileService.js, metadataStore.js
  storage/              googleDriveStorage.js, localDiskStorage.js, index.js
  integrations/         backupClient.js, mockBackupApi.js
  utils/                validation.js, sanitize.js, errors.js
  scripts/get-drive-refresh-token.js
files.html files.js files.css files-utils.js files-widget.js     the pages
docs/                   this documentation, API.md, test documents
tests/                  unit/, api/, e2e/, helpers.js, generate-report.js, reports/
.env.example  package.json  .gitignore
```
Changed existing file: `dashboard.html` (+2 script lines). Not touched: `auth.js`, `login.html`, `signup.html`, `index.html`, `style.css`, `README.md` body.

## 4. Configuration (`.env`)
See `.env.example` - every line is commented. Main ones: `STORAGE_DRIVER`, `GOOGLE_*`, `MAX_FILE_SIZE_MB`, `BACKUP_API_URL`, `DRIVE_DELETE_MODE`.

## 5. User guide
1. Sign up / log in. On the dashboard click **Open file manager** (or go to `files.html`).
2. Click the drop area or drag files into it. Optionally add a description and tags first. Each file shows a progress bar and status: *Uploading -> Saving to Google Drive -> Completed* (or *Rejected / Failed* with the reason and a **Retry** button).
3. **My files**: search, filter by status/type, sort, page through. Actions per file: **Download**, **Open in Drive**, **Edit** (name/description/tags), **Delete** (asks to confirm), **Link backup** (shown only if registering with the Backup API failed).
4. **Backup records** shows what the Backup API holds.

## 6. Security notes
* Passwords/auth are the teammates' module; see limitation 1 in TEST_REPORT.md (identity header is demo-grade).
* Web server only serves top-level `.html/.css/.js`; `.env`, `backend/`, `tests/`, `docs/`, `.git` return 404 (TC-SEC-01).
* Multer 2.x, no `eval`, no `innerHTML` with user data (E2E-19 proves a malicious file name is inert).
* Secrets only in `.env` (git-ignored). Use `.env.example` as the template.
