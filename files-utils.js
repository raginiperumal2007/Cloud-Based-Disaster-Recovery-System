/* ==========================================================
   files-utils.js - small pure helpers for the File module.
   Works in the browser (window.FilesUtils) and in Node tests.
   ========================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FilesUtils = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DANGEROUS = ["exe", "bat", "cmd", "com", "msi", "scr", "ps1", "vbs", "vbe", "js", "mjs", "jse", "wsf", "jar",
    "sh", "bash", "php", "php3", "php5", "phtml", "asp", "aspx", "jsp", "py", "pl", "rb", "dll", "so",
    "html", "htm", "svg", "hta", "lnk", "reg", "apk", "app"];

  function formatBytes(bytes) {
    if (typeof bytes !== "number" || !isFinite(bytes) || bytes < 0) return "-";
    if (bytes < 1024) return bytes + " B";
    var units = ["KB", "MB", "GB", "TB"];
    var v = bytes / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? v.toFixed(0) : v.toFixed(1)).replace(/\.0$/, "") + " " + units[i];
  }

  function formatDate(iso) {
    if (!iso) return "-";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) + " " +
      d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }

  function getExtension(name) {
    var n = String(name || "");
    var i = n.lastIndexOf(".");
    return i > 0 ? n.slice(i + 1).toLowerCase() : "";
  }

  /** Quick checks before upload. The server repeats all of them and also checks file content. */
  function validateClient(file, cfg) {
    var errors = [];
    var name = file && file.name ? file.name : "";
    var ext = getExtension(name);
    if (!name) errors.push("File has no name.");
    else if (!ext) errors.push("File must have an extension (for example .pdf or .zip).");
    else if (cfg.allowedExtensions.indexOf(ext) === -1) errors.push('File type ".' + ext + '" is not allowed.');

    var middle = name.toLowerCase().split(".").slice(1, -1);
    for (var i = 0; i < middle.length; i++) {
      if (DANGEROUS.indexOf(middle[i]) !== -1) { errors.push('File name contains a blocked extension ".' + middle[i] + '".'); break; }
    }
    if (file && file.size === 0) errors.push("File is empty (0 bytes).");
    if (file && file.size > cfg.maxFileSizeMB * 1024 * 1024) {
      errors.push("File is " + formatBytes(file.size) + ", the limit is " + cfg.maxFileSizeMB + " MB.");
    }
    return { ok: errors.length === 0, errors: errors };
  }

  var STATUS_LABELS = { uploading: "Uploading", completed: "Completed", failed: "Failed" };
  function statusLabel(s) { return STATUS_LABELS[s] || String(s || "Unknown"); }

  var BACKUP_LABELS = { linked: "Backup linked", failed: "Backup not linked", skipped: "No backup record" };
  function backupLabel(s) { return BACKUP_LABELS[s] || "No backup record"; }

  return { formatBytes: formatBytes, formatDate: formatDate, getExtension: getExtension,
    validateClient: validateClient, statusLabel: statusLabel, backupLabel: backupLabel };
});
