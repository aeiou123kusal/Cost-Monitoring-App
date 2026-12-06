const express = require("express");
const db = require("../db");
const seed = require("../data/seed");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const rows = state.materialPrices.filter((p) => p.monthId === monthId);
  res.json(rows);
});

// Bulk upsert: body = [{ siteId, materialId, price }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    let row = state.materialPrices.find(
      (p) => p.monthId === monthId && p.siteId === u.siteId && p.materialId === u.materialId
    );
    if (row) {
      row.price = Number(u.price) || 0;
    } else {
      state.materialPrices.push({
        id: db.nextId(state.materialPrices),
        monthId,
        siteId: u.siteId,
        materialId: u.materialId,
        price: Number(u.price) || 0,
      });
    }
  }
  db.save();
  res.json(state.materialPrices.filter((p) => p.monthId === monthId));
});

router.post("/:monthId/reset-defaults", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  for (const site of state.sites) {
    for (const material of state.materials) {
      // A suppliedFrom site (e.g. Embilipitiya) has no price of its own for the
      // concrete-mix ingredients to reset - those always derive from the supplying
      // site. Reinforcement steel and mould oil reset as normal (2026-09-11 correction).
      if (site.suppliedFrom && material.concreteMix) continue;
      const price = seed.DEFAULT_MATERIAL_PRICES[site.id]?.[material.id] ?? 0;
      let row = state.materialPrices.find(
        (p) => p.monthId === monthId && p.siteId === site.id && p.materialId === material.id
      );
      if (row) row.price = price;
      else
        state.materialPrices.push({
          id: db.nextId(state.materialPrices),
          monthId,
          siteId: site.id,
          materialId: material.id,
          price,
        });
    }
  }
  db.save();
  res.json(state.materialPrices.filter((p) => p.monthId === monthId));
});

module.exports = router;
