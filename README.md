# Module 1 - Authentication (Frontend)

## Files
- index.html      - start page (redirects to login or dashboard)
- signup.html     - create account
- login.html      - log in
- dashboard.html  - protected page example (shows user, has Logout)
- style.css       - styling
- auth.js         - all signup/login/logout/protection logic

## How to run
Double-click index.html (or open it in Chrome/Edge). No install needed.

## How to test
1. Open signup.html, create an account.
2. You are sent to login.html - log in with the same email/password.
3. You land on dashboard.html and see your name and email.
4. Click Logout - you return to login.html.
5. Try opening dashboard.html directly while logged out - you are sent to login.

## Protect any other page
Add this to the page (after loading auth.js):
    <script src="auth.js"></script>
    <script>requireLogin();</script>

## Note
Accounts are stored in the browser (localStorage) for demo purposes only.
The backend teammate can replace the storage logic in auth.js with real API calls.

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
