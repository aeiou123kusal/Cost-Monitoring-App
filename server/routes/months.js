const express = require("express");
const db = require("../db");
const seed = require("../data/seed");

const router = express.Router();

router.get("/", (req, res) => {
  const state = db.load();
  const months = [...state.months].sort((a, b) => (a.year - b.year) || (a.month - b.month));
  res.json(months);
});

router.post("/", (req, res) => {
  const state = db.load();
  const { year, month } = req.body;
  if (!year || !month) return res.status(400).json({ error: "year and month are required" });

  const existing = state.months.find((m) => m.year === Number(year) && m.month === Number(month));
  if (existing) return res.status(409).json({ error: "This month already exists", month: existing });

  const label = new Date(Number(year), Number(month) - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
  const id = db.nextId(state.months);
  const newMonth = { id, year: Number(year), month: Number(month), label, createdAt: new Date().toISOString() };
  state.months.push(newMonth);

  // Find the most recent prior month (by year/month) to copy forward prices & incentive rates.
  const priorMonths = state.months
    .filter((m) => m.id !== id)
    .sort((a, b) => (b.year - a.year) || (b.month - a.month));
  const prior = priorMonths[0];

  for (const site of state.sites) {
    for (const material of state.materials) {
      // A site supplied from elsewhere (e.g. Embilipitiya from Kanabandi Ara) has no
      // price of its own for the actual concrete-mix ingredients - those are always
      // derived from the supplying site's price (see costEngine.js's getMaterialPrice),
      // so no row is created for that combination. Reinforcement steel and mould oil
      // are unaffected and still get their own row as normal (2026-09-11 correction).
      if (site.suppliedFrom && material.concreteMix) continue;
      let price = seed.DEFAULT_MATERIAL_PRICES[site.id]?.[material.id] ?? 0;
      if (prior) {
        const priorRow = state.materialPrices.find(
          (p) => p.monthId === prior.id && p.siteId === site.id && p.materialId === material.id
        );
        if (priorRow) price = priorRow.price;
      }
      state.materialPrices.push({
        id: db.nextId(state.materialPrices),
        monthId: id,
        siteId: site.id,
        materialId: material.id,
        price,
      });
    }
  }

  // Transport cost settings for sites with no batching plant of their own - carried
  // forward from the prior month (so an edited fuel price persists month to month
  // until changed again), or from the seed defaults for the very first month.
  for (const site of state.sites) {
    if (!site.suppliedFrom) continue;
    let settings = seed.DEFAULT_TRANSPORT_SETTINGS[site.id];
    if (prior) {
      const priorRow = state.transportSettings.find((t) => t.monthId === prior.id && t.siteId === site.id);
      if (priorRow) {
        const { distanceKm, fuelEfficiencyKmPerL, fuelPriceRsPerL, truckCapacityM3 } = priorRow;
        settings = { distanceKm, fuelEfficiencyKmPerL, fuelPriceRsPerL, truckCapacityM3 };
      }
    }
    if (settings) {
      state.transportSettings.push({ id: db.nextId(state.transportSettings), monthId: id, siteId: site.id, ...settings });
    }
  }

  for (const product of state.products) {
    let rate = product.incentiveRate;
    if (prior) {
      const priorRow = state.incentiveRates.find((r) => r.monthId === prior.id && r.productId === product.id);
      if (priorRow) rate = priorRow.rate;
    }
    state.incentiveRates.push({ id: db.nextId(state.incentiveRates), monthId: id, productId: product.id, rate });
  }

  db.save();
  res.status(201).json(newMonth);
});

router.delete("/:id", (req, res) => {
  const state = db.load();
  const id = Number(req.params.id);
  const idx = state.months.findIndex((m) => m.id === id);
  if (idx === -1) return res.status(404).json({ error: "Month not found" });

  // Tenders are priced at a month's material prices, and tender production recorded in
  // a month is charged that month's utilities/salaries - deleting it would silently
  // zero those costs, so it is blocked while either exists (2026-11-25).
  const m = state.months[idx];
  if (state.tenders.some((t) => t.monthId === id)) {
    return res.status(400).json({ error: "A tender budget is priced at this month, so it cannot be deleted." });
  }
  const prefix = `${m.year}-${String(m.month).padStart(2, "0")}-`;
  if (state.tenders.some((t) => (t.castStart || "").startsWith(prefix) || (t.castEnd || "").startsWith(prefix))) {
    return res.status(400).json({ error: "A tender's casting period falls in this month, so it cannot be deleted." });
  }

  state.months.splice(idx, 1);
  for (const key of [
    "materialPrices", "incentiveRates", "production", "pettyCash",
    "salaries", "utility", "transportSettings",
  ]) {
    state[key] = state[key].filter((r) => r.monthId !== id);
  }
  db.save();
  res.json({ ok: true });
});

module.exports = router;
