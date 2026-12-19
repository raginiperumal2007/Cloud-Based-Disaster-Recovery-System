/* multer configuration: saves the incoming file to a temp folder with a random name. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const { HttpError } = require("../utils/errors");

function createUploadMiddleware(config) {
  fs.mkdirSync(config.tmpDir, { recursive: true });
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, config.tmpDir),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString("hex") + ".part"),
  });
  const uploader = multer({
    storage,
    limits: { fileSize: config.maxFileSizeBytes, files: 1, fields: 10, fieldSize: 20 * 1024, parts: 12 },
  }).single("file");

  return function (req, res, next) {
    uploader(req, res, (err) => {
      if (!err) {
        // browsers send UTF-8 names; some parsers decode them as latin1 -> repair
        if (req.file && /[\u00c2-\u00f4][\u0080-\u00bf]/.test(req.file.originalname)) {
          req.file.originalname = Buffer.from(req.file.originalname, "latin1").toString("utf8");
        }
        return next();
      }
      if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(new HttpError(413, "FILE_TOO_LARGE", `File is larger than the ${config.maxFileSizeMB} MB limit.`));
        }
        if (err.code === "LIMIT_UNEXPECTED_FILE") {
          return next(new HttpError(400, "UNEXPECTED_FIELD", 'Upload exactly one file in the field named "file".'));
        }
        return next(new HttpError(400, "UPLOAD_REJECTED", `Upload rejected: ${err.message}`));
      }
      return next(new HttpError(400, "BAD_UPLOAD", "The upload could not be read. Make sure it is multipart/form-data."));
    });
  };
}
module.exports = { createUploadMiddleware };
