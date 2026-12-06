// Core cost computation engine. Nothing here is persisted - everything is
// derived on the fly from the raw entries so the numbers are always live.
//
// Per-product unit costing (Prompt 2.docx review comments, 2026-08-23) replaced the
// original "blended site total / units produced" cost-per-pole model: a site that
// makes more than one pole type never had one true cost per pole, so it's now
// computed per (site, product) - see productCostBreakdown() below, which is the
// single source of truth computeMonthSummary() is built from.
//
// Precision (2026-09-10): every Rs. figure below (material/labor/incentive/machine/
// overhead/total costs, HO pool, petty cash & salary/utility totals, std cost catalog,
// variance) is now carried through the ENTIRE calculation chain at full floating-point
// precision - material prices keep their cents (and beyond), volumes keep their
// decimals - with no rounding at any intermediate step. round2() is no longer applied
// to these money figures at all; rounding only happens once, at the very end, in the
// display layer (client/src/utils/format.js's fmtMoney() and pdf.js's money()), which
// rounds to the nearest whole rupee for on-screen tables and PDF reports. round2() is
// still used below, but only for the figures that ARE meant to show decimals - volume
// (m3) and percentage/share values - never for a Rs. amount.

const seed = require("../data/seed");

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function sumBy(list, pred, valueFn) {
  return list.filter(pred).reduce((acc, r) => acc + valueFn(r), 0);
}

// A site with no batching plant of its own (site.suppliedFrom set - e.g. Embilipitiya,
// supplied from Kanabandi Ara) gets its ready-mix CONCRETE trucked in, so only the
// actual concrete ingredients (materials.concreteMix - sand/metal/cement/chemical/
// water) redirect to the supplying site's price. Reinforcement steel (HTS, Tor Bar, MS
// Rods) and Mould Oil are bought separately/directly by the site itself and keep their
// own price as normal (2026-09-11 correction - the original version of this redirected
// every material, which was wrong: the truck-mixer transport charge, and the price
// substitution it goes with, only ever applied to the concrete mix). This one redirect
// point is what keeps both Actual costing (productCostBreakdown, below) and the Std
// Cost Catalog (stdMaterialCost, further down) in sync.
function getMaterialPrice(state, monthId, siteId, materialId) {
  const site = state.sites.find((s) => s.id === siteId);
  const material = state.materials.find((m) => m.id === materialId);
  const redirect = !!(site && site.suppliedFrom && material && material.concreteMix);
  const effectiveSiteId = redirect ? site.suppliedFrom : siteId;
  const row = state.materialPrices.find(
    (p) => p.monthId === monthId && p.siteId === effectiveSiteId && p.materialId === materialId
  );
  return row ? row.price : 0;
}

// Per-M3 transport surcharge for a site supplied from elsewhere (0 for every other
// site). Rs./M3 = (distanceKm / fuelEfficiencyKmPerL) x fuelPriceRsPerL / truckCapacityM3
// - a full round-trip's fuel cost, spread over one truck-load of concrete - using that
// month's own editable rate (server/routes/transportSettings.js), never a live default,
// so a later fuel-price change never rewrites a past month's already-computed costs.
function transportCostPerM3(state, monthId, siteId) {
  const site = state.sites.find((s) => s.id === siteId);
  if (!site || !site.suppliedFrom) return 0;
  const rate = (state.transportSettings || []).find((t) => t.monthId === monthId && t.siteId === siteId);
  if (!rate) return 0;
  // + loading / unloading labour per M3 (2026-11-30, from the Costing Excel).
  const labour = rate.labourPerM3 || 0;
  if (!rate.fuelEfficiencyKmPerL || !rate.truckCapacityM3) return labour;
  return ((rate.distanceKm || 0) / rate.fuelEfficiencyKmPerL) * (rate.fuelPriceRsPerL || 0) / rate.truckCapacityM3 + labour;
}

