// Report 2 helpers: turn the server's `comparison` object into display rows (shared by
// the on-screen table and the PDF) and the material-quantity rows.
import { actualQtyUnit, commonUnitQty, tenderMaterialsOf, concreteVolPerPole } from "./tenderUnits";

const r1 = (n) => Math.round(n * 10) / 10;

// Flat list of rows. type: section | line | subtotal | total | unit
// opts.keys       - only these sections (e.g. the Ongoing report: material, labor, petty)
// opts.totalLabel / opts.unitLabel - labels of the closing rows
export function comparisonRows(c, opts = {}) {
  const poles = c.poles || 1;
  const per = (v) => (v == null ? null : v / poles);
  const variance = (b, a) => (a == null || b == null ? null : a - b);
  const pct = (b, a) => (a == null || !(b > 0) ? null : ((a - b) / b) * 100);
  const mkRow = (type, label, budget, actual, extra = {}) => ({
    type, label, budget, actual,
    budgetPer: per(budget), actualPer: per(actual),
    variance: variance(budget, actual), variancePct: pct(budget, actual), ...extra,
  });
  const sections = opts.keys ? c.sections.filter((s) => opts.keys.includes(s.key)) : c.sections;
  const rows = [];
  for (const s of sections) {
    rows.push({ type: "section", label: s.title });
    for (const l of s.lines) rows.push(mkRow("line", l.label, l.budget, l.actual, { note: l.note || null }));
    rows.push(mkRow("subtotal", `Total — ${s.title.split(" (")[0]}`, s.budget, s.actual));
  }
  if (!opts.keys && c.layout) {
    // Completed-tender report: sections and totals in the order of c.layout.
    const rows2 = [];
    for (const item of c.layout) {
      if (item.kind === "section") {
        const s = c.sections.find((x) => x.key === item.key);
        rows2.push({ type: "section", label: s.title });
        for (const l of s.lines) rows2.push(mkRow("line", l.label, l.budget, l.actual, { note: l.note || null }));
        rows2.push(mkRow("subtotal", `Total — ${s.title.split(" (")[0]}`, s.budget, s.actual));
      } else {
        rows2.push(mkRow("total", item.label, item.budget, item.actual));
      }
    }
    const ub = c.unitCost.directBudget, ua = c.unitCost.directActual;
    rows2.push({ type: "unit", label: "DIRECT MANUFACTURING COST PER POLE (budget vs actual)", budget: null, actual: null, budgetPer: ub, actualPer: ua,
      variance: ua == null ? null : ua - ub, variancePct: ua == null || !(ub > 0) ? null : ((ua - ub) / ub) * 100 });
    const tb = c.unitCost.budget, ta = c.unitCost.actual;
    rows2.push({ type: "unit", label: "UNIT PRODUCTION COST PER POLE (all-inclusive)", budget: null, actual: null, budgetPer: tb,
      actualPer: ta, variance: ta == null ? null : ta - tb, variancePct: ta == null || !(tb > 0) ? null : ((ta - tb) / tb) * 100 });
    return rows2;
  }
  const budget = sections.reduce((a, x) => a + (x.budget || 0), 0);
  const anyActual = sections.some((x) => x.actual != null);
  const actual = anyActual ? sections.reduce((a, x) => a + (x.actual || 0), 0) : null;
  rows.push(mkRow("total", opts.totalLabel || "TOTAL COST OF TENDER", budget, actual));
  const ub = poles > 0 ? budget / poles : 0;
  const ua = actual != null && poles > 0 ? actual / poles : null;
  rows.push({
    type: "unit", label: opts.unitLabel || "UNIT PRODUCTION COST PER POLE", budget: null, actual: null,
    budgetPer: ub, actualPer: ua,
    variance: ua == null ? null : ua - ub,
    variancePct: ua == null || !(ub > 0) ? null : ((ua - ub) / ub) * 100,
  });
  return rows;
}

// Material quantities (Report 1 data): budgeted for the poles made vs actual consumed.
export function materialQtyRows(t, reference, conversions) {
  const poles = t.comparison?.poles || t.qty;
  const concreteVol = concreteVolPerPole(t, reference);
  const rows = [];
  if (concreteVol) {
    const raw = t.actuals?.materialQty?.concrete_m3;
    const budgeted = r1(concreteVol * poles);
    const actual = raw != null ? r1(raw) : null;
    rows.push({ name: "Concrete (supplied ready-mixed)", unit: "M3", budgeted, actual, variance: actual != null ? r1(actual - budgeted) : null, dec: 1 });
  }
  for (const m of tenderMaterialsOf(reference?.materials)) {
    if (concreteVol && m.concreteMix) continue;
    const perPole = t.perPole.materialQty[m.id] || 0;
    const budgeted = Math.round(commonUnitQty(m.id, perPole * poles, conversions, m.uom).qty);
    const raw = t.actuals?.materialQty?.[m.id];
    const actual = raw != null ? Math.round(raw) : null;
    rows.push({ name: m.name, unit: actualQtyUnit(m.id, m.uom), budgeted, actual, variance: actual != null ? actual - budgeted : null, dec: 0 });
  }
  return rows;
}
