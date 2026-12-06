const fs = require("fs");
const path = require("path");
const seed = require("./data/seed");

const DB_PATH = require("./lib/paths").dbFile;

function freshState() {
  return {
    sites: seed.SITES,
    headOffice: seed.HEAD_OFFICE,
    materials: seed.MATERIALS,
    products: seed.PRODUCTS,
    pettyCashCategories: seed.PETTY_CASH_CATEGORIES,
    tenderPettyCategories: seed.TENDER_PETTY_CATEGORIES,
    indirectExpenses: seed.DEFAULT_INDIRECT_EXPENSES.map((i) => ({ ...i })),
    provisionPct: seed.DEFAULT_PROVISION_PCT,
    salaryCategories: seed.SALARY_CATEGORIES,
    utilityAccounts: seed.UTILITY_ACCOUNTS,
    months: [], // { id, year, month, label, createdAt }
    materialPrices: [], // { id, monthId, siteId, materialId, price }
    incentiveRates: [], // { id, monthId, productId, rate }
    production: [], // { id, monthId, siteId, productId, qty }
    pettyCash: [], // { id, monthId, locationId, categoryId, amount, note }
    salaries: [], // { id, monthId, locationId, categoryId, amount }
    utility: [], // { id, monthId, accountId, amount } - accountId refers to utilityAccounts (reference data)
    // { id, monthId, siteId, distanceKm, fuelEfficiencyKmPerL, fuelPriceRsPerL, truckCapacityM3 }
    // One row per month per site with sites.suppliedFrom set (currently just Embilipitiya) -
    // the per-M3 transport surcharge added on top of the supplying site's material price.
    // Editable per month (Material Prices page) so a later fuel-price change never
    // rewrites a past month's already-computed costs - see load()'s backfill below.
    transportSettings: [],

    // Standard Cost Computation reference rates - fixed catalog rates (not per-month),
    // editable by the user, seeded from Prompt.docx defaults.
    stdLaborRates: seed.PRODUCTS.map((p, i) => ({ id: i + 1, productId: p.id, ...seed.STD_LABOR_RATES[p.id] })),
    stdMachineRates: seed.PRODUCTS.map((p, i) => ({ id: i + 1, productId: p.id, ...seed.STD_MACHINE_RATES[p.id] })),
    stdOverheadRates: seed.SITES.flatMap((s, si) =>
      seed.PRODUCTS.map((p, pi) => ({
        id: si * seed.PRODUCTS.length + pi + 1,
        siteId: s.id,
        productId: p.id,
        amount: (seed.STD_OVERHEAD_RATES[p.id] && seed.STD_OVERHEAD_RATES[p.id][s.id]) || 0,
      }))
    ),

    materialUomConversions: seed.MATERIAL_UOM_CONVERSIONS,

    // Prevailing site capacity (poles per day, by site and pole type) - Site Capacity page.
    siteCapacity: JSON.parse(JSON.stringify(seed.SITE_CAPACITY)),
    stdOverheadInputs: JSON.parse(JSON.stringify(seed.STD_OVERHEAD_INPUTS)),

    // Tender Budgets (2026-09-23) - see server/routes/tenders.js. Not month-scoped
    // reference data and not seed-resynced; each row is a frozen snapshot, created
    // once and never rewritten by later material-price or std-rate edits.
    tenders: [],

    // Tender Records (2026-11-25): dated ACTUAL entries per tender - poles produced,
    // material consumed, labour, machine cost and petty cash. Replaces the old
    // month-by-month site production/petty cash logging. See lib/tenderEngine.js.
    tenderEntries: [],
  };
}

