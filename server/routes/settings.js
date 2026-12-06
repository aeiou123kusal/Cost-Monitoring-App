const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const state = db.load();
  res.json({
    materialUomConversions: state.materialUomConversions,
  });
});

// Body: { materialId: { UOM: factor, ... }, ... } - full replace for one material's row.
router.put("/uom-conversions/:materialId", (req, res) => {
  const state = db.load();
  const { materialId } = req.params;
  const conversions = req.body;
  if (typeof conversions !== "object" || conversions === null) {
    return res.status(400).json({ error: "Expected an object of { uom: factor }" });
  }
  const cleaned = {};
  for (const [uom, factor] of Object.entries(conversions)) {
    const n = Number(factor);
    if (n > 0) cleaned[uom] = n;
  }
  state.materialUomConversions[materialId] = cleaned;
  db.save();
  res.json(state.materialUomConversions);
});

module.exports = router;
