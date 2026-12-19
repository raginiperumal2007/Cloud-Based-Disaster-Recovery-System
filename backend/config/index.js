/* ==========================================================
   config/index.js - central configuration (Module: File Upload
   & Cloud Storage). Every value can be set in the .env file.
   ========================================================== */
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");

function toInt(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function loadConfig(env = process.env, overrides = {}) {
  const dataDir = path.resolve(ROOT, env.DATA_DIR || "backend/data");
  const cfg = {
    rootDir: ROOT,
    port: toInt(env.PORT, 3000),
    nodeEnv: env.NODE_ENV || "development",

    // ---- Upload rules ----
    maxFileSizeMB: toInt(env.MAX_FILE_SIZE_MB, 50),
    uploadRateLimitPerMin: toInt(env.UPLOAD_RATE_LIMIT_PER_MIN, 30),
    tmpDir: path.resolve(ROOT, env.TMP_DIR || "backend/tmp"),

    // ---- Metadata store (free: a JSON file, no database needed) ----
    dataDir: dataDir,
    metadataFile: path.join(dataDir, "files.json"),

    // ---- Storage: "drive" | "local" | "auto" ----
    storageDriver: (env.STORAGE_DRIVER || "auto").toLowerCase(),
    localStorageDir: path.resolve(ROOT, env.LOCAL_STORAGE_DIR || "backend/local-storage"),
    drive: {
      clientId: env.GOOGLE_CLIENT_ID || "",
      clientSecret: env.GOOGLE_CLIENT_SECRET || "",
      refreshToken: env.GOOGLE_REFRESH_TOKEN || "",
      rootFolderName: env.DRIVE_ROOT_FOLDER_NAME || "DR-Backup-System",
      // "trash" = recoverable for 30 days (safer), "delete" = permanent
      deleteMode: (env.DRIVE_DELETE_MODE || "trash").toLowerCase(),
    },

    // ---- Teammate's Backup API ----
    // Empty = use this server's own /api/backups (teammate's route, or the
    // development mock when the real one has not been merged yet).
    backupApiUrl: (env.BACKUP_API_URL || "").replace(/\/+$/, ""),
    backupApiTimeoutMs: toInt(env.BACKUP_API_TIMEOUT_MS, 8000),
    registerBackupOnUpload: (env.REGISTER_BACKUP_ON_UPLOAD || "true").toLowerCase() !== "false",

    // ---- CORS (only needed if the pages are NOT served by this server) ----
    corsOrigins: (env.CORS_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000")
      .split(",").map((s) => s.trim()).filter(Boolean),
  };

  cfg.maxFileSizeBytes = cfg.maxFileSizeMB * 1024 * 1024;
  cfg.driveConfigured = !!(cfg.drive.clientId && cfg.drive.clientSecret && cfg.drive.refreshToken);
  return Object.assign(cfg, overrides);
}

module.exports = { loadConfig };
