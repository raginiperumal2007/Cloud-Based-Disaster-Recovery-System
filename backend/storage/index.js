/* Chooses the storage driver from the configuration. */
const { GoogleDriveStorage } = require("./googleDriveStorage");
const { LocalDiskStorage } = require("./localDiskStorage");

function createStorage(config) {
  const mode = config.storageDriver;
  if (mode === "drive") {
    if (!config.driveConfigured) {
      throw new Error(
        "STORAGE_DRIVER=drive but GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN are not all set. " +
        "See docs/GOOGLE_DRIVE_SETUP.md, or use STORAGE_DRIVER=local."
      );
    }
    return new GoogleDriveStorage(config.drive);
  }
  if (mode === "local") return new LocalDiskStorage(config.localStorageDir);
  // auto
  return config.driveConfigured ? new GoogleDriveStorage(config.drive) : new LocalDiskStorage(config.localStorageDir);
}

module.exports = { createStorage };
