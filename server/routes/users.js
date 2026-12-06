// Admin only: logins and access levels (2026-12-06).
// An access level is a name + a "base" behaviour (level1 = own site, level2 = all sites + approvals, admin = everything).
// Every login keeps its base in `role`, so all existing permission checks work unchanged.
const express = require("express");
const db = require("../db");
const auth = require("../lib/auth");
const router = express.Router();

const BASES = ["level1", "level2", "admin"];
const BASE_NAME = { level1: "Level 1 (own site)", level2: "Level 2 (all sites + approvals)", admin: "Admin (everything)" };
const levels = (st) => {
  if (!st.accessLevels) st.accessLevels = BASES.map((b) => ({ id: b, name: BASE_NAME[b], base: b, builtIn: true }));
  return st.accessLevels;
};
const view = (u, st) => ({ id: u.id, username: u.username, role: u.role, level: u.levelId || u.role, siteId: u.siteId || null, email: u.email || "", levelName: (levels(st).find((l) => l.id === (u.levelId || u.role)) || {}).name || u.role });

router.get("/", (req, res) => {
  const st = db.load();
  res.json({ users: st.users.map((u) => view(u, st)), levels: levels(st), sites: (st.sites || []).map((s) => ({ id: s.id, name: s.name })) });
});

router.post("/levels", (req, res) => {
  const st = db.load();
  const name = String(req.body?.name || "").trim();
  const base = req.body?.base;
  if (!name) return res.status(400).json({ error: "Give the new access level a name" });
  if (!BASES.includes(base)) return res.status(400).json({ error: "Choose what this level can do" });
  const ls = levels(st);
  if (ls.some((l) => l.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: "That level name already exists" });
  const lv = { id: "lv" + Date.now().toString(36), name, base, builtIn: false };
  ls.push(lv);
  db.save();
  res.json(lv);
});

router.post("/", (req, res) => {
  const st = db.load();
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const lv = levels(st).find((l) => l.id === req.body?.level);
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) return res.status(400).json({ error: "User name: 3-30 letters or numbers (no spaces)" });
  if (st.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) return res.status(400).json({ error: "That user name is already used" });
  if (password.length < 8) return res.status(400).json({ error: "Password must have at least 8 characters" });
  if (!lv) return res.status(400).json({ error: "Choose an access level" });
  let siteId = null;
  if (lv.base === "level1") {
    siteId = req.body?.siteId;
    if (!(st.sites || []).some((s) => s.id === siteId)) return res.status(400).json({ error: "Choose the site for this login" });
  }
  const u = { id: Math.max(0, ...st.users.map((x) => x.id)) + 1, username, role: lv.base, levelId: lv.id, siteId };
  auth.setPassword(u, password);
  st.users.push(u);
  db.save();
  res.json(view(u, st));
});

router.post("/:id/email", (req, res) => {
  const st = db.load();
  const u = st.users.find((x) => x.id === Number(req.params.id));
  if (!u) return res.status(404).json({ error: "User not found" });
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "That does not look like an email address" });
  if (email && st.users.some((x) => x !== u && String(x.email || "").toLowerCase() === email)) return res.status(400).json({ error: "That email is already used by another login" });
  u.email = email;
  db.save();
  res.json({ ok: true });
});

router.post("/:id/password", (req, res) => {
  const st = db.load();
  const u = st.users.find((x) => x.id === Number(req.params.id));
  if (!u) return res.status(404).json({ error: "User not found" });
  if (String(req.body?.password || "").length < 8) return res.status(400).json({ error: "Password must have at least 8 characters" });
  auth.setPassword(u, req.body.password);
  db.save();
  res.json({ ok: true });
});

router.delete("/:id", (req, res) => {
  const st = db.load();
  const u = st.users.find((x) => x.id === Number(req.params.id));
  if (!u) return res.status(404).json({ error: "User not found" });
  if (u.id === req.user.id) return res.status(400).json({ error: "You cannot remove the login you are using" });
  if (u.role === "admin" && st.users.filter((x) => x.role === "admin").length < 2) return res.status(400).json({ error: "At least one Admin login must remain" });
  st.users = st.users.filter((x) => x !== u);
  db.save();
  res.json({ ok: true });
});

module.exports = router;