// One-time (2026-11-25): a tender's actuals used to be typed in as one set of totals.
// Turn each such tender's totals into dated entries (dated the day they were recorded)
// so nothing already entered is lost; the original object is kept as legacyActuals.
function migrateLegacyActuals(st) {
  let changed = false;
  for (const t of st.tenders) {
    if (!t.actuals || t.actualsMigrated) continue;
    const a = t.actuals;
    const date = String(a.recordedAt || t.createdAt || new Date().toISOString()).slice(0, 10);
    const add = (type, key, amount) => {
      if (amount == null || !(Number(amount) > 0)) return;
      st.tenderEntries.push({
        id: nextId(st.tenderEntries), tenderId: t.id, type, key, amount: Number(amount), date,
        note: "Migrated from earlier total-based actuals", createdAt: new Date().toISOString(),
      });
    };
    // Only fields the app actually used - an old form once saved a combined
    // "productionLabor" figure that no calculation or report ever read; it stays in
    // legacyActuals but is not turned into an entry.
    const te = require("./lib/tenderEngine");
    for (const [k, v] of Object.entries(a.materialQty || {})) if (st.materials.some((m) => m.id === k)) add("material", k, v);
    for (const [k, v] of Object.entries(a.labor || {})) if (te.LABOR_KEYS.includes(k)) add("labor", k, v);
    for (const [k, v] of Object.entries(a.machine || {})) if (te.MACHINE_KEYS.includes(k)) add("machine", k, v);
    add("pettyCash", "legacy_site_overheads", a.siteOverheads);
    t.legacyActuals = a;
    t.actuals = null;
    t.actualsMigrated = true;
    changed = true;
  }
  return changed;
}

// One-time (2026-11-26): salaries, utilities, Head Office petty cash and quality
// incentive rates stop being monthly entries. They become ONE standing set (monthId -1),
// seeded from the latest month already entered so nothing the user typed is lost, and
// the single fixed std overhead per pole is split into its lines (proportional to the
// standing provisions) so the standard unit cost total does not change.
const STANDING = -1;
// 2026-11-28: the site petty cash headings changed to a new fixed list. Categories the
// user added themselves are kept (after the new ones); the old standard headings go.
function migrateTenderPettyV2(st) {
  if (st.tenderPettyV2) return false;
  const custom = (st.tenderPettyCategories || []).filter((c) => c.isCustom);
  st.tenderPettyCategories = [...seed.TENDER_PETTY_CATEGORIES.map((c) => ({ ...c })), ...custom];
  st.tenderPettyV2 = true;
  return true;
}

// 2026-11-28 (Report 2): indirect expenses register + provision %.
function migrateIndirect(st) {
  let changed = false;
  if (!Array.isArray(st.indirectExpenses)) { st.indirectExpenses = seed.DEFAULT_INDIRECT_EXPENSES.map((i) => ({ ...i })); changed = true; }
  if (typeof st.provisionPct !== "number") { st.provisionPct = seed.DEFAULT_PROVISION_PCT; changed = true; }
  // 2026-11-29: every item belongs to one of the 7 indirect-expense groups; the standard
  // items (incl. the new Depreciation Allowance) are added/tagged here.
  for (const def of seed.DEFAULT_INDIRECT_EXPENSES) {
    const ex = st.indirectExpenses.find((i) => i.id === def.id);
    if (!ex) { st.indirectExpenses.push({ ...def, amounts: {} }); changed = true; }
    else if (!ex.group) { ex.group = def.group; changed = true; }
  }
  for (const i of st.indirectExpenses) if (!i.group) { i.group = "staff"; changed = true; }
  return changed;
}

// 2026-11-29: std overhead lines re-split to the 7 indirect-expense groups. Existing std
// rates and frozen tender budgets are converted with the TOTAL unchanged (see
// tenderEngine.convertOldOverheadLines). Runs once, after migrateIndirect.
function migrateStdOverheadV2(st) {
  if (st.stdOverheadV2) return false;
  const te = require("./lib/tenderEngine");
  for (const row of st.stdOverheadRates) {
    if (row.lines && te.isOldOverheadLines(row.lines)) row.lines = te.convertOldOverheadLines(st, row.lines);
  }
  for (const t of st.tenders) {
    const l = t.perPole && t.perPole.overheadLines;
    if (l && te.isOldOverheadLines(l)) t.perPole.overheadLines = te.convertOldOverheadLines(st, l);
  }
  st.stdOverheadV2 = true;
  return true;
}

