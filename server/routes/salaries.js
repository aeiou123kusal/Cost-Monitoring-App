const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.salaries.filter((r) => r.monthId === monthId));
});

// Bulk upsert: body = [{ locationId, categoryId, amount }]
router.put("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    const category = state.salaryCategories.find((c) => c.id === u.categoryId);
    if (!category || !category.applicable[u.locationId]) continue; // ignore NA cells

    let row = state.salaries.find(
      (r) => r.monthId === monthId && r.locationId === u.locationId && r.categoryId === u.categoryId
    );
    const amount = Math.max(0, Number(u.amount) || 0);
    if (row) row.amount = amount;
    else
      state.salaries.push({
        id: db.nextId(state.salaries),
        monthId,
        locationId: u.locationId,
        categoryId: u.categoryId,
        amount,
      });
  }
  db.save();
  res.json(state.salaries.filter((r) => r.monthId === monthId));
});

module.exports = router;
