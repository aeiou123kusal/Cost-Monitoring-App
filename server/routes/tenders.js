const stdOverheadLib = require("../lib/stdOverhead");
const express = require("express");
const db = require("../db");
const engine = require("../lib/costEngine");
const te = require("../lib/tenderEngine");

const router = express.Router();

// Tender Budgets (2026-09-23, revised 2026-09-24): a manually-entered planning tool -
// given a tender number, pole type, total quantity to be produced, the site it's
// allocated to and a target number of days to complete, this generates a printable
// std-cost budget (material requirement + cost by material, labor cost by category,
// machine cost, test pole charges, overhead) scaled up from the existing Std Cost
// Catalog figures for that one (site, product) at a chosen month's rates - reusing
// engine.computeStdCost exactly as-is, so nothing about how std cost is computed
// changes. The result is snapshotted onto the tender record at creation time (not
// recomputed live) so a budget already printed and handed to a site manager never
// silently drifts if material prices or std rates are edited afterwards.
//
// 2026-11-25: actuals are no longer typed in as one set of totals. They are built up
// from dated records (routes/tenderEntries.js) and computed in lib/tenderEngine.js;
// GET /api/tenders returns each tender with that computed `actuals` object in the same
// shape the Tender Budget PDF has always read, plus `allocation` and `summary`.

router.get("/", (req, res) => {
  const state = db.load();
  res.json(te.tendersWithComputed(state));
});

router.post("/", (req, res) => {
  const state = db.load();
  const { tenderNumber, productId, siteId, siteManager, siteAdmin, siteSupervisor, awardDate, siteAssignDate, provinceMark, serialFrom, serialTo, deliveryLocation } = req.body;
  const qty = Math.max(0, Math.floor(Number(req.body.qty) || 0));
  const monthId = Number(req.body.monthId);
  const daysToComplete = Math.max(0, Math.floor(Number(req.body.daysToComplete) || 0));

  if (!tenderNumber || !String(tenderNumber).trim()) {
    return res.status(400).json({ error: "Tender number is required" });
  }
  const product = state.products.find((p) => p.id === productId);
  if (!product) return res.status(400).json({ error: "Select a valid pole type" });
  const site = state.sites.find((s) => s.id === siteId);
  if (!site) return res.status(400).json({ error: "Select a valid manufacturing site" });
  if (!engine.siteCanMake(state, siteId, productId)) return res.status(400).json({ error: `${site.name} has no capacity for ${product.name} (see Site Capacity)` });
  const month = state.months.find((m) => m.id === monthId);
  if (!month) return res.status(400).json({ error: "Select a month to price the budget at" });
  if (!qty) return res.status(400).json({ error: "Enter the tender quantity" });

  const perPole = engine.computeStdCost(state, monthId, siteId, productId);
  // Per-tender items (site petty cash) are "per tender": once the std overhead has been applied
  // from the Site Indirect list, re-work those lines with THIS tender's quantity (amount / qty).
  const ohRow = state.stdOverheadRates.find((r) => r.siteId === siteId && r.productId === productId);
  if (ohRow && ohRow.pettyPerTender) {
    const adj = stdOverheadLib.tenderAdjust(state, siteId, qty);
    let diff = 0;
    const lines = { ...perPole.overheadLines };
    for (const [line, d] of Object.entries(adj)) { lines[line] = (lines[line] || 0) + d; diff += d; }
    perPole.overheadLines = lines;
    perPole.overhead += diff;
    perPole.total += diff;
  }
  const materialQty = {};
  for (const m of state.materials) materialQty[m.id] = product.materials[m.id] || 0;

  const tender = {
    id: db.nextId(state.tenders),
    tenderNumber: String(tenderNumber).trim(),
    productId,
    productName: product.name,
    siteId,
    siteName: site.name,
    qty,
    daysToComplete: daysToComplete || null,
    siteManager: siteManager ? String(siteManager).trim() : "",
    siteAdmin: siteAdmin ? String(siteAdmin).trim() : "",
    siteSupervisor: siteSupervisor ? String(siteSupervisor).trim() : "",
    awardDate: awardDate || null,
    siteAssignDate: siteAssignDate || null,
    provinceMark: provinceMark ? String(provinceMark).trim() : "",
    serialFrom: serialFrom ? String(serialFrom).trim() : "",
    serialTo: serialTo ? String(serialTo).trim() : "",
    deliveryLocation: deliveryLocation ? String(deliveryLocation).trim() : "",
    monthId,
    monthLabel: month.label,
    createdAt: new Date().toISOString(),
    // Full-precision snapshot, same shape as computeStdCost()'s return value - the PDF
    // multiplies every figure here by qty at render time, never recomputed from live data.
    perPole: {
      materialQty,
      materialCostByMaterial: perPole.material.byMaterial,
      overheadLines: perPole.overheadLines,
      overheadHoFraction: stdOverheadLib.hoFractions(state, siteId),
      materialTotal: perPole.material.total,
      transportCost: perPole.material.transportCost,
      labor: perPole.labor,
      machine: perPole.machine,
      testPoleCharges: perPole.testPoleCharges,
      overhead: perPole.overhead,
      total: perPole.total,
    },
    actuals: null, // derived from dated records - see lib/tenderEngine.js
  };
  state.tenders.push(tender);
  db.save();
  const computed = te.tendersWithComputed(state).find((t) => t.id === tender.id);
  res.json(computed);
});

