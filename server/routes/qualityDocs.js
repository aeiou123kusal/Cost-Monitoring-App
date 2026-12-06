// Quality compliance documents that rarely change (material test reports, machine calibration, approved mix design,
// approved drawings, ...). Uploaded once, used only when a tender backup ZIP is made (2026-12-06). Admin only.
const express = require("express");
const fs = require("fs");
const path = require("path");
const db = require("../db");
const router = express.Router();

const DIR = require("../lib/paths").files("quality-docs");
const CATEGORIES = ["Material test reports", "Machine calibration reports", "Approved mix design", "Approved drawings"];
const TYPES = { pdf: "%PDF-", png: "\x89PNG", jpg: "\xFF\xD8\xFF" };
const safe = (s) => String(s || "").replace(/[^A-Za-z0-9 ._-]+/g, "_").trim().slice(0, 80) || "file";
const kindOf = (b) => Object.entries(TYPES).find(([, m]) => b.slice(0, m.length).toString("latin1") === m)?.[0];
const list = (st) => (st.qualityDocs = st.qualityDocs || []);

router.get("/", (req, res) => {
  const st = db.load();
  const used = [...new Set(list(st).map((d) => d.category))];
  res.json({ categories: [...CATEGORIES, ...used.filter((c) => !CATEGORIES.includes(c))], docs: list(st).map(({ stored, ...d }) => d) });
});

// ?category=&title=&validTo=&note=&name=file.pdf   body = the file
router.post("/", express.raw({ type: () => true, limit: "25mb" }), (req, res) => {
  const st = db.load();
  const category = String(req.query.category || "").trim().slice(0, 60), title = String(req.query.title || "").trim().slice(0, 100);
  if (!category || !title) return res.status(400).json({ error: "Choose a category and give the document a name" });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "Choose a file" });
  const ext = kindOf(req.body);
  if (!ext) return res.status(400).json({ error: "Only PDF, PNG or JPG files are accepted" });
  const id = Math.max(0, ...list(st).map((d) => d.id)) + 1;
  const stored = `${id}_${safe(title)}.${ext}`;
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, stored), req.body);
  // a new file with the same name in the same category replaces the old one (the old one is kept as history)
  const version = 1 + list(st).filter((d) => d.category === category && d.title.toLowerCase() === title.toLowerCase()).length;
  list(st).forEach((d) => { if (d.category === category && d.title.toLowerCase() === title.toLowerCase()) d.current = false; });
  const doc = { id, category, title, version, fileName: safe(req.query.name || stored), stored, ext, validTo: String(req.query.validTo || "").slice(0, 10), note: String(req.query.note || "").slice(0, 300), uploadedOn: new Date().toISOString().slice(0, 10), uploadedBy: req.user.username, current: true, includeInBackup: true };
  list(st).push(doc);
  db.save();
  res.json({ ok: true });
});

router.post("/:id", (req, res) => { // switch "include in backups" on/off, or edit expiry / note
  const st = db.load();
  const d = list(st).find((x) => x.id === Number(req.params.id));
  if (!d) return res.status(404).json({ error: "Document not found" });
  if (typeof req.body?.includeInBackup === "boolean") d.includeInBackup = req.body.includeInBackup;
  if (typeof req.body?.validTo === "string") d.validTo = req.body.validTo.slice(0, 10);
  if (typeof req.body?.note === "string") d.note = req.body.note.slice(0, 300);
  db.save();
  res.json({ ok: true });
});

router.get("/:id/file", (req, res) => {
  const d = list(db.load()).find((x) => x.id === Number(req.params.id));
  const p = d && path.join(DIR, path.basename(d.stored));
  if (!p || !fs.existsSync(p)) return res.status(404).json({ error: "File not found" });
  res.setHeader("Content-Type", { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" }[d.ext]);
  res.setHeader("Content-Disposition", `inline; filename="${safe(d.title)}.${d.ext}"`);
  res.send(fs.readFileSync(p));
});

router.delete("/:id", (req, res) => { // only removes it from the list; the file is kept on disk
  const st = db.load();
  const d = list(st).find((x) => x.id === Number(req.params.id));
  if (!d) return res.status(404).json({ error: "Document not found" });
  st.qualityDocs = list(st).filter((x) => x !== d);
  db.save();
  res.json({ ok: true });
});

// used by the tender backup
router.backupEntries = (st) => {
  const cur = list(st).filter((d) => d.current && d.includeInBackup);
  const out = [];
  for (const d of cur) {
    const p = path.join(DIR, path.basename(d.stored));
    if (fs.existsSync(p)) out.push({ name: `quality-documents/${safe(d.category)}/${safe(d.title)} (v${d.version}).${d.ext}`, data: fs.readFileSync(p) });
  }
  return { cur, files: out };
};
module.exports = router;
