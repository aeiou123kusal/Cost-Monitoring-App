const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.pettyCash.filter((r) => r.monthId === monthId));
});

// Bulk upsert: body = [{ locationId, categoryId, amount, note }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    let row = state.pettyCash.find(
      (r) => r.monthId === monthId && r.locationId === u.locationId && r.categoryId === u.categoryId
    );
    const amount = Math.max(0, Number(u.amount) || 0);
    if (row) {
      row.amount = amount;
      row.note = u.note ?? row.note ?? "";
    } else {
      state.pettyCash.push({
        id: db.nextId(state.pettyCash),
        monthId,
        locationId: u.locationId,
        categoryId: u.categoryId,
        amount,
        note: u.note || "",
      });
    }
  }
  db.save();
  res.json(state.pettyCash.filter((r) => r.monthId === monthId));
});

module.exports = router;