// 2026-11-28: a site added to seed.js (Balangoda) after db.json was first written gets
// its own rows here, started as a copy of Godagama's (std overhead rate card and the
// material price list of every month) - all editable afterwards. Idempotent.
function migrateNewSites(st) {
  let changed = false;
  const base = st.sites.find((x) => x.id === "godagama") || st.sites[0];
  for (const site of st.sites) {
    if (site.id === base.id) continue;
    if (!st.stdOverheadRates.some((r) => r.siteId === site.id)) {
      for (const r of st.stdOverheadRates.filter((x) => x.siteId === base.id)) {
        const row = { ...r, id: nextId(st.stdOverheadRates), siteId: site.id };
        if (r.lines) row.lines = { ...r.lines };
        st.stdOverheadRates.push(row);
      }
      changed = true;
    }
    for (const m of st.months) {
      for (const mat of st.materials) {
        if (site.suppliedFrom && mat.concreteMix) continue;
        if (st.materialPrices.some((p) => p.monthId === m.id && p.siteId === site.id && p.materialId === mat.id)) continue;
        const src = st.materialPrices.find((p) => p.monthId === m.id && p.siteId === base.id && p.materialId === mat.id);
        st.materialPrices.push({ id: nextId(st.materialPrices), monthId: m.id, siteId: site.id, materialId: mat.id, price: src ? src.price : seed.DEFAULT_MATERIAL_PRICES[site.id]?.[mat.id] ?? 0 });
        changed = true;
      }
    }
  }
  return changed;
}

function migrateProvisions(st) {
  if (st.provisionsMigrated) return false;
  const latest = [...st.months].sort((a, b) => (b.year - a.year) || (b.month - a.month))[0];
  if (latest) {
    const copy = (coll, keep) => {
      for (const r of coll.filter((x) => x.monthId === latest.id && keep(x))) {
        if (coll.some((x) => x.monthId === STANDING && JSON.stringify({ ...x, id: 0, monthId: 0 }) === JSON.stringify({ ...r, id: 0, monthId: 0 }))) continue;
        coll.push({ ...r, id: nextId(coll), monthId: STANDING });
      }
    };
    copy(st.salaries, () => true);
    copy(st.utility, () => true);
    copy(st.pettyCash, (r) => r.locationId === st.headOffice.id);
    copy(st.incentiveRates, () => true);
  }
  const sum = (coll, pred) => coll.filter((r) => r.monthId === STANDING && pred(r)).reduce((a, r) => a + (r.amount || 0), 0);
  const utilSite = (siteId) => {
    const ids = st.utilityAccounts.filter((a) => a.costLocationId === siteId).map((a) => a.id);
    return sum(st.utility, (r) => ids.includes(r.accountId));
  };
  const hoTotal =
    sum(st.salaries, (r) => r.locationId === st.headOffice.id) +
    sum(st.pettyCash, (r) => r.locationId === st.headOffice.id) +
    sum(st.utility, (r) => st.utilityAccounts.some((a) => a.id === r.accountId && a.costLocationId === st.headOffice.id));
  for (const row of st.stdOverheadRates) {
    if (row.lines) continue;
    const cat = (id) => sum(st.salaries, (r) => r.locationId === row.siteId && r.categoryId === id);
    const w = {
      staffSalaries: cat("staff_salaries"), drivers: cat("drivers"), security: cat("security"),
      companyLabour: cat("wages_company"), extraWorkLabour: 0, pettyCash: 0, consumables: 0,
      siteUtility: utilSite(row.siteId), hoContribution: hoTotal / Math.max(1, st.sites.length), financeCost: 0,
    };
    const totalW = Object.values(w).reduce((a, b) => a + b, 0);
    row.lines = {};
    for (const l of seed.STD_OVERHEAD_LINES) {
      row.lines[l.key] = totalW > 0 ? (row.amount || 0) * (w[l.key] / totalW) : l.key === "staffSalaries" ? row.amount || 0 : 0;
    }
  }
  st.provisionsMigrated = true;
  return true;
}