// Concrete ingredients per M3 for a supplied site (Embilipitiya): the mix design x the
// supplying site's prices (the surcharge from transportCostPerM3 is added separately).
function concreteIngredientsPerM3(state, monthId, siteId) {
  let total = 0;
  for (const m of state.materials) {
    if (!m.concreteMix) continue;
    total += (seed.MIX_DESIGN_PER_M3[m.id] || 0) * getMaterialPrice(state, monthId, siteId, m.id);
  }
  return total;
}

// Quality incentive is now ONE standing rate per pole type (monthId -1 = the standing
// set, edited under Standard Cost Rates). A month's own row is only a fallback for data
// that predates this change.
function getIncentiveRate(state, monthId, productId) {
  const standing = state.incentiveRates.find((r) => r.monthId === -1 && r.productId === productId);
  if (standing) return standing.rate;
  const row = state.incentiveRates.find((r) => r.monthId === monthId && r.productId === productId);
  return row ? row.rate : 0;
}

// Discontinued products (e.g. 10M-225KG) are excluded everywhere - costing, totals,
// and reports - not just hidden from entry dropdowns. Filtering here, at the one
// place every other function reads production through, is what keeps Dashboard,
// Production, Cost Summary and the PDF reports all showing the same numbers instead
// of some screens quietly still counting a product others have hidden.
function siteProduction(state, monthId, siteId) {
  return state.production.filter((p) => {
    if (p.monthId !== monthId || p.siteId !== siteId) return false;
    const product = state.products.find((prod) => prod.id === p.productId);
    return product && !product.discontinued;
  });
}

function locationAmount(collection, monthId, locationId) {
  return sumBy(collection, (r) => r.monthId === monthId && r.locationId === locationId, (r) => r.amount || 0);
}

// Utility Charges are entered per individual account/bill (state.utility: {monthId,
// accountId, amount}), not per location directly. This rolls them up to a location
// total by way of each account's costLocationId (state.utilityAccounts, from seed.js) -
// Directors' personal bills carry costLocationId "head_office" so they land in the same
// pool as Head Office's own utility bills, per user decision (2026-09-09).
function utilityAmountForLocation(state, monthId, locationId) {
  const accountIds = state.utilityAccounts.filter((a) => a.costLocationId === locationId).map((a) => a.id);
  return sumBy(
    state.utility,
    (r) => r.monthId === monthId && accountIds.includes(r.accountId),
    (r) => r.amount || 0
  );
}

function stdMachineTotalForProduct(state, productId) {
  const rates = state.stdMachineRates.find((r) => r.productId === productId);
  if (!rates) return 0;
  return (rates.lineReleasing || 0) + (rates.loading || 0) + (rates.unloading || 0);
}

