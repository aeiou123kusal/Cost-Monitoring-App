// Optional break-down of one expense (e.g. salaries by person, utility bills by account number).
// When there is at least one row, the expense amount is the total of the rows.
export default function BreakdownEditor({ rows, onChange, accountLabel = "Account / reference no." }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
  return (
    <div style={{ marginTop: 6 }}>
      {rows.length > 0 && (
        <table className="data-table" style={{ fontSize: 12, marginBottom: 6 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Description</th><th style={{ textAlign: "left" }}>{accountLabel}</th><th>Amount (Rs.)</th><th></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input className="cell-input" style={{ width: 170 }} value={r.label || ""} onChange={(e) => set(i, "label", e.target.value)} /></td>
                <td><input className="cell-input" style={{ width: 150 }} value={r.accountNo || ""} onChange={(e) => set(i, "accountNo", e.target.value)} /></td>
                <td><input type="number" min="0" step="any" className="cell-input" style={{ width: 110, textAlign: "right" }} value={r.amount ?? ""} onChange={(e) => set(i, "amount", e.target.value)} /></td>
                <td><button className="btn" type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={2} style={{ textAlign: "left" }}>Total</td><td className="mono">{Math.round(total).toLocaleString()}</td><td></td></tr></tfoot>
        </table>
      )}
      <button className="btn" type="button" onClick={() => onChange([...rows, { label: "", accountNo: "", amount: "" }])}>+ Add break-down line</button>
    </div>
  );
}
