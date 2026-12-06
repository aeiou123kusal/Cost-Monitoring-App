// Transport cost settings for a site with no batching plant of its own (e.g.
// Embilipitiya, supplied from Kanabandi Ara) - the 4 inputs behind the per-M3 transport
// surcharge costEngine.js folds into that site's Material Cost. One row per month per
// suppliedFrom site (db.js seeds/backfills these; see its comments for why this is
// per-month rather than one live global setting).
const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.transportSettings.filter((t) => t.monthId === monthId));
});

// Bulk upsert: body = [{ siteId, distanceKm, fuelEfficiencyKmPerL, fuelPriceRsPerL, truckCapacityM3 }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    const fields = {
      distanceKm: Number(u.distanceKm) || 0,
      fuelEfficiencyKmPerL: Number(u.fuelEfficiencyKmPerL) || 0,
      fuelPriceRsPerL: Number(u.fuelPriceRsPerL) || 0,
      truckCapacityM3: Number(u.truckCapacityM3) || 0,
      labourPerM3: Number(u.labourPerM3) || 0,
    };
    let row = state.transportSettings.find((t) => t.monthId === monthId && t.siteId === u.siteId);
    if (row) Object.assign(row, fields);
    else state.transportSettings.push({ id: db.nextId(state.transportSettings), monthId, siteId: u.siteId, ...fields });
  }
  db.save();
  res.json(state.transportSettings.filter((t) => t.monthId === monthId));
});

module.exports = router;
