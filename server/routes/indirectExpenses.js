const express = require("express");
const db = require("../db");
const te = require("../lib/tenderEngine");
const seed = require("../data/seed");

const router = express.Router();

// Indirect expenses (Report 2). One list of every monthly cost that is not charged to a
// tender directly:
//   - the standing provisions already entered on the Salary / Utility / Head Office petty
//     cash pages (shown here read-only, edited on their own page), and
//   - the items kept in state.indirectExpenses (Finance Cost, HO security salaries and
//     any category the user adds): editable here, with a basis and description.
// Basis "site": a monthly amount per site, charged to that site's tenders by casting
//   period. Basis "common": one monthly amount shared EQUALLY between the sites, then
//   charged to the tenders by casting period.

const STANDING = -1;
const sum = (list, pred, fn) => list.filter(pred).reduce((a, r) => a + fn(r), 0);

function provisionRows(state) {
  const rows = [];
  const hoId = state.headOffice.id;
  const sites = state.sites;
  for (const cat of state.salaryCategories) {
    if (seed.DIRECT_LABOR_SALARY_CATEGORY_IDS.includes(cat.id) || te.TENDER_RECORDED_SALARY_CATEGORY_IDS.includes(cat.id)) continue;
    const label = cat.id === "staff_salaries" ? "Office Staff Salaries" : cat.name;
    const amt = (loc) => sum(state.salaries, (r) => r.monthId === STANDING && r.locationId === loc && r.categoryId === cat.id, (r) => r.amount || 0);
    if (cat.applicable[hoId] || cat.applicable.head_office) {
      rows.push({ id: `sal_ho_${cat.id}`, name: `${label} - HO`, basis: "common", amount: amt(hoId), amounts: {}, source: "Salary & Wage Provisions", link: "/salaries", editable: false });
    }
    if (sites.some((s) => cat.applicable[s.id])) {
      const amounts = {};
      for (const s of sites) if (cat.applicable[s.id]) amounts[s.id] = amt(s.id);
      rows.push({ id: `sal_site_${cat.id}`, name: `${label} - Site`, basis: "site", amount: 0, amounts, source: "Salary & Wage Provisions", link: "/salaries", editable: false });
    }
  }
  const util = (loc) => {
    const ids = state.utilityAccounts.filter((a) => a.costLocationId === loc).map((a) => a.id);
    return sum(state.utility, (r) => r.monthId === STANDING && ids.includes(r.accountId), (r) => r.amount || 0);
  };
  const siteUtil = {};
  for (const s of sites) siteUtil[s.id] = util(s.id);
  rows.push({ id: "util_site", name: "Site Utilities", basis: "site", amount: 0, amounts: siteUtil, source: "Utility Provisions", link: "/other-costs", editable: false });
  rows.push({ id: "util_ho", name: "Head Office Utilities", basis: "common", amount: util(hoId), amounts: {}, source: "Utility Provisions", link: "/other-costs", editable: false });
  rows.push({
    id: "petty_ho", name: "Petty Cash / Main Cash Expenses - HO", basis: "common",
    amount: sum(state.pettyCash, (r) => r.monthId === STANDING && r.locationId === hoId, (r) => r.amount || 0),
    amounts: {}, source: "Head Office Petty Cash", link: "/petty-cash", editable: false,
  });
  return rows;
}

function payload(state) {
  return {
    provisionPct: state.provisionPct,
    sites: state.sites.map((s) => ({ id: s.id, name: s.name })),
    rows: [
      ...provisionRows(state),
      ...state.indirectExpenses.map((i) => ({ ...i, source: "Indirect Expenses", editable: true })),
    ],
  };
}

function clean(body, existing) {
  const name = (body.name ?? existing?.name ?? "").trim();
  if (!name) return { error: "Name is required" };
  const basis = body.basis ?? existing?.basis;
  if (basis !== "site" && basis !== "common") return { error: "Basis must be site or common" };
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  };
  const group = body.group ?? existing?.group ?? "staff";
  if (!seed.INDIRECT_GROUPS.some((g) => g.id === group)) return { error: "Unknown expense group" };
  const out = { name, group, basis, description: (body.description ?? existing?.description ?? "").trim(), amount: 0, amounts: {} };
  if (basis === "common") {
    const a = num(body.amount ?? existing?.amount ?? 0);
    if (Number.isNaN(a)) return { error: "Amount must be zero or more" };
    out.amount = a;
  } else {
    const src = body.amounts ?? existing?.amounts ?? {};
    const state = db.load();
    for (const s of state.sites) {
      if (src[s.id] === undefined || src[s.id] === "") continue;
      const a = num(src[s.id]);
      if (Number.isNaN(a)) return { error: `Amount for ${s.name} must be zero or more` };
      out.amounts[s.id] = a;
    }
  }
  return { value: out };
}

router.get("/", (req, res) => res.json(payload(db.load())));

router.post("/", (req, res) => {
  const state = db.load();
  const c = clean(req.body, null);
  if (c.error) return res.status(400).json({ error: c.error });
  if (state.indirectExpenses.some((i) => i.name.toLowerCase() === c.value.name.toLowerCase())) {
    return res.status(409).json({ error: "An item with this name already exists" });
  }
  state.indirectExpenses.push({ id: `ie_custom_${Date.now()}`, isCustom: true, ...c.value });
  db.save();
  res.status(201).json(payload(state));
});

router.put("/provision", (req, res) => {
  const state = db.load();
  const pct = Number(req.body.pct);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return res.status(400).json({ error: "Provision % must be between 0 and 100" });
  state.provisionPct = pct;
  db.save();
  res.json(payload(state));
});

router.put("/:id", (req, res) => {
  const state = db.load();
  const item = state.indirectExpenses.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });
  const c = clean(req.body, item);
  if (c.error) return res.status(400).json({ error: c.error });
  Object.assign(item, c.value);
  db.save();
  res.json(payload(state));
});

router.delete("/:id", (req, res) => {
  const state = db.load();
  const item = state.indirectExpenses.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });
  if (!item.isCustom) return res.status(400).json({ error: "Only items you added can be deleted - set a standard item to 0 instead" });
  state.indirectExpenses = state.indirectExpenses.filter((i) => i.id !== item.id);
  db.save();
  res.json(payload(state));
});

module.exports = router;