// Per-(site, product) unit cost - the single source of truth for "what does one pole
// actually cost." Only products with qty > 0 at a site appear. Steps, cross-checked
// against the user's own "PS Pole Cost Monitoring sheet.xlsx" (Lead (2) tab, 2026-08-26)
// line by line - Transport & Handling, Interest on Material and Other Statutory Payments
// don't appear in that sheet's model at all, so none of the three are computed here:
//
// Direct cost (tied to a specific product):
//  1. Material cost: fixed per-pole recipe x that month's actual material price (as before).
//  2. Direct labor: the site total of a specific set of wage categories (production/company
//     labour, line leaders, bending/binding, batching plant), allocated to each product by
//     its share of the site's total concrete volume produced that month.
//  3. Quality incentive: this month's incentive rate x actual qty - already inherently
//     per-product, no allocation needed.
//  4. Machine cost: standard Line-Release/Loading/Unloading rate (from the Std Cost
//     Catalog) x actual qty produced - nothing else added, and never folded into Overhead.
//  5. Test pole charges: (material + direct labor + incentive + machine cost) / 100 for
//     that product - matches the source sheet's Test Pole Charges formula exactly.
//
// Overhead (can't be tied to one product, allocated by volume share like direct labor):
//  6. Indirect salaries/wages: every salary category that isn't one of the direct-labor
//     categories above.
//  7. Petty cash and utility charges - each a manually-entered site total for the month.
//  8. This site's share of the Head Office common cost pool.
function productCostBreakdown(state, monthId) {
  const perSite = state.sites.map((site) => {
    const rows = siteProduction(state, monthId, site.id).filter((r) => (r.qty || 0) > 0);

    let directLaborPool = 0;
    let overheadSalaryPool = 0;
    for (const cat of state.salaryCategories) {
      if (!cat.applicable[site.id]) continue; // e.g. a category moved to Head-Office-only
      // shouldn't count any stray/orphaned row left over at a site from before the move.
      const amt = sumBy(
        state.salaries,
        (s) => s.monthId === monthId && s.locationId === site.id && s.categoryId === cat.id,
        (s) => s.amount || 0
      );
      if (seed.DIRECT_LABOR_SALARY_CATEGORY_IDS.includes(cat.id)) directLaborPool += amt;
      else overheadSalaryPool += amt;
    }
    const pettyCashTotal = locationAmount(state.pettyCash, monthId, site.id);
    const utilityTotal = utilityAmountForLocation(state, monthId, site.id);
    const overheadPoolBeforeHO = overheadSalaryPool + pettyCashTotal + utilityTotal;

    const totalVolume = rows.reduce((a, r) => {
      const product = state.products.find((p) => p.id === r.productId);
      return a + (product ? product.volumeM3 : 0) * (r.qty || 0);
    }, 0);

    const products = rows.map((r) => {
      const product = state.products.find((p) => p.id === r.productId);
      const qty = r.qty;
      const volume = (product ? product.volumeM3 : 0) * qty;
      const volumeShare = totalVolume > 0 ? volume / totalVolume : 0;

      let materialCost = 0;
      const byMaterial = {};
      if (product) {
        for (const material of state.materials) {
          const perPoleQty = product.materials[material.id] || 0;
          const price = getMaterialPrice(state, monthId, site.id, material.id);
          const cost = perPoleQty * price * qty;
          materialCost += cost;
          byMaterial[material.id] = cost; // full precision - see file header
        }
      }
      // Transport surcharge for a site with no batching plant of its own (0 for every
      // other site) - folded straight into Material Cost, not a separate cost line,
      // per user decision (2026-09-10). volume = this product's total concrete volume
      // for the qty actually produced, same figure used for volume-share allocation.
      const transportCost = transportCostPerM3(state, monthId, site.id) * volume;
      materialCost += transportCost;

      const directLabor = directLaborPool * volumeShare;
      const incentive = qty * getIncentiveRate(state, monthId, r.productId);
      const machineCost = stdMachineTotalForProduct(state, r.productId) * qty;
      const testPoleCharges = (materialCost + directLabor + incentive + machineCost) / 100;

      return {
        productId: r.productId,
        productName: product ? product.name : r.productId,
        qty,
        volume: round2(volume),
        volumeShare: round2(volumeShare * 100),
        materialCost, // full precision - only rounded to the nearest rupee at display
        transportCost, // 0 unless this site is suppliedFrom another (already folded into materialCost above)
        byMaterial,
        directLabor,
        incentive,
        testPoleCharges,
        machineCost,
        // overhead + totals are filled in once the HO pool is known, below
        overhead: 0,
        totalCost: 0,
        perPoleCost: 0,
      };
    });

    return {
      siteId: site.id,
      siteName: site.name,
      units: rows.reduce((a, r) => a + (r.qty || 0), 0),
      volume: round2(totalVolume),
      overheadPoolBeforeHO, // full precision - see file header
      overheadBreakdown: {
        indirectSalaries: overheadSalaryPool,
        pettyCash: pettyCashTotal,
        utility: utilityTotal,
        hoApportionment: 0, // filled in below, once the HO pool is known
        total: 0,
      },
      products,
    };
  });

  const hoId = state.headOffice.id;
  const hoPool = {
    salaries: locationAmount(state.salaries, monthId, hoId),
    pettyCash: locationAmount(state.pettyCash, monthId, hoId),
    utility: utilityAmountForLocation(state, monthId, hoId),
  };
  const hoTotal = Object.values(hoPool).reduce((a, b) => a + b, 0);
  const totalVolumeAllSites = perSite.reduce((a, s) => a + s.volume, 0);

  for (const site of perSite) {
    const hoShare = totalVolumeAllSites > 0 ? site.volume / totalVolumeAllSites : 0;
    site.hoApportionment = hoTotal * hoShare;
    site.hoApportionmentShare = round2(hoShare * 100);
    site.overheadPool = site.overheadPoolBeforeHO + site.hoApportionment;
    site.overheadBreakdown.hoApportionment = site.hoApportionment;
    site.overheadBreakdown.total = site.overheadPool;

    for (const p of site.products) {
      const share = (p.volumeShare || 0) / 100;
      p.overhead = site.overheadPool * share;
      p.totalCost = p.materialCost + p.directLabor + p.incentive + p.testPoleCharges + p.machineCost + p.overhead;
      p.perPoleCost = p.qty > 0 ? p.totalCost / p.qty : 0;
    }
  }

  return { bySite: perSite, hoPool, hoTotal, totalVolume: round2(totalVolumeAllSites) };
}

