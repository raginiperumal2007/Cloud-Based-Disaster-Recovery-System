/* ==========================================================
   files.js - Module: File Upload & Cloud Storage (frontend)

   Uses from the existing project:
     auth.js        -> requireLogin(), logout()  (login protection)
   Talks to:
     /api/files/*   -> this module's backend (see docs/API.md)
   Security note: file names and descriptions come from users, so they
   are ONLY ever inserted with textContent (never innerHTML).
   ========================================================== */
(function () {
  "use strict";

  var user = requireLogin();             // from auth.js - redirects to login.html if not logged in
  if (!user) return;

  var U = window.FilesUtils;
  var API = (location.protocol === "file:" ? "http://localhost:3000" : "") + "/api";

  var state = { cfg: null, page: 1, limit: 10, query: "", status: "", ext: "", sort: "createdAt", order: "desc", pages: 1, pendingDelete: null, pendingEdit: null };
  var queue = [];          // upload queue items
  var processing = false;
  var nextQueueId = 1;

  function $(id) { return document.getElementById(id); }

  /* ---------- tiny DOM helper ---------- */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") node.className = attrs[k];
      else if (k === "text") node.textContent = attrs[k];
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }

  function toast(text, type) {
    var t = el("div", { class: "fm-toast " + (type || ""), text: text });
    $("toasts").appendChild(t);
    setTimeout(function () { t.remove(); }, type === "err" ? 7000 : 4000);
  }

  /* ---------- API helper (adds the logged-in user's identity) ---------- */
  function headers(extra) {
    return Object.assign({ "X-User-Email": user.email, "X-User-Name": user.name || "" }, extra || {});
  }

  function api(path, options) {
    options = options || {};
    var opts = { method: options.method || "GET", headers: headers(options.headers) };
    if (options.json) { opts.body = JSON.stringify(options.json); opts.headers["Content-Type"] = "application/json"; }
    return fetch(API + path, opts).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
        if (!res.ok) {
          if (res.status === 401) { logout(); }
          var msg = body && body.error && body.error.message ? body.error.message : "Request failed (HTTP " + res.status + ").";
          var err = new Error(msg); err.status = res.status; err.code = body && body.error && body.error.code; throw err;
        }
        return body;
      });
    }, function () {
      throw new Error("Cannot reach the server. Is it running? (npm start)");
    });
  }

  /* ==========================================================
     CONFIG / STATS
     ========================================================== */
  function loadConfig() {
    return api("/files/config").then(function (cfg) {
      state.cfg = cfg;
      var badge = $("storageBadge");
      var drive = cfg.storageProvider === "google-drive";
      badge.textContent = drive ? "Google Drive" : "Local disk";
      badge.className = "fm-badge " + (drive ? "ok" : "warn");
      badge.title = drive ? "Files are stored in Google Drive." : "Files are stored on this server. Google Drive is not configured.";
      $("storageNotice").hidden = drive;
      $("limitsHint").textContent = "Max " + cfg.maxFileSizeMB + " MB per file. Allowed: " + cfg.allowedExtensions.join(", ");
      $("fileInput").setAttribute("accept", cfg.allowedExtensions.map(function (e) { return "." + e; }).join(","));
      var sel = $("typeFilter");
      cfg.allowedExtensions.slice().sort().forEach(function (e) { sel.appendChild(el("option", { value: e, text: "." + e })); });
    });
  }

  function loadStats() {
    return api("/files/stats").then(function (s) {
      $("statFiles").textContent = s.totalFiles;
      $("statSize").textContent = U.formatBytes(s.totalBytes);
      $("statLinked").textContent = s.linkedToBackups;
      $("statFailed").textContent = s.failed;
    }).catch(function () { /* stats are optional */ });
  }

  /* ==========================================================
     UPLOAD QUEUE
     ========================================================== */
  function addFiles(fileList) {
    if (!state.cfg) { toast("Upload rules are still loading, try again.", "warn"); return; }
    Array.prototype.forEach.call(fileList, function (file) {
      var item = { id: nextQueueId++, file: file, status: "queued", pct: 0, message: "Waiting...", kind: "", node: null };
      var check = U.validateClient(file, state.cfg);
      if (!check.ok) { item.status = "rejected"; item.message = check.errors.join(" "); item.kind = "err"; }
      queue.push(item);
      renderQueueItem(item);
    });
    $("fileInput").value = "";
    processQueue();
  }

  function renderQueueItem(item) {
    var list = $("queue");
    if (!item.node) { item.node = el("li", { class: "fm-q-item" }); list.insertBefore(item.node, list.firstChild); }
    var label = { queued: ["Queued", "muted"], uploading: ["Uploading", "info"], storing: ["Saving to cloud", "info"],
      done: ["Completed", "ok"], failed: ["Failed", "err"], rejected: ["Rejected", "err"] }[item.status];

    var top = el("div", { class: "fm-q-top" }, [
      el("span", { class: "fm-q-name", text: item.file.name, title: item.file.name }),
      el("span", {}, [el("span", { class: "fm-sub", text: U.formatBytes(item.file.size) + "  " }), el("span", { class: "fm-badge " + label[1], text: label[0] })]),
    ]);
    var bar = el("div", { class: "fm-bar " + (item.status === "done" ? "done" : (item.status === "failed" || item.status === "rejected") ? "fail" : ""),
      role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(item.pct) }, [el("span")]);
    bar.firstChild.style.width = (item.status === "rejected" ? 100 : item.pct) + "%";
    var msg = el("div", { class: "fm-q-msg " + item.kind, text: item.message });

    var kids = [top, bar, msg];
    if (item.status === "failed" || item.status === "rejected") {
      var actions = el("div", { class: "fm-actions", style: "margin-top:6px;" });
      if (item.status === "failed") actions.appendChild(el("button", { type: "button", class: "fm-btn small", text: "Retry", onclick: function () { item.status = "queued"; item.pct = 0; item.message = "Waiting..."; item.kind = ""; renderQueueItem(item); processQueue(); } }));
      actions.appendChild(el("button", { type: "button", class: "fm-btn secondary small", text: "Dismiss", onclick: function () { item.node.remove(); queue = queue.filter(function (q) { return q !== item; }); } }));
      kids.push(actions);
    }
    item.node.textContent = "";
    kids.forEach(function (k) { item.node.appendChild(k); });
    updateClearButton();
  }

  function updateClearButton() {
    var finished = queue.some(function (q) { return q.status === "done" || q.status === "rejected"; });
    $("clearFinishedBtn").hidden = !finished;
  }

  function clearFinished() {
    queue = queue.filter(function (q) {
      if (q.status === "done" || q.status === "rejected") { if (q.node) q.node.remove(); return false; }
      return true;
    });
    updateClearButton();
  }

  function processQueue() {
    if (processing) return;
    var next = queue.filter(function (q) { return q.status === "queued"; })[0];
    if (!next) return;
    processing = true;
    uploadOne(next).then(function () {}, function () {}).then(function () { processing = false; processQueue(); });
  }

  function uploadOne(item) {
    return new Promise(function (resolve) {
      item.status = "uploading"; item.pct = 0; item.message = "Sending file to the server..."; item.kind = "";
      renderQueueItem(item);

      var form = new FormData();
      form.append("description", $("uploadDescription").value);   // text fields first
      form.append("tags", $("uploadTags").value);
      form.append("file", item.file, item.file.name);

      var xhr = new XMLHttpRequest();
      xhr.open("POST", API + "/files/upload");
      xhr.setRequestHeader("X-User-Email", user.email);
      xhr.setRequestHeader("X-User-Name", user.name || "");

      xhr.upload.onprogress = function (e) {
        if (!e.lengthComputable) return;
        item.pct = Math.min(99, Math.round((e.loaded / e.total) * 100));
        if (e.loaded >= e.total) {
          item.status = "storing"; item.message = "Saving to " + (state.cfg.storageProvider === "google-drive" ? "Google Drive" : "cloud storage") + "...";
        } else item.message = "Uploading " + item.pct + "%";
        renderQueueItem(item);
      };

      function fail(message) {
        item.status = "failed"; item.pct = 100; item.message = message; item.kind = "err";
        renderQueueItem(item); toast(item.file.name + ": " + message, "err"); resolve();
      }

      xhr.onerror = function () { fail("Network error - cannot reach the server."); };
      xhr.onabort = function () { fail("Upload cancelled."); };
      xhr.ontimeout = function () { fail("Upload timed out."); };
      xhr.onload = function () {
        var body = null;
        try { body = JSON.parse(xhr.responseText); } catch (e) { /* ignore */ }
        if (xhr.status === 401) { logout(); return; }
        if (xhr.status >= 200 && xhr.status < 300 && body && body.file) {
          item.status = "done"; item.pct = 100; item.message = "Stored successfully."; item.kind = "";
          var warn = (body.warnings || []).map(function (w) { return w.message; }).join(" ");
          if (warn) { item.message += " " + warn; item.kind = "warn"; }
          renderQueueItem(item);
          toast(item.file.name + " uploaded.", "ok");
          refreshAll();
          resolve();
        } else {
          fail(body && body.error && body.error.message ? body.error.message : "Upload failed (HTTP " + xhr.status + ").");
          refreshAll();
        }
      };
      xhr.send(form);
    });
  }

  /* ==========================================================
     FILE LIST
     ========================================================== */
  function statusBadge(status) {
    var cls = { completed: "ok", uploading: "info", failed: "err" }[status] || "muted";
    return el("span", { class: "fm-badge " + cls, text: U.statusLabel(status) });
  }

  function backupBadge(f) {
    var cls = { linked: "ok", failed: "warn", skipped: "muted" }[f.backup.status] || "muted";
    var b = el("span", { class: "fm-badge " + cls, text: U.backupLabel(f.backup.status) });
    if (f.backup.status === "failed" && f.backup.error) b.title = f.backup.error;
    if (f.backup.status === "linked" && f.backup.id) b.title = "Backup ID: " + f.backup.id;
    return b;
  }

  function renderFiles(result) {
    var body = $("fileRows");
    body.textContent = "";
    var rows = result.data;
    state.page = result.pagination.page; state.pages = result.pagination.pages;

    if (!rows.length) {
      var filtered = state.query || state.status || state.ext;
      var td = el("td", { colspan: "6", class: "fm-empty", text: filtered ? "No files match your search." : "No files yet. Upload your first file above." });
      body.appendChild(el("tr", {}, [td]));
    }

    rows.forEach(function (f) {
      var nameCell = el("td", {}, [
        el("div", { class: "fm-fname", text: f.name }),
        f.name !== f.originalName ? el("div", { class: "fm-sub", text: "Original: " + f.originalName }) : null,
        f.description ? el("div", { class: "fm-sub", text: f.description }) : null,
        f.tags.length ? el("div", {}, f.tags.map(function (t) { return el("span", { class: "fm-tag", text: t }); })) : null,
        f.status === "failed" && f.error ? el("div", { class: "fm-q-msg err", text: f.error }) : null,
      ]);
      var actions = el("div", { class: "fm-actions" });
      if (f.status === "completed") {
        actions.appendChild(el("button", { type: "button", class: "fm-btn small", text: "Download", onclick: function () { download(f); } }));
        if (f.storage.viewLink) actions.appendChild(el("a", { class: "fm-btn secondary small", text: "Open in Drive", href: f.storage.viewLink, target: "_blank", rel: "noopener noreferrer" }));
        if (f.backup.status === "failed") actions.appendChild(el("button", { type: "button", class: "fm-btn secondary small", text: "Link backup", onclick: function () { retryBackup(f); } }));
        actions.appendChild(el("button", { type: "button", class: "fm-btn secondary small", text: "Edit", onclick: function () { openEdit(f); } }));
      }
      if (f.status !== "uploading") actions.appendChild(el("button", { type: "button", class: "fm-btn danger small", text: "Delete", onclick: function () { openDelete(f); } }));

      body.appendChild(el("tr", {}, [
        nameCell,
        el("td", { text: U.formatBytes(f.size) }),
        el("td", { text: U.formatDate(f.createdAt) }),
        el("td", {}, [statusBadge(f.status)]),
        el("td", {}, [backupBadge(f)]),
        el("td", {}, [actions]),
      ]));
    });

    var p = result.pagination;
    $("pageInfo").textContent = p.total + " file" + (p.total === 1 ? "" : "s") + " - page " + p.page + " of " + p.pages;
    $("prevBtn").disabled = p.page <= 1;
    $("nextBtn").disabled = p.page >= p.pages;
  }

  var listSeq = 0;   // only the newest list request may update the screen (older responses are ignored)
  function loadFiles() {
    var mySeq = ++listSeq;
    var params = new URLSearchParams({ page: state.page, limit: state.limit, sort: state.sort, order: state.order });
    if (state.query) params.set("q", state.query);
    if (state.status) params.set("status", state.status);
    if (state.ext) params.set("ext", state.ext);
    return api("/files?" + params.toString()).then(function (result) {
      if (mySeq === listSeq) renderFiles(result);
    }).catch(function (err) {
      if (mySeq !== listSeq) return;
      $("fileRows").textContent = "";
      $("fileRows").appendChild(el("tr", {}, [el("td", { colspan: "6", class: "fm-empty", text: err.message })]));
    });
  }

  function refreshAll() { return Promise.all([loadFiles(), loadStats(), loadBackups()]); }

  /* ==========================================================
     DOWNLOAD / BACKUP LINK / DELETE / EDIT
     ========================================================== */
  function download(f) {
    fetch(API + "/files/" + encodeURIComponent(f.id) + "/download", { headers: headers() }).then(function (res) {
      if (!res.ok) return res.json().then(function (b) { throw new Error(b && b.error ? b.error.message : "Download failed."); });
      return res.blob();
    }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = el("a", { href: url, download: f.originalName });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }).catch(function (err) { toast(err.message, "err"); });
  }

  function retryBackup(f) {
    api("/files/" + encodeURIComponent(f.id) + "/backup", { method: "POST" }).then(function (r) {
      if (r.file.backup.status === "linked") toast("Linked to backup record.", "ok");
      else toast("Backup API still unavailable: " + (r.file.backup.error || "unknown error"), "warn");
      refreshAll();
    }).catch(function (err) { toast(err.message, "err"); });
  }

  function openDelete(f) {
    state.pendingDelete = f;
    $("deleteText").textContent = 'Delete "' + f.name + '" from cloud storage? This removes the file and its details.' +
      (f.storage.provider === "google-drive" ? " In Google Drive it is moved to the Trash." : "");
    $("deleteError").textContent = "";
    $("deleteConfirm").disabled = false;
    $("deleteDialog").showModal();
  }

  function confirmDelete() {
    var f = state.pendingDelete; if (!f) return;
    $("deleteConfirm").disabled = true;
    api("/files/" + encodeURIComponent(f.id), { method: "DELETE" }).then(function () {
      $("deleteDialog").close(); toast('Deleted "' + f.name + '".', "ok");
      if (state.page > 1 && $("fileRows").children.length === 1) state.page -= 1;
      refreshAll();
    }).catch(function (err) {
      $("deleteError").textContent = err.message; $("deleteConfirm").disabled = false;
    });
  }

  function openEdit(f) {
    state.pendingEdit = f;
    $("editName").value = f.name; $("editDesc").value = f.description; $("editTags").value = f.tags.join(", ");
    $("editError").textContent = ""; $("editSave").disabled = false;
    $("editDialog").showModal();
  }

  function saveEdit(e) {
    e.preventDefault();
    var f = state.pendingEdit; if (!f) return;
    var name = $("editName").value.trim();
    if (!name) { $("editError").textContent = "Name cannot be empty."; return; }
    $("editSave").disabled = true;
    api("/files/" + encodeURIComponent(f.id), { method: "PATCH", json: { name: name, description: $("editDesc").value, tags: $("editTags").value } }).then(function () {
      $("editDialog").close(); toast("Details saved.", "ok"); refreshAll();
    }).catch(function (err) { $("editError").textContent = err.message; $("editSave").disabled = false; });
  }

  /* ==========================================================
     BACKUP RECORDS (teammate's GET /api/backups, via our proxy)
     ========================================================== */
  function pick(obj, keys) { for (var i = 0; i < keys.length; i++) if (obj && obj[keys[i]] != null && obj[keys[i]] !== "") return obj[keys[i]]; return null; }

  function loadBackups() {
    var body = $("backupRows");
    return api("/files/backups").then(function (res) {
      body.textContent = "";
      var list = res.data || [];
      if (!list.length) { body.appendChild(el("tr", {}, [el("td", { colspan: "4", class: "fm-empty", text: "No backup records yet." })])); return; }
      list.slice(0, 20).forEach(function (b) {
        var status = String(pick(b, ["status", "state"]) || "unknown");
        var cls = /complete|success|ok|linked/i.test(status) ? "ok" : /fail|error/i.test(status) ? "err" : "muted";
        body.appendChild(el("tr", {}, [
          el("td", { text: String(pick(b, ["name", "fileName", "title"]) || "(unnamed)") }),
          el("td", {}, [el("span", { class: "fm-sub", text: String(pick(b, ["id", "_id", "backupId"]) || "-") })]),
          el("td", {}, [el("span", { class: "fm-badge " + cls, text: status })]),
          el("td", { text: U.formatDate(pick(b, ["createdAt", "created_at", "date", "timestamp"])) }),
        ]));
      });
    }).catch(function (err) {
      body.textContent = "";
      body.appendChild(el("tr", {}, [el("td", { colspan: "4", class: "fm-empty", text: "Backup API unavailable: " + err.message })]));
    });
  }

  /* ==========================================================
     WIRING
     ========================================================== */
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  function init() {
    $("userName").textContent = user.name; $("userEmail").textContent = user.email;
    $("logoutBtn").addEventListener("click", logout);

    var drop = $("dropZone"), input = $("fileInput");
    drop.addEventListener("click", function () { input.click(); });
    drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("change", function () { if (input.files.length) addFiles(input.files); });
    ["dragenter", "dragover"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
    // dropping a file outside the zone must not make the browser navigate away from the page
    ["dragover", "drop"].forEach(function (n) { window.addEventListener(n, function (e) { e.preventDefault(); }); });

    $("searchBox").addEventListener("input", debounce(function () { state.query = $("searchBox").value.trim(); state.page = 1; loadFiles(); }, 300));
    $("statusFilter").addEventListener("change", function () { state.status = this.value; state.page = 1; loadFiles(); });
    $("typeFilter").addEventListener("change", function () { state.ext = this.value; state.page = 1; loadFiles(); });
    $("sortSelect").addEventListener("change", function () { var p = this.value.split(":"); state.sort = p[0]; state.order = p[1]; state.page = 1; loadFiles(); });
    $("prevBtn").addEventListener("click", function () { if (state.page > 1) { state.page--; loadFiles(); } });
    $("nextBtn").addEventListener("click", function () { if (state.page < state.pages) { state.page++; loadFiles(); } });
    $("refreshBtn").addEventListener("click", refreshAll);
    $("refreshBackupsBtn").addEventListener("click", loadBackups);
    $("clearFinishedBtn").addEventListener("click", clearFinished);

    $("editForm").addEventListener("submit", saveEdit);
    $("editCancel").addEventListener("click", function () { $("editDialog").close(); });
    $("deleteCancel").addEventListener("click", function () { $("deleteDialog").close(); });
    $("deleteConfirm").addEventListener("click", confirmDelete);

    loadConfig().then(refreshAll).catch(function (err) {
      $("storageBadge").textContent = "Server offline"; $("storageBadge").className = "fm-badge err";
      $("storageNotice").hidden = true;
      $("limitsHint").textContent = err.message;
      toast(err.message, "err");
    });
  }

  init();
})();
