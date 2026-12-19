# File module REST API

Base URL: `http://localhost:3000/api`. All endpoints except `/health` and `/files/config` need the headers
`X-User-Email: <logged-in e-mail>` (and optionally `X-User-Name`). Errors always look like:
```json
{ "error": { "code": "FILE_TOO_LARGE", "message": "File is larger than the 50 MB limit.", "details": [ ... ] } }
```

| Method & path | Purpose | Success |
|---|---|---|
| `GET /health` | Storage + Backup-API mode | 200 / 503 |
| `GET /files/config` | Limits and allowed extensions (public) | 200 |
| `POST /files/upload` | Upload one file | **201** `{file, warnings[]}` |
| `GET /files` | List (query below) | 200 `{data[], pagination}` |
| `GET /files/stats` | Totals for the dashboard | 200 |
| `GET /files/:id` | One file's metadata | 200 `{file}` |
| `PATCH /files/:id` | Edit `name`, `description`, `tags` | 200 `{file}` |
| `DELETE /files/:id` | Delete from cloud + metadata | 200 `{id, deleted, backupRecordNote}` |
| `GET /files/:id/download` | Download the stored bytes | 200 (attachment) |
| `GET /files/backups` | List from Backup API `GET /api/backups` | 200 `{data[]}` |
| `GET /files/:id/backup` | Linked record, from `GET /api/backups/<id>` | 200 `{backup}` |
| `POST /files/:id/backup` | (Re)register in Backup API | 200 `{file}` |

## Upload
`multipart/form-data`: field **`file`** (exactly one) plus optional `description` (<= 500 chars) and `tags` (comma separated, <= 10).
```
curl -H "X-User-Email: alice@example.com" -F "file=@dump.sql" -F "description=Nightly" -F "tags=db,prod" http://localhost:3000/api/files/upload
```
Response:
```json
{ "file": { "id":"...", "name":"dump.sql", "extension":"sql", "mimeType":"application/sql", "size":20480, "sha256":"...",
            "description":"Nightly", "tags":["db","prod"], "status":"completed", "error":null,
            "storage":{"provider":"google-drive","location":"DR-Backup-System/user-1a2b3c4d5e6f","viewLink":"https://drive.google.com/..."},
            "backup":{"status":"linked","id":"bk-1","error":null,"linkedAt":"..."},
            "createdAt":"...","updatedAt":"...","completedAt":"..." },
  "warnings": [] }
```
**Status values:** `uploading` -> `completed` | `failed`. **Backup link:** `linked` | `failed` | `skipped`.
`warnings[]` codes: `DUPLICATE_CONTENT` (same SHA-256 already uploaded), `BACKUP_NOT_LINKED`.

### Upload errors
| HTTP | code | Meaning |
|---|---|---|
| 400 | `NO_FILE`, `UNEXPECTED_FIELD`, `BAD_UPLOAD` | Missing file / wrong field name / unreadable request |
| 401 | `UNAUTHENTICATED` | Missing or invalid identity header |
| 413 | `FILE_TOO_LARGE` | Over `MAX_FILE_SIZE_MB` |
| 415 | `TYPE_NOT_ALLOWED`, `DANGEROUS_TYPE` | Extension not in the allow-list / executable |
| 422 | `EMPTY_FILE`, `NO_EXTENSION`, `INVALID_NAME`, `DANGEROUS_NAME` (e.g. `a.php.txt`), `MIME_MISMATCH`, `CONTENT_MISMATCH` (signature/binary-in-text), `INVALID_JSON` | Validation failed; nothing stored |
| 429 | `RATE_LIMITED` | More than `UPLOAD_RATE_LIMIT_PER_MIN` uploads in a minute |
| 502 | `STORAGE_FAILED` | Cloud storage error; a record with status `failed` is kept so you can see it |

## List query parameters
`q` (searches name, description, tags) - `status` (`completed|uploading|failed`) - `ext` (e.g. `pdf`) - `tag` - `sort` (`createdAt|name|size|type`) - `order` (`asc|desc`, default `desc`) - `page` (default 1) - `limit` (default 10, max 100).

## Validation rules
* Extension allow-list: `pdf txt md log csv json xml sql png jpg jpeg gif webp zip gz tgz 7z docx xlsx pptx doc xls ppt bak`
* Blocked anywhere in the name: `exe bat cmd sh js php py html svg jar ps1 dll ...` (stops `invoice.exe.pdf`)
* Size 1 byte .. `MAX_FILE_SIZE_MB`; browser MIME must match the extension (or be `application/octet-stream`)
* Real content check: file signature ("magic bytes") for pdf/images/zip/office/gz/7z; no binary data in text types; `.json` must parse
* Names are sanitised (path parts, control characters and reserved characters removed)

## Other behaviour
* Downloads are always sent as `application/octet-stream` attachments with `nosniff`, so a user-uploaded file can never run in the browser.
* A user can only ever see, change, download or delete their **own** files (others get 404).
* Deleting in Google Drive moves to Trash (`DRIVE_DELETE_MODE=trash`, default).
* Records stuck in `uploading` after a crash are marked `failed` at the next start.
