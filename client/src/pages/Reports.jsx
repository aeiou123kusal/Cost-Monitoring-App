import { useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { newReport, money } from "../utils/pdf";
import { OVERHEAD_LINES } from "../utils/tenderUnits";

const MATERIAL_ORDER = ["sand", "metal", "cement", "chemical", "water", "hts", "tor_bar", "ms_rods", "binding_wire", "mould_oil"];

const COST_ROWS = [
  { key: "materialCost", label: "Material Cost" },
  { key: "directLabor", label: "Direct Labor Cost" },
  { key: "qcIncentive", label: "Quality Based Incentive" },
  { key: "testPoleCharges", label: "Test Pole Charges" },
  { key: "machineCost", label: "Machine Cost (Line Release / Loading / Unloading)" },
  { key: "overhead", label: "Overhead (incl. HO Apportionment)" },
];

const OVERHEAD_ROWS = [
  { key: "indirectSalaries", label: "Indirect Salaries & Wages" },
  { key: "pettyCash", label: "Petty Cash Expenses" },
  { key: "utility", label: "Utility Charges" },
  { key: "hoApportionment", label: "Head Office Apportionment" },
];

export default function Reports() {
  const { activeMonthId: selectedMonthId, activeMonth: selectedMonth, showToast, reference } = useApp();
  const [busy, setBusy] = useState(null);

  async function run(key, fn) {
    setBusy(key);
    try {
      await fn();
      showToast("Report downloaded");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setBusy(null);
    }
  }

  const reports = [
    {
      key: "salaries",
      title: "1. Salary and Wages Summary",
      desc: "Salary & wage provisions by category, under each location.",
      run: () => genSalaryReport(-1, "Standing provision"),
    },
    {
      key: "utility",
      title: "2. Utility Charges — Location Wise",
      desc: "Utility provisions at each location.",
      run: () => genUtilityReport(-1, "Standing provision"),
    },
    {
      key: "stdUnitCostComparison",
      title: "3. Standard Unit Cost Comparison",
      desc: "Standard unit cost per pole for each product, compared across all sites, with a full cost breakdown per product.",
      run: () => genStdUnitCostComparisonReport(selectedMonthId, selectedMonth.label, reference),
    },
    {
      key: "tenderSummary",
      title: "4. Tender Cost Summary",
      desc: "Every tender's budget vs actual to date: production progress, casting days, labour, material, site overheads and Head Office share.",
      run: () => genTenderSummaryReport(),
    },
  ];

  return (
    <>
      <TopBar title="Reports" subtitle="Generate PDF reports (latest price list month)" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="report-list">
            {reports.map((r) => (
              <div key={r.key} className="report-item">
                <div>
                  <div className="report-item-title">{r.title}</div>
                  <div className="report-item-desc">{r.desc}</div>
                </div>
                <button className="btn btn-primary" disabled={busy === r.key} onClick={() => run(r.key, r.run)}>
                  {busy === r.key ? "Generating…" : "⎘ Download PDF"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

async function genProductionReport(monthId, monthLabel) {
  const data = await api.reportProduction(monthId);
  const r = newReport("Site-wise Production Report", monthLabel);
  const products = data[0]?.rows.map((row) => row.productName) || [];
  const head = [["Product", ...data.map((s) => s.siteName), "Total"]];
  const body = products.map((productName, i) => {
    const values = data.map((s) => s.rows[i].qty);
    const total = values.reduce((a, b) => a + b, 0);
    return [productName, ...values.map((v) => v.toLocaleString()), total.toLocaleString()];
  });
  const totalsRow = ["Total Units", ...data.map((s) => s.total.toLocaleString()), data.reduce((a, s) => a + s.total, 0).toLocaleString()];
  r.addTable({ head, body, foot: [totalsRow] });
  r.finish(`Production_Report_${monthLabel.replace(" ", "_")}.pdf`);
}

// Any category named "Fuel - ..." (Bike/Cab/Crane/JCB/Loader/Pocker/Truck Mixture, per
// seed.js's PETTY_CASH_CATEGORIES) counts as fuel - matched by name rather than a fixed
// id list so a fuel category the user adds later (Settings > add category) is picked up
// automatically too.
const isFuelCategory = (name) => /fuel/i.test(name);

async function genPettyCashReport(monthId, monthLabel) {
  const data = await api.reportPettyCash(monthId);
  const r = newReport("Category-wise Petty Cash Summary", monthLabel);
  const head = [["Category", ...data.locations.map((l) => l.name), "Total"]];

  const body = [];
  let lastFuelRowIndex = -1;
  for (const row of data.matrix) {
    const values = data.locations.map((l) => row.byLocation[l.id] || 0);
    const total = values.reduce((a, b) => a + b, 0);
    body.push([row.categoryName, ...values.map(money), money(total)]);
    if (isFuelCategory(row.categoryName)) lastFuelRowIndex = body.length - 1;
  }

  // Fuel Sub Total - inserted right after the last fuel-named category row, summing
  // every fuel category regardless of where each one falls in the list (2026-09-15).
  const boldBodyRows = [];
  if (lastFuelRowIndex >= 0) {
    const fuelRows = data.matrix.filter((row) => isFuelCategory(row.categoryName));
    const fuelByLocation = data.locations.map((l) => fuelRows.reduce((a, row) => a + (row.byLocation[l.id] || 0), 0));
    const fuelTotal = fuelByLocation.reduce((a, b) => a + b, 0);
    body.splice(lastFuelRowIndex + 1, 0, ["Fuel Sub Total", ...fuelByLocation.map(money), money(fuelTotal)]);
    boldBodyRows.push(lastFuelRowIndex + 1);
  }

  const totalsRow = ["Total", ...data.locations.map((l) => money(data.locationTotals[l.id])), money(Object.values(data.locationTotals).reduce((a, b) => a + b, 0))];
  r.addTable({ head, body, foot: [totalsRow], boldBodyRows });
  r.finish(`Petty_Cash_Summary_${monthLabel.replace(" ", "_")}.pdf`);
}

async function genSalaryReport(monthId, monthLabel) {
  const data = await api.reportSalaries(monthId);
  const r = newReport("Salary and Wages Summary", monthLabel);
  const head = [["Category", ...data.locations.map((l) => l.name), "Total"]];
  const body = data.matrix.map((row) => {
    const values = data.locations.map((l) => row.byLocation[l.id]);
    const total = values.reduce((a, b) => a + (b || 0), 0);
    return [row.categoryName, ...values.map((v) => (v === null ? "NA" : money(v))), money(total)];
  });
  const totalsRow = ["Total", ...data.locations.map((l) => money(data.locationTotals[l.id])), money(Object.values(data.locationTotals).reduce((a, b) => a + b, 0))];
  r.addTable({ head, body, foot: [totalsRow] });
  r.addNote("NA = Not Applicable at that location.");
  r.finish(`Salary_Wages_Summary_${monthLabel.replace(" ", "_")}.pdf`);
}

async function genHoSummaryReport(monthId, monthLabel) {
  const data = await api.reportHoSummary(monthId);
  const r = newReport("Head Office Cost Summary", monthLabel);
  r.addSectionTitle("HO Common Cost Pool");
  r.addTable({
    head: [["Cost Type", "Amount"]],
    body: [
      ["Salaries and Wages", money(data.hoPool.salaries)],
      ["Petty Cash Expenses", money(data.hoPool.pettyCash)],
      ["Utility Charges", money(data.hoPool.utility)],
    ],
    foot: [["Total HO Pool", money(data.hoTotal)]],
  });
  r.addSectionTitle("Apportionment to Sites (by Concrete Volume Produced)");
  r.addTable({
    head: [["Site", "Volume (m³)", "Share %", "Apportioned Amount"]],
    body: data.apportionment.map((a) => [a.siteName, a.volume.toLocaleString(), a.share.toFixed(1) + "%", money(a.amount)]),
  });
  r.finish(`HO_Cost_Summary_${monthLabel.replace(" ", "_")}.pdf`);
}

async function genUtilityReport(monthId, monthLabel) {
  const data = await api.reportUtility(monthId);
  const r = newReport("Utility Charges — Location Wise", monthLabel);
  const total = data.reduce((a, d) => a + d.amount, 0);
  r.addTable({
    head: [["Location", "Utility Charges"]],
    body: data.map((d) => [d.locationName, money(d.amount)]),
    foot: [["Total", money(total)]],
  });
  r.finish(`Utility_Charges_${monthLabel.replace(" ", "_")}.pdf`);
}

async function genFinalReport(monthId, monthLabel) {
  const data = await api.summary(monthId);
  const r = newReport("Final Costing Report", monthLabel);

  r.addSectionTitle("Site-wise Cost Category Totals");
  r.addTable({
    head: [["Cost Category", ...data.siteRows.map((s) => s.siteName), "Total"]],
    body: COST_ROWS.map((row) => [row.label, ...data.siteRows.map((s) => money(s[row.key])), money(data.totals[row.key])]),
    foot: [["Site Total Cost", ...data.siteRows.map((s) => money(s.siteTotalCost)), money(data.totals.siteTotalCost)]],
  });

  r.addSectionTitle("Cost Composition by Site (% of Site Total Cost)");
  r.addTable({
    head: [["Cost Category", ...data.siteRows.map((s) => s.siteName)]],
    body: COST_ROWS.map((row) => [
      row.label,
      ...data.siteRows.map((s) => (s.siteTotalCost ? ((s[row.key] / s.siteTotalCost) * 100).toFixed(1) + "%" : "—")),
    ]),
  });

  r.addSectionTitle("Overhead Cost Pool Breakdown by Site");
  r.addTable({
    head: [["Component", ...data.siteRows.map((s) => s.siteName)]],
    body: OVERHEAD_ROWS.map((row) => [row.label, ...data.siteRows.map((s) => money(s.overheadBreakdown[row.key]))]),
    foot: [["Total Overhead Pool", ...data.siteRows.map((s) => money(s.overheadBreakdown.total))]],
  });

  for (const site of data.siteRows.filter((s) => s.products.length > 0)) {
    r.addSectionTitle(`${site.siteName} — Unit Cost by Product`);
    r.addTable({
      head: [["Product", "Qty", "Material", "Direct Labor", "Incentive", "Test Pole", "Machine", "Overhead", "Cost / Pole"]],
      body: site.products.map((p) => [
        p.productName,
        p.qty.toLocaleString(),
        money(p.materialCost),
        money(p.directLabor),
        money(p.incentive),
        money(p.testPoleCharges),
        money(p.machineCost),
        money(p.overhead),
        money(p.perPoleCost),
      ]),
      dense: true,
    });
  }

  r.finish(`Final_Costing_Report_${monthLabel.replace(" ", "_")}.pdf`);
}

function qty(n) {
  return (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

async function genMaterialConsumptionReport(monthId, monthLabel) {
  const data = await api.reportMaterialConsumption(monthId);
  const r = newReport("Site & Product-wise Material Consumption", monthLabel);
  const materialHead = data.materials.map((m) => `${m.name} (${m.uom})`);

  const sitesWithProduction = data.bySite.filter((s) => s.rows.length > 0);
  if (sitesWithProduction.length === 0) {
    r.addNote("No production has been recorded for this month yet.");
  }

  for (const site of sitesWithProduction) {
    r.addSectionTitle(`${site.siteName} — Product-wise Consumption`);
    r.addTable({
      head: [["Product", "Qty Produced", ...materialHead]],
      body: site.rows.map((row) => [
        row.productName,
        qty(row.qty),
        ...data.materials.map((m) => qty(row.consumption[m.id])),
      ]),
      foot: [[
        "Site Total",
        qty(site.rows.reduce((a, row) => a + row.qty, 0)),
        ...data.materials.map((m) => qty(site.siteTotals[m.id])),
      ]],
      dense: true,
    });
  }

  r.addSectionTitle("Material Consumption — Site-wise Summary");
  r.addTable({
    head: [["Material", ...data.bySite.map((s) => s.siteName), "Total"]],
    body: data.materials.map((m) => [
      `${m.name} (${m.uom})`,
      ...data.bySite.map((s) => qty(s.siteTotals[m.id])),
      qty(data.grandTotals[m.id]),
    ]),
  });

  r.finish(`Material_Consumption_${monthLabel.replace(" ", "_")}.pdf`);
}

async function genStdVsActualReport(monthId, monthLabel) {
  const data = await api.stdVsActualCompare(monthId);
  const r = newReport("Std vs Actual Cost Comparison", monthLabel);

  for (const site of data.filter((s) => s.byProduct.length > 0)) {
    r.addSectionTitle(site.siteName);
    r.addTable({
      // Grouped header (2026-09-15): Variance/Variance % (actual vs std) and Average
      // Bidding Price/Margin/Margin % (bidding vs actual) are two different
      // comparisons, so they get their own labeled group rather than sitting in one
      // undifferentiated row of columns - "Product" through "Std Cost / Pole" span
      // both header rows (rowSpan) since they aren't part of either group.
      head: [
        [
          { content: "Product", rowSpan: 2 },
          { content: "Qty Produced", rowSpan: 2 },
          { content: "Actual Cost / Pole", rowSpan: 2 },
          { content: "Std Cost / Pole", rowSpan: 2 },
          { content: "Std vs Actual Variance", colSpan: 2 },
          { content: "Bidding Price vs Actual Margin", colSpan: 3 },
        ],
        ["Variance", "Variance %", "Average Bidding Price", "Margin", "Margin %"],
      ],
      body: site.byProduct.map((p) => [
        p.productName,
        p.qty.toLocaleString(),
        money(p.actualPerPole),
        money(p.stdPerPole),
        money(p.variance),
        p.variancePercent.toFixed(1) + "%",
        p.avgBiddingPrice != null ? money(p.avgBiddingPrice) : "—",
        p.margin != null ? money(p.margin) : "—",
        p.marginPercent != null ? p.marginPercent.toFixed(1) + "%" : "—",
      ]),
    });
  }

  if (data.every((s) => s.byProduct.length === 0)) {
    r.addNote("No production has been recorded for this month yet.");
  }

  // Standing disclosure (2026-09-15) - always shown, not tied to whether this month
  // had production, since it's a statement about what the comparison itself omits.
  r.addNote("Note: Finance cost has not been taken into account in this comparison.");

  r.finish(`Std_vs_Actual_${monthLabel.replace(" ", "_")}.pdf`);
}

// Standard unit cost, per product, side by side across every site - priced at this
// month's std rates (same basis as the Std Cost Catalog page, which this reuses
// directly via api.stdCostCatalog, so the two always agree). Products come out in the
// same order at every site (stdCostCatalog maps the same active-product list for each
// site), so indexing by position is safe across the whole report (2026-10-05).
async function genStdUnitCostComparisonReport(monthId, monthLabel, reference) {
  const data = await api.stdCostCatalog(monthId);
  const r = newReport("Standard Unit Cost Comparison", monthLabel);

  if (data.length === 0 || (data[0]?.products || []).length === 0) {
    r.addNote("No active products or sites are configured.");
    r.finish(`Std_Unit_Cost_Comparison_${monthLabel.replace(" ", "_")}.pdf`);
    return;
  }

  const siteNames = data.map((s) => s.siteName);
  const products = data[0].products;

  r.addSectionTitle("Standard Unit Cost Comparison — All Sites");
  r.addTable({
    head: [["Product", ...siteNames]],
    body: products.map((p, i) => [p.productName, ...data.map((s) => money(s.products[i].total))]),
    leftAlignCols: [0],
  });

  r.addNote("Figures above are the Std Total Cost / Pole (Material + Labor + Machine + Test Pole Charges + Overhead lines) at this month's material prices and the standard rates - see the per-product breakdown below for how each site's figure is made up.");

  for (let i = 0; i < products.length; i++) {
    r.addSectionTitle(`${products[i].productName} — Cost Breakdown by Site`);
    r.addTable({
      head: [["Cost Component", ...siteNames]],
      body: [
        ...MATERIAL_ORDER.map((id) => {
          const m = (reference?.materials || []).find((x) => x.id === id);
          return [m ? m.name : id, ...data.map((s) => money(s.products[i].material.byMaterial?.[id] || 0))];
        }),
        ...(data.some((s) => (s.products[i].material.transportCost || 0) > 0)
          ? [["Concrete Transport (sites without batching plant)", ...data.map((s) => money(s.products[i].material.transportCost || 0))]]
          : []),
        ["Material Total", ...data.map((s) => money(s.products[i].material.total))],
        ["Wages - Production Labor (concreting)", ...data.map((s) => money(s.products[i].labor.concreting))],
        ["Wages - Mixing Labors (Batatha only)", ...data.map((s) => money(s.products[i].labor.mixing))],
        ["Wages - Bar Benders (bending + binding)", ...data.map((s) => money(s.products[i].labor.bending + s.products[i].labor.binding))],
        ["Quality Incentives", ...data.map((s) => money(s.products[i].labor.incentive))],
        ["Machine Cost (line release, loading, unloading)", ...data.map((s) => money(s.products[i].machine.total))],
        ["Test Pole Charges", ...data.map((s) => money(s.products[i].testPoleCharges))],
        ...OVERHEAD_LINES.map((l) => [l.label, ...data.map((s) => money(s.products[i].overheadLines?.[l.key] || 0))]),
      ],
      foot: [["Std Total / Pole", ...data.map((s) => money(s.products[i].total))]],
      leftAlignCols: [0],
      dense: true,
    });
  }

  r.finish(`Std_Unit_Cost_Comparison_${monthLabel.replace(" ", "_")}.pdf`);
}

// Tender-based summary (2026-11-25): one row per tender - budget vs actual to date, same
// three categories (Material, Labor, Site Overheads) the Tender Budget PDF compares.
async function genTenderSummaryReport() {
  const tenders = await api.tenders();
  const r = newReport("Tender Cost Summary", undefined, "Tender Budget vs Actual — All Tenders");
  const n = (v) => (Number(v) || 0).toLocaleString();
  const rows = tenders.slice().reverse();

  if (rows.length === 0) {
    r.addNote("No tenders have been created yet.");
    r.finish("Tender_Cost_Summary.pdf");
    return;
  }

  r.addSectionTitle("Budget vs Actual to Date — by Tender");
  const started = rows.filter((t) => t.summary.status !== "Awaiting actuals");
  const sum = (fn) => started.reduce((a, t) => a + fn(t), 0);
  const budget = sum((t) => t.summary.budgetToDate.total);
  const actual = sum((t) => t.summary.actual.total);
  r.addTable({
    head: [["Tender No.", "Pole Type", "Site", "Status", "Produced / Qty", "Casting Days", "Budget", "Actual to Date", "Variance", "HO Share Charged"]],
    body: rows.map((t) => {
      const s = t.summary;
      const off = s.status === "Awaiting actuals";
      return [
        t.tenderNumber, t.productName, t.siteName, s.status,
        `${n(s.producedQty)} / ${n(s.qty)}`,
        `${n(s.castingDays)}${s.daysAllowed ? " / " + n(s.daysAllowed) : ""}`,
        money(s.budgetToDate.total),
        off ? "—" : money(s.actual.total),
        off ? "—" : money(s.variance),
        off ? "—" : money(s.actual.hoOverheads),
      ];
    }),
    foot: [["Total — started tenders", "", "", "", `${n(sum((t) => t.summary.producedQty))} / ${n(sum((t) => t.summary.qty))}`, "", money(budget), money(actual), money(actual - budget), money(sum((t) => t.summary.actual.hoOverheads))]],
    leftAlignCols: [0, 1, 2, 3],
    dense: true,
  });
  r.addNote("Budget and Actual cover Material, Labor and Site Overheads only (machine cost and test pole charges are not part of the comparison). Actual includes petty cash recorded plus the site's utilities and indirect salaries charged by casting days. Head Office Share is charged by casting days too, and is shown separately.");
  r.finish("Tender_Cost_Summary.pdf");
}