// 2026-11-29 (v3): (a) "mixing" wages recorded at any site except Batatha become "batching
// plant salaries & wages"; (b) petty cash is now ONE total per tender (the categories are
// added up, nothing lost) and ONE standing total for Head Office petty cash.
function migrateV3(st) {
  if (st.v3NoPettyCategories) return false;
  for (const t of st.tenders) {
    if (!seed.MANUAL_MIXING_SITE_IDS.includes(t.siteId)) {
      for (const e of st.tenderEntries) if (e.tenderId === t.id && e.type === "labor" && e.key === "mixing") e.key = "batchingPlant";
    }
    const petty = st.tenderEntries.filter((e) => e.tenderId === t.id && e.type === "pettyCash");
    if (petty.length) {
      const total = petty.reduce((a, e) => a + (Number(e.amount) || 0), 0);
      const last = petty[petty.length - 1];
      st.tenderEntries = st.tenderEntries.filter((e) => !(e.tenderId === t.id && e.type === "pettyCash"));
      if (total > 0) {
        st.tenderEntries.push({ id: nextId(st.tenderEntries), tenderId: t.id, type: "pettyCash", key: "total", amount: total, date: last.date, note: "Petty cash total (categories combined)", createdAt: last.createdAt });
      }
    }
  }
  const hoId = st.headOffice.id;
  const rows = st.pettyCash.filter((r) => r.monthId === STANDING && r.locationId === hoId);
  if (rows.length) {
    const total = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    st.pettyCash = st.pettyCash.filter((r) => !(r.monthId === STANDING && r.locationId === hoId));
    st.pettyCash.push({ id: nextId(st.pettyCash), monthId: STANDING, locationId: hoId, categoryId: "ho_total", amount: total, note: "" });
  }
  st.v3NoPettyCategories = true;
  return true;
}

// 2026-12-02: beds / lines / slots of every site (once) and the list of line releases.
function migrateBeds(st) {
  let ch = false;
  if (!st.beds) { st.beds = require("./lib/beds").seedBeds(); ch = true; }
  if (!st.bedReleases) { st.bedReleases = []; ch = true; }
  return ch;
}

// 2026-12-03: user logins and access levels (once).
const { detachOrphans } = require("./lib/orphans");
const migrateUsers = (st) => require("./lib/auth").migrateUsers(st);

// 2026-11-30: add the Site Capacity table to an existing database (once).
function migrateCapacity(st) {
  if (st.siteCapacity) return false;
  st.siteCapacity = JSON.parse(JSON.stringify(seed.SITE_CAPACITY));
  return true;
}

// 2026-11-30 (Costing Excel): Batatha mixing wages = volume x 545 / 50 x Rs. 200 per bag,
// loading labour added to the concrete transport surcharge, and the std overhead per pole
// worked out from monthly costs / working days / effective capacity. Runs once.
function migrateStdExcel(st) {
  if (st.stdExcelV1) return false;
  const mix = seed.STD_LABOR_RATES;
  for (const r of st.stdLaborRates) if (mix[r.productId]) r.mixing = mix[r.productId].mixing;
  for (const t of st.transportSettings || []) {
    if (t.labourPerM3 === undefined) t.labourPerM3 = (seed.DEFAULT_TRANSPORT_SETTINGS[t.siteId] || {}).labourPerM3 || 0;
  }
  // Binding wire had no price (Rs. 0) - the Excel prices it at Rs. 258.48 per Kg.
  for (const p of st.materialPrices) if (p.materialId === "binding_wire" && !p.price) p.price = 258.48;
  if (!st.stdOverheadInputs) st.stdOverheadInputs = JSON.parse(JSON.stringify(seed.STD_OVERHEAD_INPUTS));
  require("./lib/stdOverhead").apply(st, nextId);
  st.stdExcelV1 = true;
  return true;
}

// 2026-12-01 (Instruction Sheet): the calculator now has the full list of site lines (staff,
// batching plant operator / helper, utility, security, petty cash per tender, company labour),
// Balangoda, and the Excel's placeholder figures. The inputs it held before are kept in
// stdOverheadInputsBackup. Std Overhead Rates are NOT changed until "Save & Apply" is pressed.
function migrateOverheadList(st) {
  if (st.overheadListV1) return false;
  if (st.stdOverheadInputs) st.stdOverheadInputsBackup = JSON.parse(JSON.stringify(st.stdOverheadInputs));
  st.stdOverheadInputs = JSON.parse(JSON.stringify(seed.STD_OVERHEAD_INPUTS));
  st.overheadListV1 = true;
  return true;
}

// 2026-12-01 (simplified indirect set-up): Site Indirect list, Head Office Common list and Settings
// (working days 25, effective days 20, absorption 20% per site). Built once from the calculator
// inputs held at that time (the Excel's figures), which stay in the file but are no longer used.
function migrateIndirectSetup(st) {
  if (st.indirectSetupV1) return false;
  const d = require("./lib/indirectModel").defaults(st);
  st.indirectSettings = d.settings;
  st.hoCommon = d.hoCommon;
  st.siteIndirect = d.siteIndirect;
  st.indirectSetupV1 = true;
  return true;
}

