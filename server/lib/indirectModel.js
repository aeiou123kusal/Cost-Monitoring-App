// Indirect cost set-up (2026-12-01): ONE list of site indirect items, ONE list of Head Office
// common items, and the settings that decide how they are absorbed.
//   state.indirectSettings = { workingDays, effectiveDays, effectiveReduction, stdTenderQty,
//                              absorption: { siteId: percent }, history: [...] }
//   state.hoCommon         = [{ id, name, line, group: "common"|"finance", amount, breakdown }]
//   state.siteIndirect     = [{ id, siteId, line, description, basis: "month"|"tender", amount, breakdown }]
// breakdown = [{ id, label, accountNo, amount }]; when present the item amount is their sum.
// Head Office cost reaches a site as: HO total x that site's absorption rate.
const seed = require("../data/seed");

// The cost lines a site item can belong to (same keys as seed.STD_OVERHEAD_LINES).
const SITE_LINES = [
  { key: "staffSalaries", label: "Staff Salaries", group: "staff", kind: "salary" },
  { key: "batchingOperator", label: "Batching Plant - Operator", group: "batching", kind: "salary" },
  { key: "batchingHelper", label: "Batching Plant - Helper", group: "batching", kind: "salary" },
  { key: "utility", label: "Utility Charges", group: "utility", kind: "utility" },
  { key: "companyLabour", label: "Indirect Labors (Company)", group: "labour", kind: "salary" },
  { key: "security", label: "Security Salaries", group: "security", kind: "salary" },
];
// The categories a Head Office common expense can be filed under (drop-down on the Head Office page).
const HO_LINES = [
  { key: "staffSalaries", label: "Staff Salaries" },
  { key: "security", label: "Security Expenses" },
  { key: "welders", label: "Group Welders Salaries" },
  { key: "hoPettyCash", label: "Main / Petty Cash Expenses" },
  { key: "utility", label: "Utility Charges" },
  { key: "companyLabour", label: "Head Office Labors" },
  { key: "depreciation", label: "Depreciation Allowance" },
  { key: "financeCost", label: "Finance Cost" },
];
// Lines never allocated as indirect cost: site petty cash is recorded on the tender and reported
// as its own section.
const ACTUAL_SKIP_SITE_LINES = ["pettyCash"]; // site petty cash is its own report section, not an indirect expense
// Group a Head Office line is reported under (matches seed.INDIRECT_GROUPS).
const HO_LINE_GROUP = {
  staffSalaries: "staff", companyLabour: "labour", utility: "utility", hoPettyCash: "hoPetty",
  security: "security", financeCost: "finance", welders: "welders", depreciation: "depreciation",
};

// Report group of each std overhead line (used for the indirect BUDGET by group).
const STD_LINE_GROUP = {
  staffSalaries: "staff", batchingOperator: "batching", batchingHelper: "batching", utility: "utility",
  hoPettyCash: "hoPetty", security: "security", financeCost: "finance", welders: "welders",
  depreciation: "depreciation", companyLabour: "labour",
};

function defaults(st) {
  const inp = st.stdOverheadInputs || seed.STD_OVERHEAD_INPUTS;
  const absorption = {};
  for (const s of st.sites) absorption[s.id] = 20;
  const settings = {
    workingDays: 25,
    effectiveDays: 20,
    effectiveReduction: Number(inp.effectiveReduction) || 1,
    stdTenderQty: Number(inp.stdTenderQty) || 100,
    absorption,
    history: [],
  };
  let id = 1;
  const hoCommon = (inp.ho || []).map((it) => ({
    id: id++, name: it.name, line: it.line, group: it.line === "financeCost" ? "finance" : "common", amount: Number(it.amount) || 0, breakdown: [],
  }));
  id = 1;
  const siteIndirect = [];
  for (const s of st.sites) {
    const vals = (inp.sites || {})[s.id] || {};
    for (const l of SITE_LINES) {
      const amount = Number(vals[l.key]) || 0;
      if (!amount) continue;
      siteIndirect.push({ id: id++, siteId: s.id, line: l.key, description: l.label, basis: l.key === "pettyCash" ? "tender" : "month", amount, breakdown: [] });
    }
  }
  return { settings, hoCommon, siteIndirect };
}

const num = (v) => Number(v) || 0;
function itemAmount(it) {
  return it.breakdown && it.breakdown.length ? it.breakdown.reduce((a, b) => a + num(b.amount), 0) : num(it.amount);
}

function settings(st) {
  const s = st.indirectSettings || {};
  return {
    workingDays: num(s.workingDays) || 25,
    effectiveDays: num(s.effectiveDays) || 20,
    effectiveReduction: s.effectiveReduction === undefined ? 1 : num(s.effectiveReduction),
    stdTenderQty: num(s.stdTenderQty) || 100,
    absorption: s.absorption || {},
    history: s.history || [],
  };
}
function rate(st, siteId) {
  const a = settings(st).absorption[siteId];
  return (a === undefined ? 20 : num(a)) / 100;
}
const isFinance = (it) => it.group === "finance" || it.line === "financeCost";

function hoTotals(st) {
  let common = 0, finance = 0;
  for (const it of st.hoCommon || []) (isFinance(it) ? (finance += itemAmount(it)) : (common += itemAmount(it)));
  return { common, finance };
}

// A site's Head Office share by std line (monthly Rs.), with the common / finance totals.
function hoShareByLine(st, siteId) {
  const r = rate(st, siteId);
  const byLine = {};
  let common = 0, finance = 0;
  for (const it of st.hoCommon || []) {
    const v = itemAmount(it) * r;
    byLine[it.line] = (byLine[it.line] || 0) + v;
    if (isFinance(it)) finance += v; else common += v;
  }
  return { byLine, common, finance, rate: r };
}

// A site's own items summed by line: monthly ones and per-tender ones.
function siteByLine(st, siteId) {
  const month = {}, tender = {};
  for (const it of st.siteIndirect || []) {
    if (it.siteId !== siteId) continue;
    const t = it.basis === "tender" ? tender : month;
    t[it.line] = (t[it.line] || 0) + itemAmount(it);
  }
  return { month, tender };
}

// Items charged to a tender's ACTUAL cost (monthly amounts, ready to be spread over days).
function actualSiteItems(st, siteId) {
  const out = [];
  for (const it of st.siteIndirect || []) {
    if (it.siteId !== siteId || it.basis === "tender" || ACTUAL_SKIP_SITE_LINES.includes(it.line)) continue;
    const l = SITE_LINES.find((x) => x.key === it.line);
    const amount = itemAmount(it);
    if (!amount) continue;
    out.push({ key: `site_${it.id}`, label: it.description || (l ? l.label : it.line), kind: l ? l.kind : "other", group: l ? l.group : "staff", amount });
  }
  return out;
}
function actualHoItems(st, siteId) {
  const r = rate(st, siteId);
  const pct = Math.round(r * 1000) / 10;
  const out = [];
  for (const it of st.hoCommon || []) {
    const amount = itemAmount(it) * r;
    if (!amount) continue;
    out.push({ key: `ho_${it.id}`, label: `${it.name} - Head Office share (${pct}%)`, kind: "other", group: HO_LINE_GROUP[it.line] || "staff", amount });
  }
  return out;
}

module.exports = { STD_LINE_GROUP, HO_LINES, SITE_LINES, ACTUAL_SKIP_SITE_LINES, HO_LINE_GROUP, defaults, itemAmount, settings, rate, hoTotals, hoShareByLine, siteByLine, actualSiteItems, actualHoItems };
