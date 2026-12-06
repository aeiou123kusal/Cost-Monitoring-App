// Tender-based costing. Actual data is entered ONCE per tender, after the tender is
// completed, from what the site team reports:
//   casting start date, casting end date (tender.castStart / tender.castEnd),
//   poles produced (tender.polesProduced), actual material consumption, actual labour
//   and machine cost, and petty cash expenses (state.tenderEntries, one row per item).
// Everything else the original app computed (standard cost, material prices, unit
// conversions, the frozen tender budget) is untouched.
//
// Entry shape: { id, tenderId, type, key, amount, date, note, createdAt }
//   type "material" - key = material id, amount = qty in the PRACTICAL unit (Cube/Nos/Kg/Ltr)
//   type "labor"    - key = LABOR_KEYS,   amount = Rs.
//   type "machine"  - key = MACHINE_KEYS, amount = Rs.
//   type "pettyCash"- key = petty cash category id, amount = Rs.
//
// Monthly overheads (site utilities, site indirect salaries, Head Office salaries /
// petty cash / utilities) are still entered per month and charged to a tender in
// proportion to its casting period:
//   daily rate = that month's pool / calendar days in that month
//   every calendar day from castStart to castEnd (inclusive) is charged at its month's
//   daily rate; tenders casting at the same site on the same day share that day's site
//   cost equally, and every tender casting anywhere that day shares the Head Office cost.
// PROVISION: salaries, utilities and Head Office petty cash are entered once as standing
// monthly provisions (monthId -1) and only changed when the actual exceeds them.

const engine = require("./costEngine");
const im = require("./indirectModel");
const stdOverheadLib = require("./stdOverhead");
const progressLib = require("./progress");
const seed = require("../data/seed");

// "batchingPlant" = batching plant salaries & wages, recorded at every site except Batatha
// (the only site that mixes by hand and so records "mixing" wages).
const LABOR_KEYS = ["barBenders", "concreting", "mixing", "batchingPlant", "incentive", "extraWork", "indirectLabor"];
const MACHINE_KEYS = ["lineReleasing", "loading", "unloading"];
const ENTRY_TYPES = ["material", "labor", "machine", "pettyCash"];
const LEGACY_SITE_OVERHEAD_KEY = "legacy_site_overheads";

// Recorded per tender now (as Labour entries), so no longer part of the monthly site
// salary pool - otherwise the same cost would be counted twice. Wages- Production
// Labours is already excluded from overhead by seed.DIRECT_LABOR_SALARY_CATEGORY_IDS.
// 2026-11-28: Wages - Company Labours is now recorded per tender as "Indirect Labor Cost
// (Company Labors)", so it also leaves the monthly pool (it would be counted twice).
const TENDER_RECORDED_SALARY_CATEGORY_IDS = ["wages_production", "extra_work", "wages_company"];