// 2026-12-01 (v2): site petty cash is no longer an indirect expense (it has its own report section).
function migrateNoSitePetty(st) {
  if (st.noSitePettyV1) return false;
  st.siteIndirect = (st.siteIndirect || []).filter((i) => i.line !== "pettyCash");
  st.noSitePettyV1 = true;
  return true;
}

let state = null;

function load() {
  if (state) return state;
  if (fs.existsSync(DB_PATH)) {
    state = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
    // heal missing collections if the schema grew since the file was written
    const fresh = freshState();
    for (const key of Object.keys(fresh)) {
      if (!(key in state)) state[key] = fresh[key];
    }
    // pure reference data (no user-editable UI of its own) always re-syncs from
    // seed.js, so schema/data fixes there (e.g. a product marked discontinued)
    // reach an already-existing db.json without wiping any transactional data.
    state.sites = seed.SITES;
    state.headOffice = seed.HEAD_OFFICE;
    state.materials = seed.MATERIALS;
    state.products = seed.PRODUCTS;
    state.salaryCategories = seed.SALARY_CATEGORIES;
    state.utilityAccounts = [...seed.UTILITY_ACCOUNTS, ...(state.utilityAccounts || []).filter((a) => a.isCustom)]; // keep accounts the user added
    // One-time targeted cleanup (2026-08-24): Chemical/Mould Oil no longer offer a
    // Barrel/Barrels alternate unit. Only strips those two keys - any other edits
    // the user made via Settings to these or other materials' conversions are untouched.
    if (state.materialUomConversions) {
      if (state.materialUomConversions.chemical) delete state.materialUomConversions.chemical.Barrels;
      if (state.materialUomConversions.mould_oil) delete state.materialUomConversions.mould_oil.Barrel;
    }
    // Backfill (2026-09-10): any month that existed before the transport-cost feature
    // shipped won't have a transportSettings row for a suppliedFrom site yet. Create
    // one now from that month's DEFAULT_TRANSPORT_SETTINGS, exactly once, so it becomes
    // an explicit, editable, per-month figure from here on - never a live fallback that
    // would silently shift if the seed defaults are edited later (same guarantee
    // DEFAULT_MATERIAL_PRICES already gives material prices).
    let backfilled = false;
    for (const month of state.months) {
      for (const site of state.sites) {
        if (!site.suppliedFrom) continue;
        const exists = state.transportSettings.some((t) => t.monthId === month.id && t.siteId === site.id);
        if (exists) continue;
        const defaults = seed.DEFAULT_TRANSPORT_SETTINGS[site.id];
        if (!defaults) continue;
        state.transportSettings.push({ id: nextId(state.transportSettings), monthId: month.id, siteId: site.id, ...defaults });
        backfilled = true;
      }
    }
    const migrated = migrateLegacyActuals(state);
    const provisioned = migrateProvisions(state);
    const pettyV2 = migrateTenderPettyV2(state);
    const indirect = migrateIndirect(state);
    const newSites = migrateNewSites(state);
    const stdV2 = migrateStdOverheadV2(state);
    const v3 = migrateV3(state);
    const cap = migrateCapacity(state);
    const xl = migrateStdExcel(state);
    const ol = migrateOverheadList(state);
    const isu = migrateIndirectSetup(state);
    const nsp = migrateNoSitePetty(state);
    const bd = migrateBeds(state);
    const us = migrateUsers(state);
    const orphans = detachOrphans(state);
    if (orphans || us || bd || backfilled || migrated || provisioned || pettyV2 || indirect || newSites || stdV2 || v3 || cap || xl || ol || isu || nsp) save();
  } else {
    state = freshState();
    migrateBeds(state);
    migrateUsers(state);
    save();
  }
  return state;
}

let saveTimer = null;
function save() {
  detachOrphans(state); // e.g. right after a tender is deleted
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), "utf-8");
}

function nextId(collection) {
  return collection.length ? Math.max(...collection.map((r) => r.id)) + 1 : 1;
}

module.exports = { load, save, nextId, DB_PATH };
