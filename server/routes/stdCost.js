const express = require("express");
const db = require("../db");
const engine = require("../lib/costEngine");
const seed = require("../data/seed");
const stdOverhead = require("../lib/stdOverhead");

const router = express.Router();

router.get("/reference", (req, res) => {
  const state = db.load();
  res.json({
    laborRates: state.stdLaborRates,
    machineRates: state.stdMachineRates,
    overheadRates: state.stdOverheadRates,
    overheadLines: seed.STD_OVERHEAD_LINES,
    manualMixingSiteIds: seed.MANUAL_MIXING_SITE_IDS,
    drawings: seed.REINFORCEMENT_DRAWINGS,
  });
});

// Bulk upsert: body = [{ productId, bending, binding, concreting, mixing }]
router.put("/labor-rates", (req, res) => {
  const state = db.load();
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });
  for (const u of updates) {
    let row = state.stdLaborRates.find((r) => r.productId === u.productId);
    const patch = {
      bending: Math.max(0, Number(u.bending) || 0),
      binding: Math.max(0, Number(u.binding) || 0),
      concreting: Math.max(0, Number(u.concreting) || 0),
      mixing: Math.max(0, Number(u.mixing) || 0),
    };
    if (row) Object.assign(row, patch);
    else state.stdLaborRates.push({ id: db.nextId(state.stdLaborRates), productId: u.productId, ...patch });
  }
  db.save();
  res.json(state.stdLaborRates);
});

// Bulk upsert: body = [{ productId, lineReleasing, loading, unloading }]
router.put("/machine-rates", (req, res) => {
  const state = db.load();
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });
  for (const u of updates) {
    let row = state.stdMachineRates.find((r) => r.productId === u.productId);
    const patch = {
      lineReleasing: Math.max(0, Number(u.lineReleasing) || 0),
      loading: Math.max(0, Number(u.loading) || 0),
      unloading: Math.max(0, Number(u.unloading) || 0),
    };
    if (row) Object.assign(row, patch);
    else state.stdMachineRates.push({ id: db.nextId(state.stdMachineRates), productId: u.productId, ...patch });
  }
  db.save();
  res.json(state.stdMachineRates);
});

// Bulk upsert: body = [{ siteId, productId, lines: { staffSalaries, drivers, ... } }]
// The overhead per pole is the sum of its lines (seed.STD_OVERHEAD_LINES).
router.put("/overhead-rates", (req, res) => {
  const state = db.load();
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });
  for (const u of updates) {
    const lines = {};
    for (const l of seed.STD_OVERHEAD_LINES) lines[l.key] = Math.max(0, Number(u.lines?.[l.key]) || 0);
    const amount = Object.values(lines).reduce((a, b) => a + b, 0);
    let row = state.stdOverheadRates.find((r) => r.siteId === u.siteId && r.productId === u.productId);
    if (row) { row.lines = lines; row.amount = amount; }
    else state.stdOverheadRates.push({ id: db.nextId(state.stdOverheadRates), siteId: u.siteId, productId: u.productId, amount, lines });
  }
  db.save();
  res.json(state.stdOverheadRates);
});

// Std overhead calculator (Costing Excel basis): monthly costs -> std overhead per pole.
router.get("/overhead-inputs", (req, res) => {
  const state = db.load();
  res.json({ settings: require("../lib/indirectModel").settings(state), capacity: state.siteCapacity || {}, lines: seed.STD_OVERHEAD_LINES, preview: stdOverhead.calc(state) });
});

// Writes the calculated figures into the std overhead rates (Std Cost Rates / Catalog / new tenders).
router.post("/overhead-inputs/apply", (req, res) => {
  const state = db.load();
  const n = stdOverhead.apply(state, db.nextId);
  db.save();
  res.json({ applied: n });
});

router.get("/:monthId/catalog", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.stdCostCatalog(state, monthId));
});

router.get("/:monthId/compare", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.stdVsActualComparison(state, monthId));
});

// Reinforcement requirement for one product: Kg quantities (the standard unit for
// these 3 materials as of 2026-11-05 - was Meter), plus Rods for Tor Bar/MS Rods
// derived from the live materialUomConversions Rods factor (Kg per rod), and whether
// a bar-bending-schedule drawing exists. Meters/Feet dropped entirely per user request
// (2026-11-05) - no longer used anywhere in calculations.
router.get("/reinforcement/:productId", (req, res) => {
  const state = db.load();
  const { productId } = req.params;
  const product = state.products.find((p) => p.id === productId);
  if (!product) return res.status(404).json({ error: "Product not found" });

  const items = ["hts", "tor_bar", "ms_rods"].map((materialId) => {
    const material = state.materials.find((m) => m.id === materialId);
    const kg = product.materials[materialId] || 0;
    const rodsFactor = state.materialUomConversions[materialId]?.Rods;
    return {
      materialId,
      materialName: material ? material.name : materialId,
      kg: engine.round2(kg),
      rods: rodsFactor ? engine.round2(kg / rodsFactor) : null,
    };
  });

  const drawingFile = seed.REINFORCEMENT_DRAWINGS[productId];
  res.json({
    productId: product.id,
    productName: product.name,
    items,
    hasDrawing: !!drawingFile,
    drawingUrl: drawingFile ? `/reinforcement-drawings/${drawingFile}` : null,
  });
});

module.exports = router;
