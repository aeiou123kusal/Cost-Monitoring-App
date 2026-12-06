import { newReport, money } from "./pdf";
import { fmtNumber } from "./format";
import { fmtDate } from "./tenderUnits";
import { comparisonRows, materialQtyRows } from "./costComparison";
import { signatureBlock } from "./signatures";

const dash = "—";
const mny = (v) => (v == null ? dash : money(v));
const signed = (v) => (v == null ? dash : (v > 0 ? "+" : v < 0 ? "-" : "") + money(Math.abs(v)));
const signedPct = (v) => (v == null ? dash : (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v).toFixed(1) + "%");

// Tender cost comparison (budget vs actual unit production cost), two versions:
//   mode "ongoing"   - Material, Labour and Petty Cash only (no overheads) - the report
//                      printed for an ongoing tender once the site results are entered.
//   mode "completed" - every cost category, incl. machine and the indirect expenses
//                      (overheads, head office, finance cost, ...) - the final unit cost.
export function buildCostComparisonPdf(t, reference, conversions, mode = "completed") {
  const progress = mode === "progress"; // site progress report: % completion basis, with signature spaces
  const ongoing = mode === "ongoing" || progress;
  const pi = t.progressInfo || {};
  const c = t.comparison;
  const s = t.summary;
  const r = newReport(
    progress ? `TENDER PROGRESS REPORT — ${t.tenderNumber}` : ongoing ? `ONGOING TENDER COMPARISON — ${t.tenderNumber}` : `COMPLETED TENDER COST REPORT — ${t.tenderNumber}`,
    undefined,
    progress ? "Budget vs Actual to date — % of completion basis (Material, Labour & Petty Cash)" : ongoing ? "Budget vs Actual — Material, Labour & Petty Cash (overheads not included)" : "Budget vs Actual Unit Production Cost — All Cost Categories"
  );
  const supMgr = [t.siteSupervisor, t.siteManager].filter(Boolean).join(" / ");
  const statusText = ongoing ? "Ongoing" : `Completed${t.completedAt ? " on " + fmtDate(t.completedAt.slice(0, 10)) : ""}`;

  r.addSectionTitle("Tender Details");
  r.addTable({
    head: [["Field", "Detail", "Field", "Detail"]],
    body: [
      ["Tender Number", t.tenderNumber, "Award Date", fmtDate(t.awardDate)],
      ["Pole Type", t.productName, "Manufacturing Site", t.siteName],
      ["Tender Quantity", fmtNumber(t.qty) + " poles", "Poles Produced", s.producedQty ? fmtNumber(s.producedQty) + " poles" : dash],
      ["First Pole Casting Date", fmtDate(s.firstDate), "Last Pole Casting Date", fmtDate(s.lastDate)],
      ["Casting Days", s.castingDays ? fmtNumber(s.castingDays) + " days" : dash, "Time to Complete", t.daysToComplete ? fmtNumber(t.daysToComplete) + " days" : dash],
      ["Site Assign Date", fmtDate(t.siteAssignDate), "Site Supervisor / Site Manager", supMgr || dash],
      progress ? ["Figures up to", fmtDate(pi.asAt), "% of Completion", `${(pi.pct || 0).toFixed(1)}% (${fmtNumber(pi.produced)} of ${fmtNumber(pi.qty)} poles)`] : ["Status", statusText, "Costs shown for", fmtNumber(c.poles) + (c.basisIsProduced ? " poles produced" : " poles (tender quantity)")],
    ],
    leftCols: [0, 2],
    leftAlignCols: [0, 2],
    dense: true,
  });

  const rows = comparisonRows(c, ongoing ? { keys: ["material", "labor", "petty"], totalLabel: "TOTAL — MATERIAL, LABOUR & PETTY CASH", unitLabel: "COST PER POLE — MATERIAL, LABOUR & PETTY CASH" } : {});
  const W = r.usableWidth;
  const colStyles = { 0: { cellWidth: W * 0.34 }, 1: { cellWidth: W * 0.11 }, 2: { cellWidth: W * 0.12 }, 3: { cellWidth: W * 0.11 }, 4: { cellWidth: W * 0.12 }, 5: { cellWidth: W * 0.14 }, 6: { cellWidth: W * 0.06 } };
  const cells = (x) => [
    x.label + (x.note ? " *" : ""),
    x.type === "line" && x.budget == null ? dash : mny(x.budgetPer),
    x.type === "unit" || x.budget == null ? dash : mny(x.budget),
    mny(x.actualPer),
    x.type === "unit" ? dash : mny(x.actual),
    (x.budget == null && x.type !== "unit") || x.noBudget ? dash : signed(x.variance),
    (x.budget == null && x.type !== "unit") || x.noBudget ? dash : signedPct(x.variancePct),
  ];
  const headFor = (title) => [[title, "Budget / Pole", "Budget Total", "Actual / Pole", "Actual Total", "Variance (Actual - Budget)", "Var %"]];

  r.ensure(60);
  r.addSectionTitle("Cost Comparison — Budget vs Actual");
  // One table per cost section, each with its own heading row and total, so a section
  // never starts at the very bottom of a page.
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type === "section") {
      const title = rows[i].label;
      const lines = [];
      let j = i + 1;
      while (rows[j].type === "line") { lines.push(rows[j]); j++; }
      const sub = rows[j];
      r.ensure(50 + Math.min(lines.length, 4) * 17);
      r.addTable({
        head: headFor(title),
        body: lines.map(cells),
        foot: [cells(sub)],
        leftAlignCols: [0],
        dense: true,
        columnStyles: colStyles,
      });
      r.cursorY -= 8;
      i = j + 1;
    } else {
      // consecutive total / unit rows go in one table
      const group = [];
      while (i < rows.length && rows[i].type !== "section") { group.push(rows[i]); i++; }
      r.ensure(40 + group.length * 17);
      r.addTable({
        head: headFor(i >= rows.length ? (ongoing ? "TOTAL & COST PER POLE" : "TOTAL COST & UNIT COST") : "SUB-TOTAL"),
        body: [],
        foot: group.map(cells),
        leftAlignCols: [0],
        dense: true,
        columnStyles: colStyles,
      });
      r.cursorY -= 8;
    }
  }

  // Material quantities
  const qtyRows = materialQtyRows(t, reference, conversions);
  r.ensure(110);
  r.addSectionTitle("Material Consumption — Quantities");
  r.addTable({
    head: [["Material", "Unit", "Budgeted (poles made)", "Actual Consumed", "Variance"]],
    body: qtyRows.map((q) => [
      q.name, q.unit, fmtNumber(q.budgeted, q.dec),
      q.actual == null ? dash : fmtNumber(q.actual, q.dec),
      q.variance == null ? dash : (q.variance > 0 ? "+" : "") + fmtNumber(q.variance, q.dec),
    ]),
    leftAlignCols: [0, 1],
    dense: true,
  });
  r.addNote("Variance = Actual - Budget (a negative figure is under budget).");
  const notes = [];
  if (!ongoing && c.sections.some((x) => x.lines.some((l) => l.note))) notes.push("* Machine cost is not reported by the sites, so it is carried at the standard rate on both sides.");
  if (progress) {
    notes.push(`Budget = the standard cost frozen when the tender was assigned, for the ${fmtNumber(pi.produced)} poles produced (${(pi.pct || 0).toFixed(1)}% of the tender). The petty cash budget is one amount per tender and is taken in the same proportion. Actuals are the figures recorded by the site (${pi.by || "-"}) up to ${fmtDate(pi.asAt)}.${pi.note ? " Note: " + pi.note : ""}`);
  } else if (ongoing) {
    notes.push("Budget = the standard cost frozen when the tender was assigned, for the poles costed. This report covers Material, Labour and Petty Cash only. Machine cost, test pole charges and all indirect expenses (overheads, head office, finance cost) are in the Completed Tenders report.");
  } else {
    notes.push("Budget = the standard cost frozen when the tender was assigned, for the poles costed. Indirect expenses are budgeted at the standard overhead per pole; the actual is charged per working day (Mon-Sat) of the casting period: monthly amount / effective working days per month; Head Office / common costs are charged at each site's absorption rate.");
  }
  notes.forEach((n) => r.addNote(n));
  if (progress) signatureBlock(r, "Site representatives — progress meeting", [{ role: "Site Supervisor", name: t.siteSupervisor }, { role: "Site Manager", name: t.siteManager }, { role: "Site Administrator", name: t.siteAdmin }, { role: "Head Office representative" }]);

  r.finish(`${progress ? "Tender_Progress_Report" : ongoing ? "Ongoing_Tender_Comparison" : "Completed_Tender_Cost_Report"}_${t.tenderNumber.replace(/[^a-zA-Z0-9]+/g, "_")}.pdf`);
}