// Site-level roll-up of productCostBreakdown(), for pages/reports that want one row
// per site (category totals + site total cost) rather than the full per-product detail.
function computeMonthSummary(state, monthId) {
  const breakdown = productCostBreakdown(state, monthId);

  const sumField = (products, field) => products.reduce((a, p) => a + p[field], 0);

  const siteRows = breakdown.bySite.map((site) => ({
    siteId: site.siteId,
    siteName: site.siteName,
    units: site.units,
    volume: site.volume,
    materialCost: sumField(site.products, "materialCost"),
    directLabor: sumField(site.products, "directLabor"),
    qcIncentive: sumField(site.products, "incentive"),
    testPoleCharges: sumField(site.products, "testPoleCharges"),
    machineCost: sumField(site.products, "machineCost"),
    overhead: sumField(site.products, "overhead"),
    overheadBreakdown: site.overheadBreakdown,
    hoApportionment: site.hoApportionment,
    hoApportionmentShare: site.hoApportionmentShare,
    siteTotalCost: sumField(site.products, "totalCost"),
    products: site.products,
  }));

  const totals = {
    materialCost: siteRows.reduce((a, r) => a + r.materialCost, 0),
    directLabor: siteRows.reduce((a, r) => a + r.directLabor, 0),
    qcIncentive: siteRows.reduce((a, r) => a + r.qcIncentive, 0),
    testPoleCharges: siteRows.reduce((a, r) => a + r.testPoleCharges, 0),
    machineCost: siteRows.reduce((a, r) => a + r.machineCost, 0),
    overhead: siteRows.reduce((a, r) => a + r.overhead, 0),
    siteTotalCost: siteRows.reduce((a, r) => a + r.siteTotalCost, 0),
    units: siteRows.reduce((a, r) => a + r.units, 0),
    volume: round2(siteRows.reduce((a, r) => a + r.volume, 0)),
  };

  return { siteRows, hoPool: breakdown.hoPool, hoTotal: breakdown.hoTotal, totalVolume: breakdown.totalVolume, totals };
}

function productionReport(state, monthId) {
  return state.sites.map((site) => {
    const rows = state.products.map((product) => {
      const rec = state.production.find(
        (r) => r.monthId === monthId && r.siteId === site.id && r.productId === product.id
      );
      return { productId: product.id, productName: product.name, qty: rec ? rec.qty : 0 };
    });
    return { siteId: site.id, siteName: site.name, rows, total: rows.reduce((a, r) => a + r.qty, 0) };
  });
}

function pettyCashReport(state, monthId) {
  const locations = [state.headOffice, ...state.sites];
  const categories = state.pettyCashCategories;
  const matrix = categories.map((cat) => {
    const byLocation = {};
    for (const loc of locations) {
      const rec = state.pettyCash.find(
        (r) => r.monthId === monthId && r.locationId === loc.id && r.categoryId === cat.id
      );
      byLocation[loc.id] = rec ? rec.amount : 0;
    }
    return { categoryId: cat.id, categoryName: cat.name, byLocation };
  });
  const locationTotals = {};
  for (const loc of locations) {
    locationTotals[loc.id] = matrix.reduce((a, r) => a + (r.byLocation[loc.id] || 0), 0);
  }
  return { locations, matrix, locationTotals };
}

