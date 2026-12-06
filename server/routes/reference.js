const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const state = db.load();
  res.json({
    sites: state.sites,
    headOffice: state.headOffice,
    locations: [state.headOffice, ...state.sites],
    materials: state.materials,
    products: state.products,
    siteCapacity: state.siteCapacity || {},
    pettyCashCategories: state.pettyCashCategories,
    tenderPettyCategories: state.tenderPettyCategories,
    tenderPettyCashBudget: require("../data/seed").TENDER_PETTY_CASH_BUDGET,
    salaryCategories: state.salaryCategories,
    utilityAccounts: state.utilityAccounts,
    // salary categories now recorded per tender (hidden from the monthly Salaries page)
    tenderRecordedSalaryCategoryIds: require("../lib/tenderEngine").TENDER_RECORDED_SALARY_CATEGORY_IDS,
  });
});

// Add a new petty-cash expense category (Feature 5: "option to insert new category if needed")
router.post("/petty-cash-categories", (req, res) => {
  const state = db.load();
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: "name is required" });
  const exists = state.pettyCashCategories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  if (exists) return res.status(409).json({ error: "Category already exists", category: exists });
  const id = `pc_custom_${Date.now()}`;
  const category = { id, name: name.trim(), isCustom: true };
  state.pettyCashCategories.push(category);
  db.save();
  res.status(201).json(category);
});

// Petty cash headings used on the tender actuals / budget report.
router.post("/tender-petty-categories", (req, res) => {
  const state = db.load();
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "name is required" });
  const exists = state.tenderPettyCategories.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (exists) return res.status(409).json({ error: "Category already exists", category: exists });
  const category = { id: `tpc_custom_${Date.now()}`, name, isCustom: true };
  state.tenderPettyCategories.push(category);
  db.save();
  res.status(201).json(category);
});

router.delete("/tender-petty-categories/:id", (req, res) => {
  const state = db.load();
  const cat = state.tenderPettyCategories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ error: "Category not found" });
  if (!cat.isCustom) return res.status(400).json({ error: "Only categories you added can be deleted" });
  const inUse = state.tenderEntries.some((e) => e.type === "pettyCash" && e.key === cat.id);
  if (inUse) return res.status(400).json({ error: "This category has amounts recorded on a tender, so it cannot be deleted" });
  state.tenderPettyCategories = state.tenderPettyCategories.filter((c) => c.id !== cat.id);
  db.save();
  res.json({ ok: true });
});

router.delete("/petty-cash-categories/:id", (req, res) => {
  const state = db.load();
  const { id } = req.params;
  const cat = state.pettyCashCategories.find((c) => c.id === id);
  if (!cat) return res.status(404).json({ error: "Category not found" });
  if (!cat.isCustom) return res.status(400).json({ error: "Only custom categories can be removed" });
  const inUse = state.pettyCash.some((r) => r.categoryId === id);
  if (inUse) return res.status(400).json({ error: "Category has entries and cannot be removed" });
  state.pettyCashCategories = state.pettyCashCategories.filter((c) => c.id !== id);
  db.save();
  res.json({ ok: true });
});

// Add a new utility account/bill under a category (electricity/water/telephone) - the
// user can now register a new connection themselves rather than needing a code change.
// locationId is one of the real locations (head_office / a site id), OR the special
// token "directors" for a Directors' personal bill, which is pooled with Head Office
// for costing (costLocationId "head_office") but labeled "Directors" for display -
// see server/data/seed.js's UTILITY_ACCOUNTS comment for why.
const UTILITY_TYPES = ["electricity", "water", "telephone"];

router.post("/utility-accounts", (req, res) => {
  const state = db.load();
  const { utilityType, accountNo, locationId } = req.body;

  if (!UTILITY_TYPES.includes(utilityType)) {
    return res.status(400).json({ error: "utilityType must be electricity, water or telephone" });
  }
  if (!accountNo || !accountNo.trim()) {
    return res.status(400).json({ error: "accountNo is required" });
  }

  let costLocationId, locationLabel;
  if (locationId === "directors") {
    costLocationId = state.headOffice.id;
    locationLabel = "Directors";
  } else {
    const loc = [state.headOffice, ...state.sites].find((l) => l.id === locationId);
    if (!loc) return res.status(400).json({ error: "Unknown location" });
    costLocationId = loc.id;
    locationLabel = loc.name;
  }

  const trimmedNo = accountNo.trim();
  const dup = state.utilityAccounts.find(
    (a) => a.utilityType === utilityType && a.accountNo.toLowerCase() === trimmedNo.toLowerCase()
  );
  if (dup) return res.status(409).json({ error: "An account with this number already exists", account: dup });

  const account = {
    id: `util_custom_${Date.now()}`,
    utilityType,
    accountNo: trimmedNo,
    costLocationId,
    locationLabel,
    isCustom: true,
  };
  state.utilityAccounts.push(account);
  db.save();
  res.status(201).json(account);
});

router.delete("/utility-accounts/:id", (req, res) => {
  const state = db.load();
  const { id } = req.params;
  const account = state.utilityAccounts.find((a) => a.id === id);
  if (!account) return res.status(404).json({ error: "Account not found" });
  if (!account.isCustom) return res.status(400).json({ error: "Only custom accounts can be removed" });
  const inUse = state.utility.some((r) => r.accountId === id && r.amount > 0);
  if (inUse) return res.status(400).json({ error: "This account has an amount entered and cannot be removed" });
  state.utilityAccounts = state.utilityAccounts.filter((a) => a.id !== id);
  db.save();
  res.json({ ok: true });
});

module.exports = router;
