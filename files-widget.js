/* ==========================================================
   files-widget.js - adds a "Files & Cloud Storage" card to the dashboard.

   HOW TO USE (one line, works with ANY version of dashboard.html):
       <script src="files-widget.js"></script>
   Put it just before </body>. It loads its own CSS, so no other
   dashboard code needs to change.

   Optional: if the dashboard has an element with id="fileModuleMount",
   the card is placed there; otherwise it is placed inside the first
   ".card" (above the Logout button when there is one).
   ========================================================== */
(function () {
  "use strict";
  var raw = sessionStorage.getItem("dr_session");     // same key auth.js uses (SESSION_KEY)
  if (!raw) return;                                    // not logged in: the dashboard itself redirects
  var user;
  try { user = JSON.parse(raw); } catch (e) { return; }
  if (!user || !user.email) return;
  if (document.getElementById("fmWidget")) return;     // never add twice

  if (!document.querySelector('link[href$="files.css"]')) {
    var css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "files.css";
    document.head.appendChild(css);
  }

  var box = document.createElement("div");
  box.id = "fmWidget"; box.className = "fm-widget";
  var title = document.createElement("strong"); title.textContent = "Files & Cloud Storage";
  var line = document.createElement("div"); line.textContent = "Upload files to cloud storage and manage them.";
  var link = document.createElement("a");
  link.className = "fm-btn"; link.href = "files.html"; link.textContent = "Open file manager";
  box.appendChild(title); box.appendChild(line); box.appendChild(link);

  var mount = document.getElementById("fileModuleMount");
  if (mount) mount.appendChild(box);
  else {
    var card = document.querySelector(".card");
    if (!card) return;
    var logoutBtn = card.querySelector("#logoutBtn, .logout");
    if (logoutBtn && logoutBtn.parentNode === card) card.insertBefore(box, logoutBtn);
    else card.appendChild(box);
  }

  // Live numbers (silently skipped if the server is not running)
  fetch("/api/files/stats", { headers: { "X-User-Email": user.email, "X-User-Name": user.name || "" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (s) {
      if (!s) return;
      line.textContent = s.totalFiles + (s.totalFiles === 1 ? " file" : " files") + " stored, " +
        (window.FilesUtils ? window.FilesUtils.formatBytes(s.totalBytes) : s.totalBytes + " bytes") + " in total.";
    }).catch(function () {});
})();