function salaryReport(state, monthId) {
  const locations = [state.headOffice, ...state.sites];
  const categories = state.salaryCategories;
  const matrix = categories.map((cat) => {
    const byLocation = {};
    for (const loc of locations) {
      if (!cat.applicable[loc.id]) {
        byLocation[loc.id] = null; // NA
        continue;
      }
      const rec = state.salaries.find(
        (r) => r.monthId === monthId && r.locationId === loc.id && r.categoryId === cat.id
      );
      byLocation[loc.id] = rec ? rec.amount : 0;
    }
    return { categoryId: cat.id, categoryName: cat.name, byLocation };
  });
  const locationTotals = {};
  for (const loc of locations) {
    locationTotals[loc.id] = matrix.reduce((a, r) => a + (r.byLocation[loc.id] || 0), 0);
  }
  return { locations, matrix, locationTotals };
}

function utilityReport(state, monthId) {
  const locations = [state.headOffice, ...state.sites];
  return locations.map((loc) => ({
    locationId: loc.id,
    locationName: loc.name,
    amount: utilityAmountForLocation(state, monthId, loc.id),
  }));
}

// Site & product-wise material consumption: how much of each raw material (Sand, Metal,
// Cement, ...) was physically used, per product, per site - qty produced x fixed per-pole recipe.
// These are physical quantities (kg, etc.), not Rs. figures, so they keep their own 2dp
// rounding regardless of the money-rounding rule above.
function materialConsumptionReport(state, monthId) {
  const bySite = state.sites.map((site) => {
    const rows = siteProduction(state, monthId, site.id)
      .filter((r) => (r.qty || 0) > 0)
      .map((r) => {
        const product = state.products.find((p) => p.id === r.productId);
        const consumption = {};
        for (const material of state.materials) {
          consumption[material.id] = round2((product?.materials[material.id] || 0) * r.qty);
        }
        return { productId: r.productId, productName: product ? product.name : r.productId, qty: r.qty, consumption };
      });

    const siteTotals = {};
    for (const material of state.materials) {
      siteTotals[material.id] = round2(rows.reduce((a, row) => a + row.consumption[material.id], 0));
    }

    return { siteId: site.id, siteName: site.name, rows, siteTotals };
  });

  const grandTotals = {};
  for (const material of state.materials) {
    grandTotals[material.id] = round2(bySite.reduce((a, s) => a + s.siteTotals[material.id], 0));
  }

  return { materials: state.materials, bySite, grandTotals };
}

// ---------------------------------------------------------------------------
// Standard Cost Computation (Prompt.docx). A "std cost" is a per-pole catalog
// cost for one product at one site: fixed standard quantities/rates, priced at
// that month's actual material prices and incentive rate (so price variance
// still shows, but quantity/labor/overhead variance is removed by definition).
// This is independent of how many poles were actually produced.
// ---------------------------------------------------------------------------

function stdMaterialCost(state, monthId, siteId, productId) {
  const product = state.products.find((p) => p.id === productId);
  let total = 0;
  const byMaterial = {};
  if (!product) return { total: 0, byMaterial, transportCost: 0 };
  for (const material of state.materials) {
    // Water included per user request (2026-08-24) - std material cost now covers
    // all 9 materials, same set as Actual Material Cost.
    // A supplied site (Embilipitiya) buys ready-mix concrete: the concrete ingredients
    // come from the mix design per M3 x the pole's concrete volume (Costing Excel).
    const site = state.sites.find((s) => s.id === siteId);
    const qty = site && site.suppliedFrom && material.concreteMix
      ? (seed.MIX_DESIGN_PER_M3[material.id] || 0) * (product.volumeM3 || 0)
      : product.materials[material.id] || 0;
    const price = getMaterialPrice(state, monthId, siteId, material.id);
    const cost = qty * price;
    total += cost;
    byMaterial[material.id] = cost; // full precision - see file header
  }
  // Same transport surcharge as Actual costing (0 for every site except one supplied
  // from elsewhere) - folded into the Material total, not a separate cost line, but
  // returned separately too so the Std Cost Catalog's material breakdown can show it
  // as its own row and still reconcile to the total (2026-09-10).
  const transportCost = transportCostPerM3(state, monthId, siteId) * (product.volumeM3 || 0);
  total += transportCost;
  return { total, byMaterial, transportCost };
}

