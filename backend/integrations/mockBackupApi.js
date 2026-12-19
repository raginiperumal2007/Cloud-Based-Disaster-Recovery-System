/* ==========================================================
   mockBackupApi.js - DEVELOPMENT STAND-IN for the teammate's
   Backup API so this module can run and be tested on its own.

   It implements only the agreed contract:
       POST /api/backups   GET /api/backups   GET /api/backups/:id

   It is mounted by server.js ONLY when:
     - BACKUP_API_URL is empty, AND
     - backend/routes/backups.js (the teammate's real route) does not exist.
   Once the real route is merged, this file is ignored automatically.
   ========================================================== */
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function createMockBackupApi(dataDir) {
  const router = express.Router();
  const file = path.join(dataDir, "mock-backups.json");
  let items = null;

  function load() {
    if (items) return;
    try { items = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { items = []; }
  }
  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(items, null, 2));
  }
  const who = (req) => (req.get("x-user-email") || "").toLowerCase();

  router.use(express.json({ limit: "100kb" }));

  router.post("/", (req, res) => {
    load();
    const b = req.body || {};
    if (!b.name || typeof b.name !== "string") {
      return res.status(400).json({ error: "name is required" });
    }
    const item = Object.assign({}, b, {
      id: crypto.randomUUID(),
      owner: who(req),
      status: b.status || "completed",
      createdAt: new Date().toISOString(),
    });
    items.push(item);
    save();
    res.status(201).json(item);
  });

  router.get("/", (req, res) => {
    load();
    const mine = items.filter((i) => i.owner === who(req));
    res.json(mine.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });

  router.get("/:id", (req, res) => {
    load();
    const item = items.find((i) => i.id === req.params.id && i.owner === who(req));
    if (!item) return res.status(404).json({ error: "Backup not found" });
    res.json(item);
  });

  return router;
}

module.exports = { createMockBackupApi };
