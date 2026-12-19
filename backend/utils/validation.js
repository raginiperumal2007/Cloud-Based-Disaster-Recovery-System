/* ==========================================================
   validation.js - server-side file validation.
   Checks: name, extension allow-list, dangerous double
   extensions, empty file, size, MIME type, "magic bytes"
   (real file signature) and basic content sanity.
   The browser performs the same checks first for fast feedback,
   but the server never trusts the browser.
   ========================================================== */
const fs = require("fs");
const { sanitizeFileName } = require("./sanitize");

// extension -> { mimes: accepted browser MIME types, magic: signature check or null, text: true for text files }
const TYPES = {
  pdf:  { mimes: ["application/pdf"], magic: "pdf" },
  txt:  { mimes: ["text/plain"], text: true },
  md:   { mimes: ["text/markdown", "text/plain", "text/x-markdown"], text: true },
  log:  { mimes: ["text/plain"], text: true },
  csv:  { mimes: ["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"], text: true },
  json: { mimes: ["application/json", "text/json", "text/plain"], text: true, json: true },
  xml:  { mimes: ["application/xml", "text/xml", "text/plain"], text: true },
  sql:  { mimes: ["application/sql", "application/x-sql", "text/plain", "text/x-sql"], text: true },
  png:  { mimes: ["image/png"], magic: "png" },
  jpg:  { mimes: ["image/jpeg"], magic: "jpg" },
  jpeg: { mimes: ["image/jpeg"], magic: "jpg" },
  gif:  { mimes: ["image/gif"], magic: "gif" },
  webp: { mimes: ["image/webp"], magic: "webp" },
  zip:  { mimes: ["application/zip", "application/x-zip-compressed", "multipart/x-zip"], magic: "zip" },
  gz:   { mimes: ["application/gzip", "application/x-gzip", "application/x-gzip-compressed"], magic: "gz" },
  tgz:  { mimes: ["application/gzip", "application/x-gzip", "application/x-compressed-tar", "application/x-tar"], magic: "gz" },
  "7z": { mimes: ["application/x-7z-compressed"], magic: "7z" },
  docx: { mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], magic: "zip" },
  xlsx: { mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], magic: "zip" },
  pptx: { mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"], magic: "zip" },
  doc:  { mimes: ["application/msword"], magic: "ole" },
  xls:  { mimes: ["application/vnd.ms-excel"], magic: "ole" },
  ppt:  { mimes: ["application/vnd.ms-powerpoint"], magic: "ole" },
  bak:  { mimes: ["application/octet-stream", "application/x-trash"], magic: null },
};

// A file such as "report.php.txt" or "run.exe.pdf" is rejected.
const DANGEROUS = new Set([
  "exe", "bat", "cmd", "com", "msi", "scr", "ps1", "vbs", "vbe", "js", "mjs", "jse", "wsf", "jar",
  "sh", "bash", "php", "php3", "php5", "phtml", "asp", "aspx", "jsp", "py", "pl", "rb", "dll", "so",
  "html", "htm", "svg", "hta", "lnk", "reg", "apk", "app",
]);

function startsWith(buf, bytes, offset = 0) {
  if (buf.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buf[offset + i] === b);
}

const MAGIC = {
  pdf:  (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46]),                       // %PDF
  png:  (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg:  (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  gif:  (b) => startsWith(b, [0x47, 0x49, 0x46, 0x38]),                       // GIF8
  webp: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8),
  zip:  (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06]),
  gz:   (b) => startsWith(b, [0x1f, 0x8b]),
  "7z": (b) => startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
  ole:  (b) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
};

function allowedExtensions() { return Object.keys(TYPES); }

function getExtension(name) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

/* Checks that can be done with only the name / size / mime (used before and after upload). */
function validateDescriptor({ originalName, size, mimeType }, maxBytes) {
  const errors = [];
  const name = sanitizeFileName(originalName);
  if (!name) errors.push({ code: "INVALID_NAME", message: "File name is missing or invalid." });

  const ext = getExtension(name);
  if (name) {
    if (!ext) {
      errors.push({ code: "NO_EXTENSION", message: "File must have an extension (for example .pdf or .zip)." });
    } else if (!TYPES[ext]) {
      errors.push({ code: "TYPE_NOT_ALLOWED", message: `File type ".${ext}" is not allowed. Allowed: ${allowedExtensions().join(", ")}.` });
    }
    const parts = name.toLowerCase().split(".").slice(1, -1); // middle extensions
    const bad = parts.find((p) => DANGEROUS.has(p));
    if (bad) errors.push({ code: "DANGEROUS_NAME", message: `File name contains a blocked extension ".${bad}".` });
    if (ext && DANGEROUS.has(ext)) {
      // already covered by TYPE_NOT_ALLOWED, keep a clearer message
      errors.push({ code: "DANGEROUS_TYPE", message: `Executable/script files (".${ext}") cannot be uploaded.` });
    }
  }

  if (size === 0) errors.push({ code: "EMPTY_FILE", message: "File is empty (0 bytes)." });
  if (maxBytes && size > maxBytes) {
    errors.push({ code: "FILE_TOO_LARGE", message: `File is larger than the ${Math.round(maxBytes / 1048576)} MB limit.` });
  }

  const rule = TYPES[ext];
  const mime = String(mimeType || "").toLowerCase().split(";")[0].trim();
  if (rule && mime && mime !== "application/octet-stream" && !rule.mimes.includes(mime)) {
    errors.push({ code: "MIME_MISMATCH", message: `Content type "${mime}" does not match a .${ext} file.` });
  }
  return { name, ext, errors };
}

/* Full validation of a file already saved on disk (reads only the first bytes, plus JSON text if small). */
async function validateSavedFile(filePath, { originalName, mimeType, size }, maxBytes) {
  const base = validateDescriptor({ originalName, size, mimeType }, maxBytes);
  const errors = base.errors.slice();
  const rule = TYPES[base.ext];

  if (rule && size > 0) {
    const fd = await fs.promises.open(filePath, "r");
    try {
      const buf = Buffer.alloc(Math.min(8192, size));
      await fd.read(buf, 0, buf.length, 0);

      if (rule.magic && MAGIC[rule.magic] && !MAGIC[rule.magic](buf)) {
        errors.push({ code: "CONTENT_MISMATCH", message: `File content does not look like a real .${base.ext} file (signature check failed).` });
      }
      if (rule.text && buf.includes(0)) {
        errors.push({ code: "CONTENT_MISMATCH", message: `File is marked .${base.ext} but contains binary data.` });
      }
    } finally {
      await fd.close();
    }
    if (rule.json && size <= 5 * 1024 * 1024 && errors.length === 0) {
      try {
        JSON.parse((await fs.promises.readFile(filePath, "utf8")).replace(/^\uFEFF/, ""));
      } catch (e) {
        errors.push({ code: "INVALID_JSON", message: "File is not valid JSON." });
      }
    }
  }
  return { ok: errors.length === 0, name: base.name, ext: base.ext, errors };
}

module.exports = { TYPES, allowedExtensions, getExtension, validateDescriptor, validateSavedFile };
