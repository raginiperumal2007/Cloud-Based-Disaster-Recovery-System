# Google Drive setup (free, about 10 minutes)

The module stores uploaded files in **your own Google Drive** (15 GB free). It uses Google's free Drive API with OAuth. **No billing, no credit card, no paid plan is needed** - when Google Cloud asks you to enable billing, you do not have to; the Drive API does not need it.

Until you do this, the app still works: it saves files on the server's disk (storage badge says "Local disk"). Do this setup once, by **one** team member whose Drive will hold the files.

## 1. Create a Google Cloud project (free)
1. Go to https://console.cloud.google.com/ and sign in with the Google account whose Drive you want to use.
2. Top bar -> project list -> **New project** -> name it `dr-backup-system` -> **Create**. (Skip any "activate / free trial / billing" banners.)

## 2. Enable the Drive API
1. Menu -> **APIs & Services** -> **Library**.
2. Search **Google Drive API** -> **Enable**.

## 3. Configure the consent screen
1. **APIs & Services** -> **OAuth consent screen** (or "Google Auth Platform").
2. User type **External** -> **Create**. App name `DR Backup System`, your e-mail as support and developer contact. Save.
3. **Scopes**: you can leave empty (the helper script asks for the scope itself).
4. **Test users** -> **Add users** -> add your own Gmail address (and any teammate who will run the helper). Save.
   * The app stays in "Testing" mode - that is fine for a course project. (Note: in Testing mode Google expires the refresh token after **7 days**. If uploads suddenly fail with "refresh token is invalid or expired", just run step 5 again. To avoid this, click **Publish app** on the consent screen - for a personal app with only the non-sensitive `drive.file` scope this needs no review.)

## 4. Create the OAuth client
1. **APIs & Services** -> **Credentials** -> **Create credentials** -> **OAuth client ID**.
2. Application type: **Web application**. Name: `dr-backup-local`.
3. **Authorised redirect URIs** -> add exactly: `http://localhost:53682/oauth2callback`
4. **Create**. Copy the **Client ID** and **Client secret**.

## 5. Put the values in `.env` and get the refresh token
```
cp .env.example .env          # Windows: copy .env.example .env
```
Edit `.env`:
```
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
Run the helper:
```
npm run drive:auth
```
Open the printed link, choose your account, click **Continue** on the "Google hasn't verified this app" page (Advanced -> Go to ... (unsafe) - it is your own app), and allow access. The helper saves the refresh token directly into the project-root `.env` file and does not print the token.

## 6. Start and check
```
npm start
```
The start-up banner must say `Cloud storage : google-drive`, and the file page shows a green **Google Drive** badge. Upload a file and look in Drive: **My Drive / DR-Backup-System / user-xxxxxxxxxxxx /**.

## Good to know
* **Least privilege:** the scope is `drive.file` - the app can only see files and folders **it created itself**, never the rest of your Drive.
* **Deleting** moves files to the Drive **Trash** (recoverable 30 days). Set `DRIVE_DELETE_MODE=delete` for permanent deletion.
* **Never commit `.env`** (it is in `.gitignore`). The client secret and refresh token give access to your Drive. If one leaks: https://myaccount.google.com/permissions -> remove the app, and create a new client secret.
* **Sharing the Drive between teammates:** every teammate who runs the server needs the same three values in their own local `.env` (share them privately, not on GitHub). Files then go to the same Drive.
* To force a mode: `STORAGE_DRIVER=drive` (fail at start-up if credentials are missing) or `STORAGE_DRIVER=local`.

## Troubleshooting
| Message | Cause / fix |
|---|---|
| `refresh token is invalid or expired` | Testing-mode 7-day expiry or access revoked. Run `npm run drive:auth` again, or publish the app (step 3). |
| `Google did not return a refresh token` | Remove the app at https://myaccount.google.com/permissions, run the helper again. |
| `redirect_uri_mismatch` | The redirect URI in step 4 must be exactly `http://localhost:53682/oauth2callback`. |
| `access_denied` / "app not verified" blocks you | Add your Gmail under **Test users** (step 3.4). |
| `access denied or Drive quota/rate limit reached` | Drive full (15 GB) or too many requests - wait, or free space. |
