// Test result PDFs, tender backup (ZIP) and archiving. Mounted inside /api/progress (login already checked).
const express = require("express");
const fs = require("fs");
const path = require("path");
const db = require("../db");
const pg = require("../lib/progress");
const bedLib = require("../lib/beds");
const auth = require("../lib/auth");
const zip = require("../lib/zip");
const te = require("../lib/tenderEngine");
const qdocs = require("./qualityDocs");

const DIR = require("../lib/paths").files("test-reports");
const KINDS = ["cube", "internal", "external"];
const safe = (s) => String(s || "").replace(/[^A-Za-z0-9 ._-]+/g, "_").trim().slice(0, 80) || "file";
const csv = (head, rows) => "﻿" + [head, ...rows].map((r) => r.map((v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");

module.exports = (payload) => {
  const router = express.Router();
  // the tender, only if this user may see its site
  const tenderFor = (req, res, id) => {
    const state = db.load();
    const t = state.tenders.find((x) => x.id === Number(id));
    if (!t) { res.status(404).json({ error: "Tender not found" }); return {}; }
    if (!auth.canSite(req.user, t.siteId)) { res.status(403).json({ error: "You can only work on your own site" }); return {}; }
    return { state, t };
  };

  // One PDF can cover several poles: ?tenderId=&kind=cube|internal|external&serials=102,103&name=report.pdf
  router.post("/files", express.raw({ type: "application/pdf", limit: "15mb" }), (req, res) => {
    const { state, t } = tenderFor(req, res, req.query.tenderId);
    if (!t) return;
    const bad = (m, code = 400) => res.status(code).json({ error: m });
    const kind = String(req.query.kind);
    if (!KINDS.includes(kind)) return bad("Unknown test type");
    if (kind !== "cube" && req.user.role === "level1") return bad("Only the Engineer records internal and external tests", 403);
    if (!Buffer.isBuffer(req.body) || req.body.slice(0, 5).toString() !== "%PDF-") return bad("Choose a PDF file");
    const cast = pg.castSerials(state, t);
    const serials = [...new Set(String(req.query.serials || "").split(",").map(Number))].filter((s) => cast.has(s)).sort((a, b) => a - b);
    if (!serials.length) return bad("Select the pole(s) this report covers");
    state.testFiles = state.testFiles || [];
    const id = db.nextId(state.testFiles);
    const stored = `${id}-${Date.now()}.pdf`;
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, stored), req.body);
    state.testFiles.push({ id, stored, tenderId: t.id, tenderNumber: t.tenderNumber, siteId: t.siteId, kind, serials, name: safe(req.query.name), size: req.body.length, date: pg.todayStr(), uploadedBy: req.user.username });
    db.save();
    res.json(payload(state, req.user));
  });
  router.get("/files/:id", (req, res) => {
    const f = (db.load().testFiles || []).find((x) => x.id === Number(req.params.id));
    if (!f || !auth.canSite(req.user, f.siteId)) return res.status(404).json({ error: "File not found" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${f.name}"`);
    res.sendFile(path.join(DIR, path.basename(f.stored)));
  });
  router.delete("/files/:id", (req, res) => {
    const state = db.load();
    const f = (state.testFiles || []).find((x) => x.id === Number(req.params.id));
    if (!f) return res.status(404).json({ error: "File not found" });
    if (!(req.user.role === "admin" || (req.user.role === "level2" && f.kind !== "cube"))) return res.status(403).json({ error: "Ask the Admin to remove this file" });
    state.testFiles = state.testFiles.filter((x) => x.id !== f.id); // the PDF itself stays on disk
    db.save();
    res.json(payload(state, req.user));
  });

  // ---- Tender costs recorded by the site. Stored on the tender, apart from costing; the Admin reviews and
  // accepts them into costing with the normal "actual results" save. ----
  router.post("/tenders/:id/cost", (req, res) => {
    const { state, t } = tenderFor(req, res, req.params.id);
    if (!t) return;
    const bad = (m, code = 400) => res.status(code).json({ error: m });
    const s = payload(state, req.user).tenders.find((x) => x.id === t.id);
    if (!s?.castingDone) return bad("Tender cost opens after the last pole of the tender is cast");
    const old = t.siteCost;
    if (req.user.role !== "admin" && ["submitted", "accepted"].includes(old?.status)) return bad("Already submitted. Ask the Admin to return it if something is wrong.", 403);
    const clean = (values, valid) => {
      const out = {};
      for (const [k, raw] of Object.entries(values || {})) {
        if (raw === "" || raw == null) continue;
        const n = Number(raw);
        if (!valid(k) || !Number.isFinite(n) || n < 0) return null;
        out[k] = n;
      }
      return out;
    };
    const material = clean(req.body.material, (k) => k === "concrete_m3" || state.materials.some((m) => m.id === k));
    const labor = clean(req.body.labor, (k) => te.LABOR_KEYS.includes(k));
    const pettyCash = clean(req.body.pettyCash, (k) => k === "total");
    if (!material || !labor || !pettyCash) return bad("Amounts must be valid numbers (0 or more)");
    const submit = !!req.body.submit;
    if (submit && !Object.keys({ ...material, ...labor, ...pettyCash }).length) return bad("Enter the cost figures before submitting");
    const now = pg.todayStr();
    t.siteCost = { material, labor, pettyCash, note: String(req.body.note || "").slice(0, 500), status: submit ? "submitted" : "draft", savedBy: req.user.username, savedOn: now, ...(submit ? { submittedBy: req.user.username, submittedOn: now } : {}), returnNote: submit ? "" : old?.returnNote || "" };
    db.save();
    res.json(payload(state, req.user));
  });
  router.post("/tenders/:id/cost/status", auth.requireRole("admin"), (req, res) => {
    const { state, t } = tenderFor(req, res, req.params.id);
    if (!t) return;
    const status = req.body?.status;
    if (!t.siteCost || !["returned", "accepted"].includes(status)) return res.status(400).json({ error: "Nothing to update" });
    t.siteCost = { ...t.siteCost, status, returnNote: status === "returned" ? String(req.body.note || "") : "", reviewedOn: pg.todayStr() };
    db.save();
    res.json(payload(state, req.user));
  });

  // Everything about one tender's manufacture and tests, as a ZIP (CSV files open in Excel). No cost figures,
  // except for the Admin, who also gets the stored tender record.
  router.get("/tenders/:id/archive-backup", (req, res) => {
    const { state, t } = tenderFor(req, res, req.params.id);
    if (!t) return;
    const today = pg.todayStr();
    const s = payload(state, req.user).tenders.find((x) => x.id === t.id);
    const logs = (state.dailyLogs || []).filter((l) => l.tenderId === t.id).sort((a, b) => a.date.localeCompare(b.date));
    const beds = Object.fromEntries((state.beds || []).map((b) => [b.id, b.ref]));
    const releases = (state.bedReleases || []).map((r) => ({ ...r, poles: r.poles.filter((p) => p.tenderId === t.id) })).filter((r) => r.poles.length);
    const files = (state.testFiles || []).filter((f) => f.tenderId === t.id && f.tenderNumber === t.tenderNumber);
    const pr = s.progress, ext = pr.externalTest, del = pr.delivery;
    const reason = (l) => (l.reason === "other" ? l.reasonNote : pg.REASONS.find((r) => r.id === l.reason)?.label || "");
    const out = [
      { name: "1 Tender summary.csv", data: csv(["Item", "Value"], [["Company", "SENAKA BUILDERS (PVT) LTD"], ["Tender", s.tenderNumber], ["Site", s.siteName], ["Pole type", s.productName], ["Serials", `${s.serialFrom}-${s.serialTo}`], ["Tender qty", s.qty], ["Poles cast", s.cast], ["First cast", s.firstCast], ["Last cast", s.lastCast], ["Last pole matured", s.maturityDate], ["External test", ext ? `${ext.result} on ${ext.date}, pole ${ext.serial}` : ""], ["Delivered on", del?.date], ["Poles delivered", del ? s.deliverable : ""], ["Delivery note", del?.note], ["Delivery marked by", del?.by], ["Backup date", today], ["Backup by", req.user.username]]) },
      { name: "2 Casting logs.csv", data: csv(["Date", "Status", "Poles", "Serials", "Places", "Reason", "Entered by"], logs.map((l) => [l.date, l.opening ? "opening position" : l.status, (l.serials || []).length, (l.serials || []).join(" "), (l.placements || []).map((p) => `${p.serial}=${beds[p.bedId]} ${p.line}${p.slot}`).join(" "), l.status === "none" ? reason(l) : "", l.enteredBy])) },
      { name: "3 Poles.csv", data: csv(["Serial", "Cast on", "Where", "Released on", "From", "Authority by", "Released by", "Cube results (N/mm2 @ age, test date)", "Strength", "Status"], s.poles.map((p) => { const at = s.places[p.serial] || {}; return [p.serial, p.castDate, at.loc, at.releasedOn, at.from, at.approvedBy, at.releasedBy, p.tests.map((x) => `${x.mpa} @ ${x.ageAtTest}d (${x.date})`).join("; "), p.strength, p.status.label]; })) },
      { name: "4 Internal tests.csv", data: csv(["Date", "Pole", "Strength", "Result", "Comment", "By"], pr.internalTests.map((x) => [x.date, x.serial, x.strength, x.result, x.note, x.by])) },
      { name: "5 External test.csv", data: csv(["Date", "Pole", "Strength", "Result", "Client", "Comment", "By"], ext ? [[ext.date, ext.serial, ext.strength, ext.result, ext.client, ext.note, ext.by]] : []) },
      { name: "6 Line releases.csv", data: csv(["Released on", "Bed", "Line", "Poles", "Authority by", "Released by", "Note"], releases.map((r) => [r.date, r.bedRef, r.line, r.poles.map((p) => p.serial).join(" "), r.approvedBy, r.releasedBy, [r.warning, r.note].filter(Boolean).join(" ")])) },
      { name: "7 Report files.csv", data: csv(["File", "Type", "Poles", "Uploaded on", "By"], files.map((f) => [`${f.id} ${f.name}`, f.kind, f.serials.join(" "), f.date, f.uploadedBy])) },
      { name: "8 Site cost record.csv", data: csv(["Group", "Item", "Value"], t.siteCost ? [...["material", "labor", "pettyCash"].flatMap((g) => Object.entries(t.siteCost[g] || {}).map(([k, v]) => [g, state.materials.find((m) => m.id === k)?.name || k, v])), ["status", t.siteCost.status, t.siteCost.submittedBy || t.siteCost.savedBy], ["note", t.siteCost.note, ""]] : []) },
      { name: "9 Dispatch loads.csv", data: csv(["Load", "Date", "Vehicle", "Poles", "Serials", "Dispatch note", "Remarks", "By"], (pr.loads || []).map((l) => [l.no, l.date, l.vehicleNo, l.serials.length, l.serials.join(" "), l.dispatchNo, l.note, l.by])) },
      { name: "full-record.json", data: JSON.stringify({ createdAt: new Date().toISOString(), tender: s, dailyLogs: logs, releases, files, ...(req.user.role === "admin" ? { storedTender: t, tenderEntries: (state.tenderEntries || []).filter((e) => e.tenderId === t.id) } : {}) }, null, 2) },
    ];
    // Quality compliance documents (stored once, Quality Documents page): current versions marked "include in backups"
    const q = qdocs.backupEntries(state);
    if (q.files.length) {
      out.push({ name: "10 Quality documents.csv", data: csv(["Category", "Document", "Version", "Valid until", "Uploaded on", "Note"], q.cur.map((d) => [d.category, d.title, d.version, d.validTo, d.uploadedOn, d.note])) });
      out.push(...q.files);
    }
    for (const f of files) { const p = path.join(DIR, path.basename(f.stored)); if (fs.existsSync(p)) out.push({ name: `reports/${f.kind}/${f.id} ${f.name.replace(/\.pdf$/i, "")}.pdf`, data: fs.readFileSync(p) }); }
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="Backup_${safe(t.tenderNumber).replace(/ /g, "_")}_${today}.zip"`);
    res.send(zip(out));
  });

  // Archive = hide a delivered tender from the daily screens. Nothing is deleted; costing is not touched.
  router.post("/tenders/:id/archive", auth.requireRole("admin"), (req, res) => {
    const { state, t } = tenderFor(req, res, req.params.id);
    if (!t) return;
    if (req.body?.archived && !t.progress?.delivery) return res.status(400).json({ error: "Only a delivered tender can be archived" });
    t.progress = { cubes: [], ...pg.emptyProgress(), ...(t.progress || {}), archivedAt: req.body?.archived ? new Date().toISOString() : null };
    db.save();
    res.json(payload(state, req.user));
  });
  return router;
};
