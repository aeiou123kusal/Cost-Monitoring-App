const express = require("express");
const db = require("../db");

const router = express.Router();

// Utility Charges: entered per individual utility account/bill (electricity, water,
// telephone - each with its own account number and location), not as one lump sum per
// location (changed 2026-09-09). Which accounts exist is reference data
// (state.utilityAccounts, from seed.js); this route only stores the monthly amount
// entered against each account.
router.get("/utility/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  res.json(state.utility.filter((row) => row.monthId === monthId));
});

// Bulk upsert: body = [{ accountId, amount }]
router.put("/utility/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const updates = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: "Expected an array" });

  for (const u of updates) {
    const account = state.utilityAccounts.find((a) => a.id === u.accountId);
    if (!account) continue; // ignore unknown account ids
    let row = state.utility.find((x) => x.monthId === monthId && x.accountId === u.accountId);
    const amount = Math.max(0, Number(u.amount) || 0);
    if (row) row.amount = amount;
    else state.utility.push({ id: db.nextId(state.utility), monthId, accountId: u.accountId, amount });
  }
  db.save();
  res.json(state.utility.filter((row) => row.monthId === monthId));
});

// Transport & Handling, Interest on Material and Other Statutory Payments were all
// removed from costing entirely (2026-08-25/26) - none appear in the user's own cost
// sheet's model. See costEngine.js productCostBreakdown.

module.exports = router;
