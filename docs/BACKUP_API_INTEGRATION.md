# Integration with the Backup & Restore module

## What the file module expects (agreed contract)
| Call | When it is used |
|---|---|
| `POST /api/backups` | Right after a file is stored in the cloud: registers a backup record |
| `GET /api/backups` | The **Backup records** panel on the file page (`GET /api/files/backups`) |
| `GET /api/backups/<id>` | Reads the record linked to one file (`GET /api/files/:id/backup`) |

Every call carries the headers `X-User-Email` and `X-User-Name` (the logged-in user).

**Payload sent by `POST /api/backups`** (built in `backend/integrations/backupClient.js -> buildBackupPayload`):
```json
{
  "name": "db-dump.sql", "description": "Nightly dump", "source": "file-upload-module", "status": "completed",
  "size": 20480, "sizeBytes": 20480, "mimeType": "application/sql", "checksum": "<sha-256>",
  "fileId": "<id in the file module>", "fileName": "db-dump.sql",
  "storageProvider": "google-drive", "storageRef": "<Google Drive file id>", "storageLink": "https://drive.google.com/...",
  "createdBy": "alice@example.com", "createdAt": "2026-12-19T10:00:00.000Z"
}
```
`storageRef` is what the **restore** feature needs to fetch the file back from Drive. (Restore can also simply call `GET /api/files/<fileId>/download`.)

**Response accepted:** any JSON that contains the new backup id as `id`, `_id`, `backupId`, or nested in `data` / `backup` / `result`. A list can be a plain array or `{data|backups|items|results: [...]}`.

## Important: this was written against a contract, not against their code
The repository I received had **no backend and no backup code** (only the login pages and a placeholder dashboard). So the exact field names of your teammate's API were not known. All field mapping is in **one file** - `backend/integrations/backupClient.js` (`buildBackupPayload`, `extractId`, `extractList`). If their API wants different names, change them there; nothing else needs to change. Test with manual case **MAN-09**.

If their API rejects the payload, uploads **still succeed**; the file shows **"Backup not linked"** and a **Link backup** button that retries (`POST /api/files/:id/backup`).

## Three ways it is wired - automatic
`backend/app.js` decides at start-up (the banner prints which one):

| Situation | Mode shown in banner |
|---|---|
| `BACKUP_API_URL` is set in `.env` (their API is a separate server, e.g. `http://localhost:5000`) | `external` |
| The file `backend/routes/backups.js` exists | `teammate-route` - it is mounted at `/api/backups` |
| Neither | `development-mock` - a small stand-in in `backend/integrations/mockBackupApi.js` so the module works and can be tested alone |

### If your teammate writes an Express backend
Ask them to put their router in **`backend/routes/backups.js`** and export it:
```js
const express = require("express");
const router = express.Router();
router.post("/", ...);      // POST /api/backups
router.get("/", ...);       // GET  /api/backups
router.get("/:id", ...);    // GET  /api/backups/:id
module.exports = router;
```
Nothing else is needed - the mock switches itself off. They can read the user from `req.get("x-user-email")`. If they need JSON body parsing, add `router.use(express.json())` inside their router (the mock does the same).

### If their API is a different server
Set `BACKUP_API_URL=http://localhost:5000` in `.env`.

## Dashboard
`dashboard.html` received **one additive change**: two `<script>` tags before `</body>` (`files-utils.js`, `files-widget.js`). The widget adds a "Files & Cloud Storage" card (with live file count) into the dashboard's first `.card`, above the Logout button. If your teammate replaces `dashboard.html` with their real dashboard, they only have to keep those two lines. They can also choose where the card appears by adding `<div id="fileModuleMount"></div>` anywhere in their page.
