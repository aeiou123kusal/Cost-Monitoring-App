// Std overhead per pole (2026-12-01), worked out from the Site Indirect list and the Head Office
// Common list (see lib/indirectModel.js):
//   monthly items:  (site monthly cost + Head Office share) / effective days / average production
//   per-tender items (e.g. petty cash): amount / tender quantity (indirectSettings.stdTenderQty in the catalog)
// average production per day = site capacity (Site Capacity page) - effectiveReduction (1).
// Head Office share = HO cost x the site's absorption rate. A pole type the site cannot make gets nothing.
const seed = require("../data/seed");
const im = require("./indirectModel");

function avgProduction(state, siteId, productId) {
  const cap = Number(state.siteCapacity?.[siteId]?.[productId]) || 0;
  return cap - im.settings(state).effectiveReduction;
}

// How a line changes when a tender of `qty` poles replaces the standard tender size:
// { line: newPerPole - catalogPerPole } for every line that has per-tender items at this site.
function tenderAdjust(state, siteId, qty) {
  const q = Number(qty) || 0;
  const std = im.settings(state).stdTenderQty;
  const out = {};
  if (q <= 0) return out;
  const { tender } = im.siteByLine(state, siteId);
  for (const [line, amount] of Object.entries(tender)) out[line] = amount / q - amount / std;
  return out;
}

function calc(state) {
  const rows = [];
  const set = im.settings(state);
  for (const site of state.sites) {
    const own = im.siteByLine(state, site.id);
    const ho = im.hoShareByLine(state, site.id);
    for (const product of state.products) {
      const eff = avgProduction(state, site.id, product.id);
      const lines = {};
      for (const l of seed.STD_OVERHEAD_LINES) {
        const monthly = (own.month[l.key] || 0) + (ho.byLine[l.key] || 0);
        const perTender = own.tender[l.key] || 0;
        lines[l.key] = eff > 0 ? monthly / set.effectiveDays / eff + perTender / set.stdTenderQty : 0;
      }
      rows.push({ siteId: site.id, productId: product.id, lines });
    }
  }
  return rows;
}

// Writes the calculated lines into state.stdOverheadRates (the rates the catalog and the
// tender budgets read). tenderBasis marks rows whose per-tender lines can be re-worked per tender.
function apply(state, nextId) {
  const rows = calc(state);
  for (const u of rows) {
    const amount = Object.values(u.lines).reduce((a, b) => a + b, 0);
    const row = state.stdOverheadRates.find((r) => r.siteId === u.siteId && r.productId === u.productId);
    if (row) { row.lines = u.lines; row.amount = amount; row.pettyPerTender = true; }
    else state.stdOverheadRates.push({ id: nextId(state.stdOverheadRates), siteId: u.siteId, productId: u.productId, amount, lines: u.lines, pettyPerTender: true });
  }
  return rows.length;
}

// One pole's std overhead lines worked out live from today's lists, rates and capacity, for a tender of
// `qty` poles (per-tender items are divided by that tender's own quantity).
function liveLines(state, siteId, productId, qty) {
  const set = im.settings(state);
  const own = im.siteByLine(state, siteId);
  const ho = im.hoShareByLine(state, siteId);
  const eff = avgProduction(state, siteId, productId);
  const q = Number(qty) > 0 ? Number(qty) : set.stdTenderQty;
  const lines = {};
  for (const l of seed.STD_OVERHEAD_LINES) {
    const monthly = (own.month[l.key] || 0) + (ho.byLine[l.key] || 0);
    lines[l.key] = eff > 0 ? monthly / set.effectiveDays / eff + (own.tender[l.key] || 0) / q : 0;
  }
  return lines;
}

// Share of each std overhead line (per pole) that is the Head Office part (the rest is the site's own).
// Finance cost is always Head Office. Stored on a tender when it is assigned.
function hoFractions(state, siteId) {
  const own = im.siteByLine(state, siteId).month;
  const ho = im.hoShareByLine(state, siteId).byLine;
  const out = {};
  for (const l of seed.STD_OVERHEAD_LINES) {
    const a = own[l.key] || 0, b = ho[l.key] || 0;
    out[l.key] = l.key === "financeCost" ? 1 : a + b > 0 ? b / (a + b) : 0;
  }
  return out;
}

module.exports = { calc, apply, avgProduction, tenderAdjust, hoFractions, liveLines };
