/* ==========================================================
   One-time helper:  npm run drive:auth
   Opens Google's consent screen, receives the redirect on
   http://localhost:53682 and prints the GOOGLE_REFRESH_TOKEN
   to paste into your .env file. Free - no billing involved.
   Steps: docs/GOOGLE_DRIVE_SETUP.md
   ========================================================== */
const fs = require("fs");
const path = require("path");
const envPath = path.join(__dirname, "..", "..", ".env");
require("dotenv").config({ path: envPath });
const http = require("http");
const { google } = require("googleapis");

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first (see docs/GOOGLE_DRIVE_SETUP.md).");
  process.exit(1);
}

const PORT = 53682;
const redirectUri = `http://localhost:${PORT}/oauth2callback`;
const oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
const url = oauth2.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",                                   // forces a refresh token to be issued
  scope: ["https://www.googleapis.com/auth/drive.file"], // least privilege: only files this app creates
});

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, redirectUri);
  if (u.pathname !== "/oauth2callback") { res.writeHead(404); return res.end(); }
  const code = u.searchParams.get("code");
  if (!code) { res.writeHead(400); res.end("No code received."); return; }
  try {
    const { tokens } = await oauth2.getToken(code);
    res.end("Done! You can close this tab and return to the terminal.");
    if (!tokens.refresh_token) {
      console.error("\nGoogle did not return a refresh token. Remove the app at https://myaccount.google.com/permissions and run again.");
    } else {
      const envContents = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
      const tokenLine = `GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`;
      const updatedEnv = /^GOOGLE_REFRESH_TOKEN\s*=.*$/m.test(envContents)
        ? envContents.replace(/^GOOGLE_REFRESH_TOKEN\s*=.*$/m, tokenLine)
        : `${envContents}${envContents && !envContents.endsWith("\n") ? "\n" : ""}${tokenLine}\n`;
      fs.writeFileSync(envPath, updatedEnv, "utf8");
      console.log("\nGoogle authorization complete. The refresh token was saved to the project .env file.");
    }
  } catch (err) {
    res.end("Failed - see the terminal.");
    console.error("Token exchange failed:", err.message);
  }
  server.close();
});

server.listen(PORT, () => {
  console.log("Open this URL in your browser and approve access:\n\n" + url + "\n");
});
