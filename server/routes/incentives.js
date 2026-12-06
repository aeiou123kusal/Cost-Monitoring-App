const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.incentiveRates.filter((r) => r.monthId === monthId));
});

// Bulk upsert: body = [{ productId, rate }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    let row = state.incentiveRates.find((r) => r.monthId === monthId && r.productId === u.productId);
    if (row) row.rate = Number(u.rate) || 0;
    else
      state.incentiveRates.push({
        id: db.nextId(state.incentiveRates),
        monthId,
        productId: u.productId,
        rate: Number(u.rate) || 0,
      });
  }
  db.save();
  res.json(state.incentiveRates.filter((r) => r.monthId === monthId));
});

module.exports = router;
