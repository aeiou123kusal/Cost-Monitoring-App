const express = require("express");
const db = require("../db");
const te = require("../lib/tenderEngine");

const router = express.Router();

// Dated actual records for a tender: production, material consumed, labour, machine
// cost and petty cash. See lib/tenderEngine.js for the entry shape.

router.get("/", (req, res) => {
  const state = db.load();
  const tenderId = req.query.tenderId ? Number(req.query.tenderId) : null;
  const rows = state.tenderEntries
    .filter((e) => (tenderId ? e.tenderId === tenderId : true))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  res.json(rows);
});

router.post("/", (req, res) => {
  const state = db.load();
  const { type, key, date } = req.body;
  const tenderId = Number(req.body.tenderId);
  const amount = Number(req.body.amount);
  const note = req.body.note ? String(req.body.note).trim() : "";

  const tender = state.tenders.find((t) => t.id === tenderId);
  if (!tender) return res.status(400).json({ error: "Select a valid tender" });
  if (!te.ENTRY_TYPES.includes(type)) return res.status(400).json({ error: "Unknown entry type" });
  if (!te.isValidDate(date)) return res.status(400).json({ error: "Enter a valid date" });
  if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Enter a valid amount" });

  if (type === "production") {
    if (!(amount > 0)) return res.status(400).json({ error: "Enter the number of poles produced" });
    if (!Number.isInteger(amount)) return res.status(400).json({ error: "Poles produced must be a whole number" });
  } else if (!(amount > 0)) {
    return res.status(400).json({ error: "Enter an amount greater than zero" });
  }

  let entryKey = key;
  if (type === "production") entryKey = "poles";
  else if (type === "material" && !state.materials.some((m) => m.id === key)) return res.status(400).json({ error: "Select a material" });
  else if (type === "labor" && !te.LABOR_KEYS.includes(key)) return res.status(400).json({ error: "Select a labour cost type" });
  else if (type === "machine" && !te.MACHINE_KEYS.includes(key)) return res.status(400).json({ error: "Select a machine cost type" });
  else if (type === "pettyCash") entryKey = "total";

  // One production figure per tender per day - saving again for the same date replaces it
  // (so a casting day can never be double counted).
  if (type === "production") {
    const existing = state.tenderEntries.find((e) => e.tenderId === tenderId && e.type === "production" && e.date === date);
    if (existing) {
      existing.amount = amount;
      if (note) existing.note = note;
      db.save();
      return res.json(existing);
    }
  }

  const entry = {
    id: db.nextId(state.tenderEntries),
    tenderId,
    type,
    key: entryKey,
    amount,
    date,
    note,
    createdAt: new Date().toISOString(),
  };
  state.tenderEntries.push(entry);
  db.save();
  res.status(201).json(entry);
});

router.delete("/:id", (req, res) => {
  const state = db.load();
  const id = Number(req.params.id);
  const idx = state.tenderEntries.findIndex((e) => e.id === id);
  if (idx === -1) return res.status(404).json({ error: "Entry not found" });
  state.tenderEntries.splice(idx, 1);
  db.save();
  res.json({ ok: true });
});

module.exports = router;
