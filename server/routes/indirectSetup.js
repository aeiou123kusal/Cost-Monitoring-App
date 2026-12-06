// Simplified indirect set-up (2026-12-01): Site Indirect Expenses, Head Office Common Expenses
// and the Settings (working days, effective days, absorption rates). See lib/indirectModel.js.
const express = require("express");
const db = require("../db");
const seed = require("../data/seed");
const im = require("../lib/indirectModel");
const stdOverhead = require("../lib/stdOverhead");

const router = express.Router();
const num = (v) => Math.max(0, Number(v) || 0);

function payload(state) {
  const set = im.settings(state);
  const hoShare = {};
  const siteTotals = {};
  for (const s of state.sites) {
    const h = im.hoShareByLine(state, s.id);
    hoShare[s.id] = { common: h.common, finance: h.finance, rate: h.rate * 100 };
    const own = im.siteByLine(state, s.id);
    siteTotals[s.id] = { monthly: Object.values(own.month).reduce((a, b) => a + b, 0), perTender: Object.values(own.tender).reduce((a, b) => a + b, 0) };
  }
  return {
    settings: set,
    sites: state.sites.map((s) => ({ id: s.id, name: s.name })),
    siteLines: im.SITE_LINES.map((l) => ({ key: l.key, label: l.label })),
    hoLines: im.HO_LINES,
    hoCommon: (state.hoCommon || []).map((it) => ({ ...it, amount: im.itemAmount(it), hasBreakdown: !!(it.breakdown && it.breakdown.length) })),
    siteIndirect: (state.siteIndirect || []).map((it) => ({ ...it, amount: im.itemAmount(it), hasBreakdown: !!(it.breakdown && it.breakdown.length) })),
    totals: im.hoTotals(state),
    hoShare,
    siteTotals,
  };
}

function cleanBreakdown(list) {
  if (!Array.isArray(list)) return [];
  let id = 1;
  return list
    .map((b) => ({ label: String(b.label || "").trim(), accountNo: String(b.accountNo || "").trim(), amount: num(b.amount) }))
    .filter((b) => b.label || b.accountNo || b.amount)
    .map((b) => ({ id: id++, ...b }));
}

router.get("/", (req, res) => res.json(payload(db.load())));

router.put("/settings", (req, res) => {
  const state = db.load();
  const b = req.body || {};
  const cur = im.settings(state);
  const next = {
    workingDays: num(b.workingDays) || cur.workingDays,
    effectiveDays: num(b.effectiveDays) || cur.effectiveDays,
    effectiveReduction: b.effectiveReduction === undefined ? cur.effectiveReduction : num(b.effectiveReduction),
    stdTenderQty: num(b.stdTenderQty) || cur.stdTenderQty,
    absorption: { ...cur.absorption },
    history: [...cur.history],
  };
  if (next.effectiveDays > next.workingDays) return res.status(400).json({ error: "Effective working days cannot be more than working days in the month" });
  const changes = [];
  for (const s of state.sites) {
    if (b.absorption && b.absorption[s.id] !== undefined) {
      const v = Number(b.absorption[s.id]);
      if (!(v >= 0 && v <= 100)) return res.status(400).json({ error: `Absorption rate for ${s.name} must be between 0 and 100` });
      const from = cur.absorption[s.id] === undefined ? 20 : Number(cur.absorption[s.id]);
      if (v !== from) changes.push({ siteId: s.id, siteName: s.name, from, to: v });
      next.absorption[s.id] = v;
    }
  }
  const reason = String(b.reason || "").trim();
  if (changes.length && reason.length < 5) return res.status(400).json({ error: "Give the reason for changing an absorption rate (it is kept on record)" });
  const at = new Date().toISOString();
  for (const c of changes) next.history.push({ at, ...c, reason });
  state.indirectSettings = next;
  db.save();
  res.json(payload(state));
});

function saveHo(req, res, existing) {
  const state = db.load();
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) return res.status(400).json({ error: "Enter a name for the expense" });
  if (!im.HO_LINES.some((l) => l.key === b.line)) return res.status(400).json({ error: "Choose the cost line this expense belongs to" });
  const it = existing || { id: db.nextId(state.hoCommon) };
  it.name = name;
  it.line = b.line;
  it.group = b.line === "financeCost" || b.group === "finance" ? "finance" : "common";
  if (it.group === "finance") it.line = "financeCost";
  it.breakdown = cleanBreakdown(b.breakdown);
  it.amount = it.breakdown.length ? it.breakdown.reduce((a, x) => a + x.amount, 0) : num(b.amount);
  if (!existing) state.hoCommon.push(it);
  db.save();
  res.json(payload(state));
}
router.post("/ho-common", (req, res) => saveHo(req, res, null));
router.put("/ho-common/:id", (req, res) => {
  const it = db.load().hoCommon.find((x) => x.id === Number(req.params.id));
  if (!it) return res.status(404).json({ error: "Expense not found" });
  saveHo(req, res, it);
});
router.delete("/ho-common/:id", (req, res) => {
  const state = db.load();
  state.hoCommon = state.hoCommon.filter((x) => x.id !== Number(req.params.id));
  db.save();
  res.json(payload(state));
});

function saveSite(req, res, existing) {
  const state = db.load();
  const b = req.body || {};
  if (!state.sites.some((s) => s.id === b.siteId)) return res.status(400).json({ error: "Select the site" });
  if (!im.SITE_LINES.some((l) => l.key === b.line)) return res.status(400).json({ error: "Select the type of expense" });
  const it = existing || { id: db.nextId(state.siteIndirect) };
  it.siteId = b.siteId;
  it.line = b.line;
  it.description = String(b.description || "").trim() || im.SITE_LINES.find((l) => l.key === b.line).label;
  it.basis = b.basis === "tender" ? "tender" : "month";
  it.breakdown = cleanBreakdown(b.breakdown);
  it.amount = it.breakdown.length ? it.breakdown.reduce((a, x) => a + x.amount, 0) : num(b.amount);
  if (!existing) state.siteIndirect.push(it);
  db.save();
  res.json(payload(state));
}
router.post("/site-indirect", (req, res) => saveSite(req, res, null));
router.put("/site-indirect/:id", (req, res) => {
  const it = db.load().siteIndirect.find((x) => x.id === Number(req.params.id));
  if (!it) return res.status(404).json({ error: "Expense not found" });
  saveSite(req, res, it);
});
router.delete("/site-indirect/:id", (req, res) => {
  const state = db.load();
  state.siteIndirect = state.siteIndirect.filter((x) => x.id !== Number(req.params.id));
  db.save();
  res.json(payload(state));
});

// Writes the std overhead per pole from these lists into the Std Overhead Rates (catalog / new tenders).
router.post("/apply", (req, res) => {
  const state = db.load();
  const n = stdOverhead.apply(state, db.nextId);
  db.save();
  res.json({ applied: n });
});

module.exports = router;
