/* ==========================================================
   server.js - starts the web server.
       npm start        ->  http://localhost:3000
   ========================================================== */
const { loadConfig } = require("./config");
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const config = loadConfig();
const { createStorage } = require("./storage");
const { createApp, createBackupClient } = require("./app");

async function main() {
  const storage = createStorage(config);
  await storage.ensureReady();

  let server;
  const backupClient = createBackupClient(config, () => `http://127.0.0.1:${server.address().port}`);
  const app = createApp({ config, storage, backupClient });

  const recovered = await app.locals.service.recoverInterrupted();

  server = app.listen(config.port, () => {
    console.log("=".repeat(60));
    console.log(` DR Backup System  ->  http://localhost:${config.port}`);
    console.log(` Cloud storage     :  ${storage.name}${storage.name === "local-disk" ? "  (Google Drive not configured - see docs/GOOGLE_DRIVE_SETUP.md)" : ""}`);
    console.log(` Backup API        :  ${app.locals.backupMode}${app.locals.backupMode === "development-mock" ? "  (teammate's backend/routes/backups.js not found)" : ""}`);
    console.log(` Max upload size   :  ${config.maxFileSizeMB} MB`);
    if (recovered) console.log(` Recovered         :  ${recovered} interrupted upload(s) marked failed`);
    console.log("=".repeat(60));
  });

  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error("Failed to start:", err.message);
  process.exit(1);
});