function stdLaborCost(state, monthId, productId, siteId) {
  const rates = { ...(state.stdLaborRates.find((r) => r.productId === productId) || {}) };
  // Manual mixing wages exist only at a site with no batching plant (Batatha); every
  // other site's mixing is done by batching plant staff, already in Site Staff Salaries.
  if (siteId && !seed.MANUAL_MIXING_SITE_IDS.includes(siteId)) rates.mixing = 0;
  const directLabor = (rates.bending || 0) + (rates.binding || 0) + (rates.concreting || 0) + (rates.mixing || 0);
  const incentive = getIncentiveRate(state, monthId, productId);
  return {
    bending: rates.bending || 0,
    binding: rates.binding || 0,
    concreting: rates.concreting || 0,
    mixing: rates.mixing || 0,
    directLabor,
    incentive,
    total: directLabor + incentive,
  };
}

function stdMachineCost(state, productId) {
  const rates = state.stdMachineRates.find((r) => r.productId === productId) || {};
  const total = (rates.lineReleasing || 0) + (rates.loading || 0) + (rates.unloading || 0);
  return {
    lineReleasing: rates.lineReleasing || 0,
    loading: rates.loading || 0,
    unloading: rates.unloading || 0,
    total,
  };
}

// Standard overhead per pole = the sum of its lines (seed.STD_OVERHEAD_LINES). A row
// that has no lines yet (older data) falls back to its single fixed amount.
function stdOverheadLines(state, siteId, productId) {
  // Live (2026-12-01): worked out from today's Site Indirect + Head Office lists, absorption rates,
  // effective days and site capacity. Nothing is stored, so every report follows any change at once.
  const lines = require("./stdOverhead").liveLines(state, siteId, productId);
  return { lines, total: Object.values(lines).reduce((a, b) => a + b, 0) };
}

function stdOverheadCost(state, siteId, productId) {
  return stdOverheadLines(state, siteId, productId).total;
}

// Full std-cost break-down for one (site, product) at a given month's prices.
function computeStdCost(state, monthId, siteId, productId) {
  const material = stdMaterialCost(state, monthId, siteId, productId);
  const labor = stdLaborCost(state, monthId, productId, siteId);
  const machine = stdMachineCost(state, productId);
  // Test pole charges (2026-11-30, Costing Excel): 1% of (material + labour + machine),
  // counted once and WITHOUT the quality incentive (directLabor excludes it).
  const testPoleCharges = (material.total + labor.directLabor + machine.total) / 100;
  const overheadDetail = stdOverheadLines(state, siteId, productId);
  const overhead = overheadDetail.total;
  // Site petty cash: Rs. 200,000 per tender (seed.TENDER_PETTY_CASH_BUDGET) spread over the standard tender size.
  const pettyCash = seed.TENDER_PETTY_CASH_BUDGET / (require("./indirectModel").settings(state).stdTenderQty || 100);
  const total = material.total + labor.total + machine.total + testPoleCharges + pettyCash + overhead;
  // Same structure as the completed-tender cost report: site part, Head Office common part, finance.
  const im = require("./indirectModel");
  const frac = require("./stdOverhead").hoFractions(state, siteId);
  const split = { site: [], common: [], finance: [] };
  for (const g of seed.INDIRECT_GROUPS) {
    let site = 0, common = 0;
    for (const [k, grp] of Object.entries(im.STD_LINE_GROUP)) {
      if (grp !== g.id) continue;
      const v = Number(overheadDetail.lines[k]) || 0, f = Number(frac[k]) || 0;
      site += v * (1 - f); common += v * f;
    }
    if (g.id === "finance") { if (common > 0.000001 || site > 0.000001) split.finance.push({ id: g.id, label: g.label, amount: site + common }); continue; }
    if (site > 0.000001) split.site.push({ id: g.id, label: g.label, amount: site });
    if (common > 0.000001) split.common.push({ id: g.id, label: g.label, amount: common });
  }
  const sum = (a) => a.reduce((t, x) => t + x.amount, 0);
  const overheadSplit = { site: split.site, common: split.common, finance: split.finance, siteTotal: sum(split.site), commonTotal: sum(split.common), financeTotal: sum(split.finance) };
  return { siteId, productId, material, labor, machine, testPoleCharges, pettyCash, overhead, overheadLines: overheadDetail.lines, overheadSplit, total };
}