// How a salary category reads in the indirect-cost lines.
function categoryLabel(cat) {
  return cat.id === "staff_salaries" ? "Office Staff Salaries" : cat.name;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function sumBy(list, pred, fn) {
  return list.filter(pred).reduce((a, r) => a + fn(r), 0);
}

function isValidDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Practical-unit divisor for actual material consumption: site staff record Sand/Metal
// as a cube count and Tor Bar/MS Rods as a bar count. "How many std units in one
// practical unit" - StdQty = practicalQty x divisor (moved here unchanged from
// routes/tenders.js).
function practicalUnitDivisor(materialId, conversions) {
  switch (materialId) {
    case "sand": return conversions.sand?.Cube || 4000;
    case "metal": return conversions.metal?.Cube || 4200;
    case "tor_bar": return conversions.tor_bar?.Rods || 3.7;
    case "ms_rods": return conversions.ms_rods?.Rods || 1.221;
    default: return 1;
  }
}

function utilityAmountForLocation(state, monthId, locationId) {
  const accountIds = state.utilityAccounts.filter((a) => a.costLocationId === locationId).map((a) => a.id);
  return sumBy(state.utility, (r) => r.monthId === monthId && accountIds.includes(r.accountId), (r) => r.amount || 0);
}

function locationAmount(collection, monthId, locationId) {
  return sumBy(collection, (r) => r.monthId === monthId && r.locationId === locationId, (r) => r.amount || 0);
}

// A site's monthly pool (standing provisions): utilities + indirect salaries (every salary
// category that is not direct labour and not recorded per tender) + any site-basis items
// of the indirect expenses register. `items` is the same money split line by line.
function sitePool(state, monthId, siteId) {
  let salaries = 0;
  const items = [];
  for (const cat of state.salaryCategories) {
    if (!cat.applicable[siteId]) continue;
    if (seed.DIRECT_LABOR_SALARY_CATEGORY_IDS.includes(cat.id)) continue;
    if (TENDER_RECORDED_SALARY_CATEGORY_IDS.includes(cat.id)) continue;
    const amount = sumBy(
      state.salaries,
      (r) => r.monthId === monthId && r.locationId === siteId && r.categoryId === cat.id,
      (r) => r.amount || 0
    );
    salaries += amount;
    if (amount) items.push({ key: `sal_${cat.id}`, label: `${categoryLabel(cat)} - Site`, kind: "salary", group: seed.salaryGroupOf(cat.id), amount });
  }
  const utilities = utilityAmountForLocation(state, monthId, siteId);
  if (utilities) items.push({ key: "site_utilities", label: "Site Utilities", kind: "utility", group: "utility", amount: utilities });
  let other = 0;
  for (const it of state.indirectExpenses || []) {
    if (it.basis !== "site") continue;
    const amount = Number((it.amounts || {})[siteId]) || 0;
    other += amount;
    if (amount) items.push({ key: `ie_${it.id}`, label: it.name, kind: "other", group: it.group || "staff", amount });
  }
  return { salaries, utilities, other, items };
}

// Head Office / common pool: shared EQUALLY between the sites, then by casting period.
function headOfficePool(state, monthId) {
  const hoId = state.headOffice.id;
  const items = [];
  let salaries = 0;
  for (const cat of state.salaryCategories) {
    const amount = sumBy(state.salaries, (r) => r.monthId === monthId && r.locationId === hoId && r.categoryId === cat.id, (r) => r.amount || 0);
    salaries += amount;
    if (amount) items.push({ key: `sal_${cat.id}`, label: `${categoryLabel(cat)} - HO`, kind: "salary", group: seed.salaryGroupOf(cat.id), amount });
  }
  const pettyCash = locationAmount(state.pettyCash, monthId, hoId);
  if (pettyCash) items.push({ key: "ho_petty", label: "Petty Cash / Main Cash Expenses - HO", kind: "pettyCash", group: "hoPetty", amount: pettyCash });
  const utilities = utilityAmountForLocation(state, monthId, hoId);
  if (utilities) items.push({ key: "ho_utilities", label: "Head Office Utilities", kind: "utility", group: "utility", amount: utilities });
  let other = 0;
  for (const it of state.indirectExpenses || []) {
    if (it.basis !== "common") continue;
    const amount = Number(it.amount) || 0;
    other += amount;
    if (amount) items.push({ key: `ie_${it.id}`, label: it.name, kind: "other", group: it.group || "staff", amount });
  }
  return { salaries, pettyCash, utilities, other, items, total: salaries + pettyCash + utilities + other };
}

function periodDays(tender) {
  if (!isValidDate(tender.castStart) || !isValidDate(tender.castEnd) || tender.castEnd < tender.castStart) return [];
  const out = [];
  const d = new Date(tender.castStart + "T00:00:00Z");
  const end = new Date(tender.castEnd + "T00:00:00Z");
  while (d <= end && out.length < 3660) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// Days a tender is charged indirect cost for (2026-12-01): every day from the first to the last
// casting date EXCEPT Sundays (Mon-Sat). A tender cast only on a Sunday still counts those days.
function chargeDays(tender) {
  const all = periodDays(tender);
  const work = all.filter((d) => new Date(d + "T00:00:00Z").getUTCDay() !== 0);
  return work.length ? work : all;
}

// date -> { all: Set(tenderId), bySite: Map(siteId -> Set(tenderId)) } for every day on
// which at least one tender was casting.
function buildDayContext(state) {
  const byDate = new Map();
  for (const t0 of state.tenders) {
    const t = withLogDates(state, t0);
    for (const date of chargeDays(t)) {
      let day = byDate.get(date);
      if (!day) { day = { all: new Set(), bySite: new Map() }; byDate.set(date, day); }
      day.all.add(t.id);
      if (!day.bySite.has(t.siteId)) day.bySite.set(t.siteId, new Set());
      day.bySite.get(t.siteId).add(t.id);
    }
  }
  // Salaries, utilities and Head Office petty cash are standing provisions (monthId -1),
  // not monthly entries - the same figures are used for every casting month.
  const sorted = [{ id: -1, year: 0, month: 0, label: "Provision" }];
  return { byDate, sorted, sitePoolCache: new Map(), hoPoolCache: new Map() };
}

function siteHasData(state, monthId, siteId) {
  const p = sitePool(state, monthId, siteId);
  return p.salaries > 0 || p.utilities > 0 || p.other > 0;
}

function hoHasData(state, monthId) {
  return headOfficePool(state, monthId).total > 0;
}

// Month whose figures stand in for (y, m): that month if it has figures, otherwise the
// latest earlier month that does (a provision). null if none.
function resolveMonth(ctx, y, m, hasData) {
  for (let i = ctx.sorted.length - 1; i >= 0; i--) {
    const mo = ctx.sorted[i];
    if (mo.year > y || (mo.year === y && mo.month > m)) continue;
    if (hasData(mo.id)) return { mo, provision: !(mo.year === y && mo.month === m) };
  }
  return null;
}

function cachedSitePool(state, ctx, monthId, siteId) {
  const key = `${monthId}|${siteId}`;
  if (!ctx.sitePoolCache.has(key)) ctx.sitePoolCache.set(key, sitePool(state, monthId, siteId));
  return ctx.sitePoolCache.get(key);
}

function cachedHoPool(state, ctx, monthId) {
  if (!ctx.hoPoolCache.has(monthId)) ctx.hoPoolCache.set(monthId, headOfficePool(state, monthId));
  return ctx.hoPoolCache.get(monthId);
}

// Actual indirect cost of a tender (2026-12-01). Daily cost of a site = (its monthly indirect
// items + its Head Office share) / effective working days per month (Settings, default 20).
// Head Office share = Head Office common cost x the site's absorption rate. Every charged day
// (Mon-Sat from the first to the last casting date) carries one daily cost; tenders casting at
// the same site on the same day split it equally. Petty cash and company labour are NOT charged
// here - the tender records them itself. Nothing is frozen: changing the lists or the rates
// changes completed tenders too.
function allocateTender(state, tender, ctx) {
  const dates = chargeDays(tender);
  const calendar = periodDays(tender);
  const set = im.settings(state);
  const dim = set.effectiveDays;
  const byMonth = new Map();
  const lineMap = new Map(); // key -> { key, label, scope, kind, amount }
  const addLine = (scope, item, amount, info) => {
    const k = `${scope}|${item.key}`;
    const cur = lineMap.get(k) || { key: item.key, label: item.label, scope, kind: item.kind, group: item.group || "staff", amount: 0, months: {} };
    cur.amount += amount;
    const mm = cur.months[info.label] || (cur.months[info.label] = { month: info.label, monthly: item.amount, castingDays: 0, daysInMonth: dim, sharedDays: 0, value: 0 });
    mm.castingDays += 1;
    if (info.nSite > 1) mm.sharedDays += 1;
    mm.value += amount;
    lineMap.set(k, cur);
  };
  let siteUtilities = 0, siteSalaries = 0, siteOther = 0, hoShare = 0;
  const siteItems = im.actualSiteItems(state, tender.siteId);
  const hoItems = im.actualHoItems(state, tender.siteId);

  for (const date of dates) {
    const [y, m] = date.split("-").map(Number);
    const label = `${MONTH_NAMES[m - 1]} ${y}`;
    let bucket = byMonth.get(label);
    if (!bucket) {
      bucket = {
        monthLabel: label, year: y, month: m, castingDays: 0, daysInMonth: dim,
        siteUtilities: 0, siteSalaries: 0, hoShare: 0,
        siteSource: null, siteProvision: false, hoSource: null, hoProvision: false,
      };
      byMonth.set(label, bucket);
    }
    bucket.castingDays += 1;
    const day = ctx.byDate.get(date);
    const nSite = day?.bySite.get(tender.siteId)?.size || 1; // tenders casting at this site today

    for (const it of siteItems) {
      const v = it.amount / dim / nSite;
      addLine("site", it, v, { label, nSite });
      if (it.kind === "utility") { siteUtilities += v; bucket.siteUtilities += v; }
      else if (it.kind === "salary") { siteSalaries += v; bucket.siteSalaries += v; }
      else siteOther += v;
    }
    for (const it of hoItems) {
      const v = it.amount / dim / nSite;
      addLine("ho", it, v, { label, nSite });
      hoShare += v; bucket.hoShare += v;
    }
  }

  const buckets = [...byMonth.values()].sort((a, b) => (a.year - b.year) || (a.month - b.month));
  return {
    castingDays: dates.length,
    firstDate: calendar[0] || null,
    lastDate: calendar[calendar.length - 1] || null,
    byMonth: buckets,
    missingMonths: [],
    provisionMonths: [],
    siteUtilities, siteSalaries, siteOther, hoShare,
    nSites: Math.max(1, state.sites.length),
    effectiveDays: dim,
    lines: [...lineMap.values()].map((l) => ({ ...l, months: Object.values(l.months) })),
  };
}

// 2026-11-29: the std overhead lines were re-split to match the 7 indirect-expense groups.
// Figures saved under the older lines (drivers, site utility, Head Office contribution) are
// converted so the TOTAL never changes: Drivers join Staff salaries, Site utility becomes
// Utility, and the Head Office contribution is split between Staff salaries, Utility, HO
// petty cash, Security and Welders in proportion to the standing Head Office figures.
function isOldOverheadLines(lines) {
  return !!lines && seed.OLD_STD_OVERHEAD_KEYS.some((k) => k in lines);
}
function convertOldOverheadLines(state, old) {
  const out = {};
  for (const l of seed.STD_OVERHEAD_LINES) out[l.key] = Number(old[l.key]) || 0;
  const n = (k) => Number(old[k]) || 0;
  out.staffSalaries += n("drivers");
  out.utility += n("siteUtility");
  const w = { staff: 0, utility: 0, hoPetty: 0, security: 0, welders: 0 };
  for (const it of headOfficePool(state, -1).items) if (it.group in w) w[it.group] += it.amount;
  const W = Object.values(w).reduce((a, b) => a + b, 0);
  const hc = n("hoContribution");
  if (W > 0) {
    out.staffSalaries += (hc * w.staff) / W;
    out.utility += (hc * w.utility) / W;
    out.hoPettyCash += (hc * w.hoPetty) / W;
    out.security += (hc * w.security) / W;
    out.welders += (hc * w.welders) / W;
  } else {
    out.staffSalaries += hc;
  }
  return out;
}

// The indirect part of every tender's budget is always worked out from today's lists, rates, absorption
// and site capacity (nothing is frozen), so completed and ongoing tenders follow any change at once.
function withLogDates(state, tender) {
  // 2026-12-02: once the daily log has production days, casting start / end = first / last production day.
  const d = progressLib.logDates(state, tender);
  return d ? { ...tender, castStart: d.first, castEnd: d.last } : tender;
}

function withLiveBudget(state, tender0) {
  const tender = withLogDates(state, tender0);
  const per = tender.perPole || {};
  const lines = stdOverheadLib.liveLines(state, tender.siteId, tender.productId, tender.qty);
  const overhead = Object.values(lines).reduce((a, b) => a + b, 0);
  const oldOverhead = Number(per.overhead) || 0;
  return { ...tender, perPole: { ...per, overheadLines: lines, overhead, total: (Number(per.total) || 0) - oldOverhead + overhead, overheadHoFraction: stdOverheadLib.hoFractions(state, tender.siteId) } };
}

// Std overhead split for a tender's budget. New tenders carry the split frozen at creation;
// older ones are split with today's std-rate proportions so the total never changes.
function budgetOverheadLines(state, tender) {
  const per = tender.perPole;
  if (per.overheadLines) return isOldOverheadLines(per.overheadLines) ? convertOldOverheadLines(state, per.overheadLines) : per.overheadLines;
  const cur = engine.stdOverheadLines(state, tender.siteId, tender.productId).lines;
  const sum = Object.values(cur).reduce((a, b) => a + b, 0);
  const out = {};
  for (const k of Object.keys(cur)) out[k] = sum > 0 ? (cur[k] / sum) * per.overhead : 0;
  if (!(sum > 0)) out.staffSalaries = per.overhead || 0;
  return out;
}

const nz = (v) => (v == null ? null : v);
const sumOrNull = (vals) => {
  const present = vals.filter((v) => v != null);
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
};

// Report 2 - tender-wise budget vs actual cost, section by section.
//   budget  = the frozen std cost per pole x poles (produced so far, else tender qty)
//   actual  = what the site reported + the allocated indirect costs
// Machine cost is not reported by sites, so it is carried at standard on both sides
// (flagged). A section with nothing recorded yet shows actual = null ("-").
function buildComparison(state, tender, d) {
  const per = tender.perPole;
  const qty = tender.qty || 0;
  const poles = d.producedQty > 0 ? d.producedQty : qty;
  const site = state.sites.find((s) => s.id === tender.siteId);
  const supplied = !!(site && site.suppliedFrom);
  const ov = budgetOverheadLines(state, tender);
  const B = (perPoleValue) => (perPoleValue || 0) * poles;
  const line = (label, budget, actual, extra = {}) => ({ label, budget, actual: nz(actual), ...extra });
  // a line whose budget is a frozen per-pole figure x poles
  const bl = (label, perPoleValue, actual, extra = {}) => line(label, B(perPoleValue), actual, { perPole: perPoleValue || 0, ...extra });
  const divisor = (id) => practicalUnitDivisor(id, state.materialUomConversions || {});
  const PRACTICAL_UNIT = { sand: "Cube", metal: "Cube", tor_bar: "Nos", ms_rods: "Nos" };
  const hasMaterial = d.materialCost != null;
  const hasLabor = LABOR_KEYS.some((k) => d.labor[k] != null);
  const hasPeriod = d.allocation.castingDays > 0;

  // 1. Direct material
  const byMat = per.materialCostByMaterial || {};
  const matLines = [];
  const concreteIds = state.materials.filter((m) => m.concreteMix).map((m) => m.id);
  if (supplied) {
    const from = state.sites.find((s) => s.id === site.suppliedFrom);
    const concreteBudget = concreteIds.reduce((a, id) => a + (byMat[id] || 0), 0) + (per.transportCost || 0);
    const product = state.products.find((p) => p.id === tender.productId);
    const volBudget = ((product && product.volumeM3) || 0) * poles;
    const volActual = d.materialQty.concrete_m3;
    matLines.push(bl(`Concrete (supplied from ${from ? from.name : "supplying site"}, incl. transport)`, concreteBudget, hasMaterial ? d.concreteCost : null, {
      qty: { unit: "M3", budget: volBudget, actual: volActual == null ? null : volActual },
      rate: { budget: volBudget > 0 ? B(concreteBudget) / volBudget : null, actual: volActual > 0 ? d.concreteCost / volActual : null },
    }));
  }
  for (const m of state.materials) {
    if (supplied && concreteIds.includes(m.id)) continue;
    const div = divisor(m.id);
    const stdQty = (per.materialQty && per.materialQty[m.id]) || 0;
    const qBudget = (stdQty * poles) / div;
    const qActual = d.materialQty[m.id];
    const costActual = hasMaterial ? (d.materialCostBy[m.id] || 0) : null;
    matLines.push(bl(m.name, byMat[m.id], costActual, {
      qty: { unit: PRACTICAL_UNIT[m.id] || m.uom, budget: qBudget, actual: qActual == null ? null : qActual },
      rate: { budget: qBudget > 0 ? B(byMat[m.id]) / qBudget : null, actual: qActual > 0 ? costActual / qActual : null },
    }));
  }
  if (!supplied && per.transportCost) matLines.push(line("Transport (site without own batching plant)", B(per.transportCost), null, { note: "included in material rates" }));

  // 2. Direct labour (+ the two labour lines held in the std overhead: company labours, extra work)
  const L = per.labor;
  const lab = (k) => (hasLabor ? d.labor[k] || 0 : null);
  const laborLines = [
    bl("Bar Benders Wages (bending + binding)", L.bending + L.binding, lab("barBenders")),
    bl("Concreting Wages", L.concreting, lab("concreting")),
    ...(seed.MANUAL_MIXING_SITE_IDS.includes(tender.siteId)
      ? [bl("Mixing Wages", L.mixing, lab("mixing"))]
      : ((state.sites.find((x) => x.id === tender.siteId) || {}).suppliedFrom
        ? [] // no batching plant of its own (e.g. Embilipitiya): the cost is already in the concrete M3 rate
        // 2026-12-01: batching plant operators / helpers are now monthly overheads (std overhead lines),
        // so this labour line shows only for tenders that already have an old entry recorded.
        : (d.labor.batchingPlant != null ? [line("Batching Plant Salaries & Wages (old entry)", null, lab("batchingPlant"), { formula: "actual only - no budget" })] : []))),
    bl("Quality Incentive", L.incentive, lab("incentive")),
    bl("Extra Work Cost", ov.extraWorkLabour, lab("extraWork")),
    // 2026-12-01: company (indirect) labour is a Site Indirect Expense now - see the indirect section.
  ];

  // 3. Machine and test pole
  const machineActual = d.machineTotal > 0 ? d.machineTotal : B(per.machine?.total);
  const testActual = hasMaterial || hasLabor ? d.testPoleCharges : null;
  const machineLines = [
    bl("Machine Cost (loading, unloading, line release)", per.machine?.total, hasMaterial || hasLabor || hasPeriod ? machineActual : null, d.machineTotal > 0 ? {} : { note: "at standard - not reported by site" }),
    bl("Test Pole Charges", per.testPoleCharges, testActual, { formula: "(Material + direct labour + machine) / 100" }),
  ];

  // 4. Site petty cash: ONE total per tender, budgeted at Rs. 200,000 per tender.
  const pettyBudget = seed.TENDER_PETTY_CASH_BUDGET;
  const pettyLines = [line("Petty Cash Expenses (total)", pettyBudget, d.pettyCount ? d.pettyCashTotal : null, { formula: "Budget Rs. 200,000 per tender" })];

  // 5. Indirect expenses (2026-12-01), in three blocks: Site Indirect Cost, Common Share of Indirect
  // Cost (Head Office, without finance) and Finance Cost. Budget = the std overhead lines per pole
  // frozen when the tender was assigned x poles, split site / Head Office by the fraction each
  // line had at that time; actual = what the tender was charged (site items / Head Office share).
  const attach = (l) => ({ months: l.months, shareSites: null });
  const allocLines = hasPeriod ? d.allocation.lines : [];
  const frac = per.overheadHoFraction || stdOverheadLib.hoFractions(state, tender.siteId, tender.productId);
  const groupLines = (scope, groups) => groups.map((g) => {
    const parts = allocLines.filter((l) => l.group === g.id && l.scope === scope);
    const actual = hasPeriod ? parts.reduce((a, l) => a + l.amount, 0) : null;
    const pp = Object.entries(im.STD_LINE_GROUP).filter(([, grp]) => grp === g.id)
      .reduce((a, [k]) => a + (Number(ov[k]) || 0) * (scope === "ho" ? (Number(frac[k]) || 0) : 1 - (Number(frac[k]) || 0)), 0);
    return { g, pp, parts, actual };
  }).filter((x) => x.pp > 0.000001 || x.parts.length)
    .map((x) => bl(x.g.label, x.pp, x.actual, { parts: x.parts.map((l) => ({ label: l.label, scope: l.scope, amount: l.amount, ...attach(l) })) }));
  const nonFinance = seed.INDIRECT_GROUPS.filter((g) => g.id !== "finance");
  const siteLines = groupLines("site", nonFinance);
  const commonLines = groupLines("ho", nonFinance);
  const financeLines = groupLines("ho", seed.INDIRECT_GROUPS.filter((g) => g.id === "finance"));

  const mk = (key, title, lines, budgetOverride, note, budgetPerPole) => {
    const budget = budgetOverride != null ? budgetOverride : lines.reduce((a, l) => a + (l.budget || 0), 0);
    const actual = sumOrNull(lines.map((l) => l.actual));
    return { key, title, lines, budget, actual, note: note || null, budgetPerPole: budgetPerPole == null ? null : budgetPerPole };
  };
  const dayNote = "Actual: monthly amount / effective working days per month (Settings) for every charged day, Mon-Sat from the first to the last casting date (a day shared with another tender at the same site is split between them).";
  const sections = [
    mk("material", "Direct Material", matLines),
    mk("labor", "Direct Labor", laborLines),
    mk("machine", "Machine & Test Pole", machineLines),
    mk("petty", "Site Petty Cash Expenses", pettyLines, pettyBudget, "Budget is Rs. 200,000 per tender."),
    mk("indirectSite", "Site Indirect Cost", siteLines, null, "Budget = the site part of the standard overhead per pole frozen when the tender was assigned x poles. " + dayNote),
    mk("indirectCommon", "Common Share of Indirect Cost (Head Office)", commonLines, null, "Budget = the Head Office part of the standard overhead per pole x poles. Actual = Head Office common expenses x this site's absorption rate, charged per day as above."),
    mk("finance", "Finance Cost", financeLines, null, "Finance cost share = Head Office finance cost x this site's absorption rate, charged per day as above."),
  ];

  // Totals: sum of sections (actual stays null while nothing is recorded in any of them).
  const sec = (k) => sections.find((x) => x.key === k);
  const T = (keys) => {
    const list = keys.map(sec);
    const any = list.some((x) => x.actual != null);
    return { budget: list.reduce((a, x) => a + (x.budget || 0), 0), actual: any ? list.reduce((a, x) => a + (x.actual || 0), 0) : null };
  };
  const directMfg = T(["material", "labor", "machine"]);
  const indirect = T(["indirectSite", "indirectCommon"]);
  const exFinance = T(["material", "labor", "machine", "petty", "indirectSite", "indirectCommon"]);
  const grand = T(["material", "labor", "machine", "petty", "indirectSite", "indirectCommon", "finance"]);
  const anyActual = sections.some((x) => x.actual != null);
  // display order of the completed-tender cost report
  const layout = [
    { kind: "section", key: "material" }, { kind: "section", key: "labor" }, { kind: "section", key: "machine" },
    { kind: "total", key: "directMfg", label: "DIRECT MANUFACTURING COST (Material, Labour, Machine & Test Pole)", ...directMfg },
    { kind: "section", key: "petty" },
    { kind: "section", key: "indirectSite" }, { kind: "section", key: "indirectCommon" },
    { kind: "total", key: "indirect", label: "TOTAL INDIRECT COST (Site + Common Share)", ...indirect },
    { kind: "total", key: "exFinance", label: "TOTAL COST WITHOUT FINANCE COST", ...exFinance },
    { kind: "section", key: "finance" },
    { kind: "total", key: "grand", label: "GRAND TOTAL COST (all-inclusive)", ...grand },
  ];
  return {
    poles,
    basisIsProduced: d.producedQty > 0,
    sections,
    layout,
    direct: directMfg,
    total: grand,
    exFinance,
    unitCost: {
      budget: poles > 0 ? grand.budget / poles : 0,
      actual: grand.actual != null && poles > 0 ? grand.actual / poles : null,
      exFinanceBudget: poles > 0 ? exFinance.budget / poles : 0,
      exFinanceActual: exFinance.actual != null && poles > 0 ? exFinance.actual / poles : null,
      directBudget: poles > 0 ? directMfg.budget / poles : 0,
      directActual: directMfg.actual != null && poles > 0 ? directMfg.actual / poles : null,
    },
    hasActuals: anyActual,
  };
}

// Everything derived from one tender's entries. `actuals` keeps the exact shape the
// Tender Budget PDF already reads (null where nothing is recorded -> shows "—"), so the
// PDF layout and its formulas are unchanged.
function computeTender(state, tender0, ctx) {
  const tender = withLiveBudget(state, tender0);
  const entries = state.tenderEntries.filter((e) => e.tenderId === tender.id);
  const ofType = (type) => entries.filter((e) => e.type === type);
  const totalFor = (type, key) => {
    const rows = ofType(type).filter((e) => e.key === key);
    return rows.length ? rows.reduce((a, e) => a + (e.amount || 0), 0) : null;
  };

  const producedQty = Number(tender.polesProduced) || 0;
  // Indirect costs are always worked out live (completed tenders follow the lists and rates too).
  const allocation = allocateTender(state, tender, ctx);

  const materialQty = {};
  for (const m of state.materials) materialQty[m.id] = totalFor("material", m.id);
  // A site supplied with ready concrete from another site (Embilipitiya) records the
  // concrete received in M3 instead of its ingredients (key "concrete_m3").
  const site = state.sites.find((s) => s.id === tender.siteId);
  const suppliedSite = !!(site && site.suppliedFrom);
  if (suppliedSite) {
    for (const m of state.materials) if (m.concreteMix) materialQty[m.id] = null;
    materialQty.concrete_m3 = totalFor("material", "concrete_m3");
  }
  const labor = {};
  for (const k of LABOR_KEYS) labor[k] = totalFor("labor", k);
  labor.indirectLabor = null; // company labour is a Site Indirect Expense now; old entries are ignored (not counted twice)
  const machine = {};
  for (const k of MACHINE_KEYS) machine[k] = totalFor("machine", k);

  const hasAnyMaterialQty = Object.values(materialQty).some((v) => v != null);
  let materialCost = null;
  const materialCostBy = {};
  let concreteCost = 0;
  if (hasAnyMaterialQty) {
    materialCost = 0;
    for (const m of state.materials) {
      const qty = materialQty[m.id] || 0;
      if (!qty) continue;
      const price = engine.getMaterialPrice(state, tender.monthId, tender.siteId, m.id);
      const cost = qty * practicalUnitDivisor(m.id, state.materialUomConversions) * price;
      materialCostBy[m.id] = cost;
      materialCost += cost;
    }
    if (suppliedSite && materialQty.concrete_m3) {
      // Concrete cost per M3 = the supplying site's ingredient cost + transport, at this
      // tender's own price month (same figures the budget used).
      const product = state.products.find((p) => p.id === tender.productId);
      const vol = (product && product.volumeM3) || 0;
      const perM3 = vol > 0 ? engine.concreteIngredientsPerM3(state, tender.monthId, tender.siteId) + engine.transportCostPerM3(state, tender.monthId, tender.siteId) : 0;
      concreteCost = materialQty.concrete_m3 * perM3;
      materialCost += concreteCost;
    }
  }

  const directLaborKeys = ["barBenders", "concreting", "mixing"];
  const hasDirectLabor = directLaborKeys.some((k) => labor[k] != null);
  const actualDirectLabor = directLaborKeys.reduce((a, k) => a + (labor[k] || 0), 0);
  // Same formula as the budget: 1% of (material + direct labour + machine); machine is carried at standard.
  const testPoleCharges = hasAnyMaterialQty || hasDirectLabor ? ((materialCost || 0) + actualDirectLabor + (MACHINE_KEYS.reduce((a, k) => a + (machine[k] || 0), 0) || (((tender.perPole || {}).machine || {}).total || 0) * (producedQty > 0 ? producedQty : Number(tender.qty) || 0))) / 100 : null;

  const pettyEntries = ofType("pettyCash");
  const pettyByKey = {};
  for (const e of pettyEntries) pettyByKey[e.key] = (pettyByKey[e.key] || 0) + (e.amount || 0);
  const pettyCashTotal = pettyEntries.reduce((a, e) => a + (e.amount || 0), 0);
  const hasSiteOverheads = pettyEntries.length > 0 || allocation.castingDays > 0;
  const siteOverheads = hasSiteOverheads ? pettyCashTotal + allocation.siteUtilities + allocation.siteSalaries + allocation.siteOther : null;

  const laborTotal = LABOR_KEYS.reduce((a, k) => a + (labor[k] || 0), 0);
  const machineTotal = MACHINE_KEYS.reduce((a, k) => a + (machine[k] || 0), 0);

  const qty = tender.qty || 0;
  const per = tender.perPole;
  const budget = {
    material: per.materialTotal * qty,
    labor: per.labor.total * qty,
    siteOverheads: per.overhead * 0.5 * qty,
    hoOverheads: per.overhead * 0.5 * qty,
  };
  budget.total = budget.material + budget.labor + budget.siteOverheads;

  // At any stage of completion (e.g. 40% of the poles made) the fair yardstick is the
  // budget for the poles produced so far = full budget x produced / tender qty.
  // Nothing entered for poles produced -> the full budget is used.
  const progressFraction = qty > 0 && producedQty > 0 ? Math.min(1, producedQty / qty) : 1;
  const budgetToDate = {
    material: budget.material * progressFraction,
    labor: budget.labor * progressFraction,
    siteOverheads: budget.siteOverheads * progressFraction,
    hoOverheads: budget.hoOverheads * progressFraction,
    total: budget.total * progressFraction,
  };

  const actual = {
    material: materialCost || 0,
    labor: laborTotal,
    siteOverheads: siteOverheads || 0,
    hoOverheads: allocation.hoShare,
    pettyCash: pettyCashTotal,
    siteUtilities: allocation.siteUtilities,
    siteSalaries: allocation.siteSalaries,
    siteOther: allocation.siteOther,
    machine: machineTotal,
  };
  actual.total = actual.material + actual.labor + actual.siteOverheads;

  const variance = actual.total - budgetToDate.total;
  const hasPeriod = allocation.castingDays > 0;
  const status = hasPeriod ? (qty > 0 && producedQty < qty ? "In progress" : "Completed") : (entries.length > 0 || producedQty > 0 ? "Incomplete" : "Awaiting actuals");
  const lastEntry = entries.reduce((a, e) => (!a || (e.createdAt || "") > (a.createdAt || "") ? e : a), null);

  const comparison = buildComparison(state, tender, {
    allocation, labor, machine, materialCost, materialCostBy, concreteCost, testPoleCharges,
    pettyByKey, pettyCashTotal, pettyCount: pettyEntries.length, producedQty, machineTotal,
    hasEntries: entries.length > 0, materialQty,
  });

  return {
    comparison,
    actuals: entries.length || hasPeriod
      ? { materialQty, materialCost, labor, machine, testPoleCharges, siteOverheads, pettyByKey, recordedAt: lastEntry?.createdAt || null }
      : null,
    allocation,
    summary: {
      status,
      producedQty,
      qty,
      progressPct: qty > 0 ? Math.min(100, (producedQty / qty) * 100) : 0,
      castingDays: allocation.castingDays,
      daysAllowed: tender.daysToComplete || null,
      firstDate: allocation.firstDate,
      lastDate: allocation.lastDate,
      budget,
      budgetToDate,
      progressFraction,
      actual,
      variance,
      variancePct: budgetToDate.total > 0 ? (variance / budgetToDate.total) * 100 : 0,
      entryCount: entries.length,
    },
  };
}

function tendersWithComputed(state) {
  const ctx = buildDayContext(state);
  return state.tenders.map((t) => {
    const c = computeTender(state, t, ctx);
    return { ...withLiveBudget(state, t), actuals: c.actuals, allocation: c.allocation, summary: c.summary, comparison: c.comparison };
  });
}

// Poles produced per site and product in one calendar month (the one site-wise
// monthly figure that stays on the Dashboard).
function siteProductionForMonth(state, year, month) {
  // A tender's poles are counted in the month its casting ended.
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const qty = new Map(); // `${siteId}|${productId}` -> poles
  for (const t of state.tenders) {
    if (!isValidDate(t.castEnd) || !t.castEnd.startsWith(prefix)) continue;
    const key = `${t.siteId}|${t.productId}`;
    qty.set(key, (qty.get(key) || 0) + (Number(t.polesProduced) || 0));
  }
  const products = state.products.filter((p) => !p.discontinued || [...qty.keys()].some((k) => k.endsWith(`|${p.id}`)));
  return {
    products: products.map((p) => ({ productId: p.id, productName: p.name, volumeM3: p.volumeM3 })),
    sites: state.sites.map((s) => {
      const rows = products.map((p) => ({ productId: p.id, qty: qty.get(`${s.id}|${p.id}`) || 0 }));
      const volume = rows.reduce((a, r) => a + r.qty * (products.find((p) => p.id === r.productId)?.volumeM3 || 0), 0);
      return { siteId: s.id, siteName: s.name, rows, total: rows.reduce((a, r) => a + r.qty, 0), volume };
    }),
  };
}

module.exports = {
  LABOR_KEYS,
  MACHINE_KEYS,
  ENTRY_TYPES,
  LEGACY_SITE_OVERHEAD_KEY,
  TENDER_RECORDED_SALARY_CATEGORY_IDS,
  isValidDate,
  periodDays,
  practicalUnitDivisor,
  tendersWithComputed,
  siteProductionForMonth,
  withLiveBudget,
  allocateTender,
  chargeDays,
  buildDayContext,
  convertOldOverheadLines,
  isOldOverheadLines,
};