// Enter (or correct) the actual results the site team reports for a tender: casting
// start / end dates, poles produced, material consumed, labour, machine and petty cash.
// Saving replaces everything previously recorded for the tender - the form always sends
// the full set, so a figure left blank is cleared.
router.put("/:id/records", (req, res) => {
  const state = db.load();
  const tender = state.tenders.find((t) => t.id === Number(req.params.id));
  if (!tender) return res.status(404).json({ error: "Tender not found" });

  if (tender.completedAt) return res.status(400).json({ error: "This tender is completed. Move it back to Ongoing Tenders to change its results." });
  const { castStart, castEnd } = req.body;
  const hasStart = !!castStart, hasEnd = !!castEnd;
  if (hasStart !== hasEnd) return res.status(400).json({ error: "Enter both the casting start date and end date" });
  if (hasStart) {
    if (!te.isValidDate(castStart) || !te.isValidDate(castEnd)) return res.status(400).json({ error: "Enter valid casting dates" });
    if (castEnd < castStart) return res.status(400).json({ error: "Casting end date cannot be before the start date" });
  }
  const poles = req.body.polesProduced === "" || req.body.polesProduced == null ? 0 : Number(req.body.polesProduced);
  if (!Number.isInteger(poles) || poles < 0) return res.status(400).json({ error: "Poles produced must be a whole number" });

  const groups = [
    ["material", req.body.material, (k) => k === "concrete_m3" || state.materials.some((m) => m.id === k)],
    ["labor", req.body.labor, (k) => te.LABOR_KEYS.includes(k)],
    ["machine", req.body.machine, (k) => te.MACHINE_KEYS.includes(k)],
    ["pettyCash", req.body.pettyCash, (k) => k === "total" || k === te.LEGACY_SITE_OVERHEAD_KEY || state.tenderPettyCategories.some((c) => c.id === k)],
  ];
  const rows = [];
  for (const [type, values, valid] of groups) {
    for (const [key, raw] of Object.entries(values || {})) {
      if (raw === "" || raw == null) continue;
      const amount = Number(raw);
      if (!valid(key)) return res.status(400).json({ error: `Unknown ${type} item: ${key}` });
      if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Amounts must be valid numbers" });
      if (amount > 0) rows.push({ type, key, amount });
    }
  }

  tender.castStart = hasStart ? castStart : null;
  tender.castEnd = hasEnd ? castEnd : null;
  tender.polesProduced = poles;
  tender.recordsUpdatedAt = new Date().toISOString();
  state.tenderEntries = state.tenderEntries.filter((e) => e.tenderId !== tender.id);
  for (const r of rows) {
    state.tenderEntries.push({
      id: db.nextId(state.tenderEntries),
      tenderId: tender.id,
      type: r.type,
      key: r.key,
      amount: r.amount,
      date: hasEnd ? castEnd : new Date().toISOString().slice(0, 10),
      note: "",
      createdAt: tender.recordsUpdatedAt,
    });
  }
  db.save();
  res.json(te.tendersWithComputed(state).find((t) => t.id === tender.id));
});

// Mark a tender completed (2026-11-29): it moves from Ongoing to Completed Tenders and its
// indirect costs keep following the Site Indirect / Head Office lists and the absorption rates
// (2026-12-01), so a completed tender changes when those are changed.
router.post("/:id/complete", (req, res) => {
  const state = db.load();
  const tender = state.tenders.find((t) => t.id === Number(req.params.id));
  if (!tender) return res.status(404).json({ error: "Tender not found" });
  if (tender.completedAt) return res.status(400).json({ error: "This tender is already completed" });
  const eff = te.withLiveBudget(state, tender); // casting dates come from the daily log when it has production days
  if (!te.isValidDate(eff.castStart) || !te.isValidDate(eff.castEnd)) {
    return res.status(400).json({ error: "Enter and save the casting start and end dates first" });
  }
  if (!(Number(tender.polesProduced) > 0)) return res.status(400).json({ error: "Enter and save the poles produced first" });
  tender.completedAt = new Date().toISOString();
  db.save();
  res.json(te.tendersWithComputed(state).find((t) => t.id === tender.id));
});

// Undo "completed": back to Ongoing Tenders, indirect costs are calculated live again.
router.post("/:id/reopen", (req, res) => {
  const state = db.load();
  const tender = state.tenders.find((t) => t.id === Number(req.params.id));
  if (!tender) return res.status(404).json({ error: "Tender not found" });
  delete tender.completedAt;
  delete tender.frozenAllocation;
  db.save();
  res.json(te.tendersWithComputed(state).find((t) => t.id === tender.id));
});

router.delete("/:id", (req, res) => {
  const state = db.load();
  const id = Number(req.params.id);
  const target = state.tenders.find((t) => t.id === id);
  if (target && target.completedAt) return res.status(400).json({ error: "A completed tender cannot be deleted. Move it back to Ongoing Tenders first." });
  state.tenders = state.tenders.filter((t) => t.id !== id);
  state.tenderEntries = state.tenderEntries.filter((e) => e.tenderId !== id);
  db.save();
  res.json({ ok: true });
});

module.exports = router;
