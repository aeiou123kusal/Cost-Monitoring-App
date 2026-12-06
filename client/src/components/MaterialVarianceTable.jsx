import { fmtNumber } from "../utils/format";
import { actualQtyUnit, commonUnitQty, tenderMaterialsOf } from "../utils/tenderUnits";

const r1 = (n) => Math.round(n * 10) / 10;

// Budgeted material requirement vs actual consumption recorded so far, per material.
// Budgeted and actual are both whole units; variance = actual - budgeted (negative =
// under budget). Same rounding the Tender Budget PDF uses.
export default function MaterialVarianceTable({ tender, materials, conversions, concreteVol }) {
  const list = tenderMaterialsOf(materials).filter((m) => !(concreteVol && m.concreteMix));
  const rows = list.map((m) => {
    const perPole = tender.perPole.materialQty[m.id] || 0;
    const common = commonUnitQty(m.id, perPole * tender.qty * (tender.summary?.progressFraction ?? 1), conversions, m.uom);
    const budgeted = Math.round(common.qty);
    const rawActual = tender.actuals?.materialQty?.[m.id];
    const actual = rawActual != null ? Math.round(rawActual) : null;
    const variance = actual != null ? actual - budgeted : null;
    return { m, unit: actualQtyUnit(m.id, m.uom), budgeted, actual, variance };
  });

  if (concreteVol) {
    const budgeted = r1(concreteVol * tender.qty * (tender.summary?.progressFraction ?? 1));
    const rawActual = tender.actuals?.materialQty?.concrete_m3;
    const actual = rawActual != null ? r1(rawActual) : null;
    rows.unshift({ m: { id: "concrete_m3", name: "Concrete (supplied)" }, unit: "M³", budgeted, actual, variance: actual != null ? r1(actual - budgeted) : null });
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Material</th>
            <th>Budgeted (for poles made)</th>
            <th>Actual Consumed</th>
            <th>Variance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.m.id}>
              <td className="row-label">{r.m.name}</td>
              <td className="mono">{fmtNumber(r.budgeted)} {r.unit}</td>
              <td className="mono">{r.actual != null ? `${fmtNumber(r.actual)} ${r.unit}` : "—"}</td>
              <td className="mono" style={{ color: r.variance == null ? undefined : r.variance > 0 ? "var(--red)" : "var(--green)" }}>
                {r.variance != null ? `${r.variance > 0 ? "+" : ""}${fmtNumber(r.variance)} ${r.unit}` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
