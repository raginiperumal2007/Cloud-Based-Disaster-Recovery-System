## File Upload & Cloud Storage module

Upload files to Google Drive (free), list/search/edit/download/delete them, and register each upload with the Backup API.

```bash
npm install
cp .env.example .env        # optional: add Google Drive keys (docs/GOOGLE_DRIVE_SETUP.md)
npm start                   # open http://localhost:3000
npm test                    # automated tests
```
Without Google keys the app stores files on local disk so everything still works.
Docs: [`docs/FILE_MODULE.md`](docs/FILE_MODULE.md) - [`docs/API.md`](docs/API.md) - [`docs/GOOGLE_DRIVE_SETUP.md`](docs/GOOGLE_DRIVE_SETUP.md) - [`docs/BACKUP_API_INTEGRATION.md`](docs/BACKUP_API_INTEGRATION.md) - [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md) - [`docs/TEST_CASES.md`](docs/TEST_CASES.md) - [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md)
