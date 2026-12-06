const express = require("express");
const db = require("../db");
const te = require("../lib/tenderEngine");

const router = express.Router();

// Dashboard data: every tender's budget vs actual + progress (not month-scoped), and
// the one monthly site-wise figure that stays - poles produced by site and product in
// the selected month.
router.get("/:monthId", (req, res) => {
  const state = db.load();
  const monthId = Number(req.params.monthId);
  const month = state.months.find((m) => m.id === monthId);

  const tenders = te.tendersWithComputed(state).map((t) => ({
    id: t.id,
    tenderNumber: t.tenderNumber,
    productId: t.productId,
    productName: t.productName,
    siteName: t.siteName,
    qty: t.qty,
    daysToComplete: t.daysToComplete,
    monthLabel: t.monthLabel,
    perPole: t.perPole,
    actuals: t.actuals,
    allocation: t.allocation,
    summary: t.summary,
  }));

  res.json({
    month: month || null,
    tenders,
    siteProduction: month ? te.siteProductionForMonth(state, month.year, month.month) : null,
  });
});

module.exports = router;
