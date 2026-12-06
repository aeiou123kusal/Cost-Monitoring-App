const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.production.filter((r) => r.monthId === monthId));
});

// Bulk upsert: body = [{ siteId, productId, qty }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    let row = state.production.find(
      (r) => r.monthId === monthId && r.siteId === u.siteId && r.productId === u.productId
    );
    const qty = Math.max(0, Number(u.qty) || 0);
    if (row) row.qty = qty;
    else state.production.push({ id: db.nextId(state.production), monthId, siteId: u.siteId, productId: u.productId, qty });
  }
  db.save();
  res.json(state.production.filter((r) => r.monthId === monthId));
});

module.exports = router;