// Std cost catalog: every active product x every site, for the month's prices.
// Discontinued products are omitted here (nothing to plan for) but still cost out
// correctly in productCostBreakdown() if a past month actually produced them.
// A site can make a pole type only if the Site Capacity table gives it a daily average
// (2026-11-30). A site with no capacity table at all can make everything.
function siteCanMake(state, siteId, productId) {
  const cap = state.siteCapacity && state.siteCapacity[siteId];
  return !cap || !!cap[productId];
}

function stdCostCatalog(state, monthId) {
  const activeProducts = state.products.filter((p) => !p.discontinued);
  return state.sites.map((site) => ({
    siteId: site.id,
    siteName: site.name,
    products: activeProducts.filter((p) => siteCanMake(state, site.id, p.id)).map((product) => ({
      productId: product.id,
      productName: product.name,
      ...computeStdCost(state, monthId, site.id, product.id),
    })),
  }));
}

// Std vs Actual comparison, per (site, product) - each product's actual per-pole cost
// (from productCostBreakdown) against its standard catalog cost, so a site making
// several pole types gets a true comparison for each, not one blended average.
function stdVsActualComparison(state, monthId) {
  const breakdown = productCostBreakdown(state, monthId);
  return breakdown.bySite.map((site) => ({
    siteId: site.siteId,
    siteName: site.siteName,
    units: site.units,
    byProduct: site.products.map((p) => {
      const std = computeStdCost(state, monthId, site.siteId, p.productId);
      const variance = p.perPoleCost - std.total; // Rs. - full precision, see file header
      const variancePercent = std.total > 0 ? round2((variance / std.total) * 100) : 0;
      // Fixed avg bidding price (Note 9, seed.js) - not tied to this month's prices or
      // site, so margin is simply bidding price - actual unit cost. A product with no
      // entry (e.g. discontinued 10M-225KG) has no real bidding price, so avgBiddingPrice
      // comes back null rather than 0 (which would otherwise show a fake large negative
      // margin) - the report displays "—" for both in that case.
      const avgBiddingPrice = seed.AVG_BIDDING_PRICES[p.productId] ?? null;
      const margin = avgBiddingPrice != null ? avgBiddingPrice - p.perPoleCost : null;
      // Margin % is against the bidding/selling price (standard gross-margin
      // convention), not against actual cost - kept as its own figure, entirely
      // separate from variancePercent above (that one's actual-vs-std; this one's
      // bidding-vs-actual) (2026-09-15).
      const marginPercent = avgBiddingPrice ? round2((margin / avgBiddingPrice) * 100) : null;
      return {
        productId: p.productId,
        productName: p.productName,
        qty: p.qty,
        actualPerPole: p.perPoleCost,
        stdPerPole: std.total,
        variance,
        variancePercent,
        avgBiddingPrice,
        margin,
        marginPercent,
      };
    }),
  }));
}

module.exports = {
  round2,
  getMaterialPrice,
  transportCostPerM3,
  siteCanMake,
  concreteIngredientsPerM3,
  productCostBreakdown,
  computeMonthSummary,
  productionReport,
  pettyCashReport,
  salaryReport,
  utilityReport,
  materialConsumptionReport,
  stdOverheadLines,
  computeStdCost,
  stdCostCatalog,
  stdVsActualComparison,
};
