const express = require("express");
const db = require("../db");
const engine = require("../lib/costEngine");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const month = state.months.find((m) => m.id === monthId);
  if (!month) return res.status(404).json({ error: "Month not found" });
  res.json({ month, ...engine.computeMonthSummary(state, monthId) });
});

// Full per-(site, product) unit cost breakdown - the detail behind computeMonthSummary.
router.get("/:monthId/breakdown", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const month = state.months.find((m) => m.id === monthId);
  if (!month) return res.status(404).json({ error: "Month not found" });
  res.json({ month, ...engine.productCostBreakdown(state, monthId) });
});

router.get("/:monthId/reports/production", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.productionReport(state, monthId));
});

router.get("/:monthId/reports/petty-cash", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.pettyCashReport(state, monthId));
});

router.get("/:monthId/reports/salaries", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.salaryReport(state, monthId));
});

router.get("/:monthId/reports/utility", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.utilityReport(state, monthId));
});

router.get("/:monthId/reports/material-consumption", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(engine.materialConsumptionReport(state, monthId));
});

router.get("/:monthId/reports/ho-summary", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const summary = engine.computeMonthSummary(state, monthId);
  res.json({ hoPool: summary.hoPool, hoTotal: summary.hoTotal, apportionment: summary.siteRows.map((r) => ({
    siteId: r.siteId, siteName: r.siteName, volume: r.volume, share: r.hoApportionmentShare, amount: r.hoApportionment,
  })) });
});

module.exports = router;
