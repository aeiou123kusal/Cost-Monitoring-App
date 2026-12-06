// Prevailing production capacity of each site: average poles per day for each pole type.
// A blank / 0 value means the site has no capacity for that pole type. This page only
// HOLDS the information - the std Overhead Calculator (lib/stdOverhead.js) reads it.
const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const state = db.load();
  res.json({
    sites: state.sites.map((s) => ({ id: s.id, name: s.name })),
    products: state.products.filter((p) => !p.discontinued).map((p) => ({ id: p.id, name: p.name })),
    capacity: state.siteCapacity || {},
  });
});

// body = [{ siteId, productId, dailyAvg }]  (dailyAvg null / 0 = no capacity)
router.put("/", (req, res) => {
  const state = db.load();
  if (!Array.isArray(req.body)) return res.status(400).json({ error: "Expected an array" });
  state.siteCapacity = state.siteCapacity || {};
  for (const u of req.body) {
    if (!state.sites.some((s) => s.id === u.siteId) || !state.products.some((p) => p.id === u.productId)) {
      return res.status(400).json({ error: "Unknown site or pole type" });
    }
    const n = u.dailyAvg === null || u.dailyAvg === "" || u.dailyAvg === undefined ? 0 : Number(u.dailyAvg);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: "Enter a valid number of poles per day" });
    state.siteCapacity[u.siteId] = state.siteCapacity[u.siteId] || {};
    state.siteCapacity[u.siteId][u.productId] = n > 0 ? n : null;
  }
  db.save();
  res.json(state.siteCapacity);
});

module.exports = router;
