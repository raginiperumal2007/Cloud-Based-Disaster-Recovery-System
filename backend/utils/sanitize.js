/* Helpers that clean user-supplied text before it is stored. */
const crypto = require("crypto");

// Removes path parts, control characters and characters that are unsafe in file names.
function sanitizeFileName(name) {
  let n = String(name || "").normalize("NFC");
  n = n.replace(/\0/g, "");
  n = n.split(/[\\/]/).pop();                  // drop any folder path ("..\..\x.txt" -> "x.txt")
  n = n.replace(/[\u0000-\u001f\u007f]/g, "");  // control characters
  n = n.replace(/[<>:"|?*]/g, "_");             // reserved on Windows / risky in headers
  n = n.replace(/\s+/g, " ").trim();
  n = n.replace(/^\.+/, "");                    // no hidden / "..": ".htaccess" -> "htaccess"
  if (n.length > 150) {
    const dot = n.lastIndexOf(".");
    const ext = dot > 0 ? n.slice(dot) : "";
    n = n.slice(0, 150 - ext.length) + ext;
  }
  return n;
}

function cleanText(value, maxLen) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLen);
}

// "a, b ,B,,c" -> ["a","b","c"]   (lower-case, unique, max 10 tags of 30 chars)
function parseTags(input) {
  let list = [];
  if (Array.isArray(input)) list = input;
  else if (typeof input === "string" && input.trim() !== "") {
    const t = input.trim();
    if (t.startsWith("[")) {
      try { list = JSON.parse(t); } catch (e) { list = t.split(","); }
    } else list = t.split(",");
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = cleanText(item, 30).toLowerCase().replace(/[^a-z0-9 _.\-]/g, "");
    if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
    if (out.length >= 10) break;
  }
  return out;
}

function ownerKey(email) {
  return crypto.createHash("sha256").update(String(email).toLowerCase()).digest("hex").slice(0, 12);
}

function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

module.exports = { sanitizeFileName, cleanText, parseTags, ownerKey, escapeRegex };
