import { Fragment, useState } from "react";

const money = (v) => Math.round(Number(v) || 0).toLocaleString();

// Read-only table: one row per expense category with its subtotal. Click a category to see its lines,
// and a line that has a break-down to see the break-down (people, account numbers...).
export default function ExpenseSummary({ categories, items, catOf, nameKey, refLabel = "Reference", extra }) {
  const [openCat, setOpenCat] = useState({});
  const [openLine, setOpenLine] = useState({});
  const known = new Set(categories.map((c) => c.key));
  const cats = items.some((i) => !known.has(catOf(i))) ? [...categories, { key: "__other", label: "Other" }] : categories;
  const key = (i) => (known.has(catOf(i)) ? catOf(i) : "__other");
  const total = items.reduce((a, i) => a + (Number(i.amount) || 0), 0);
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Expense category</th><th>Lines</th><th>Amount (Rs. / month)</th></tr></thead>
        <tbody>
          {cats.map((c) => {
            const rows = items.filter((i) => key(i) === c.key);
            const sub = rows.reduce((a, i) => a + (Number(i.amount) || 0), 0);
            const can = rows.length > 0;
            return (
              <Fragment key={c.key}>
                <tr onClick={() => can && setOpenCat((o) => ({ ...o, [c.key]: !o[c.key] }))} style={{ cursor: can ? "pointer" : "default", fontWeight: 700 }}>
                  <td style={{ textAlign: "left" }}>{can ? (openCat[c.key] ? "▾" : "▸") : "·"} {c.label}</td>
                  <td>{rows.length || "-"}</td>
                  <td className="mono">{can ? money(sub) : "-"}</td>
                </tr>
                {openCat[c.key] && rows.map((i) => (
                  <Fragment key={i.id}>
                    <tr style={{ fontSize: 13, background: "var(--surface-alt, #f7f8fa)" }}>
                      <td style={{ textAlign: "left", paddingLeft: 28 }}>
                        {i[nameKey]}
                        {i.basis === "tender" && <span style={{ fontSize: 11, color: "var(--ink-muted)" }}> (per tender)</span>}
                        {i.hasBreakdown && <button className="btn" style={{ marginLeft: 8, padding: "0 6px" }} onClick={() => setOpenLine((o) => ({ ...o, [i.id]: !o[i.id] }))}>{openLine[i.id] ? "▾" : "▸"} {i.breakdown.length} details</button>}
                      </td>
                      <td></td>
                      <td className="mono">{money(i.amount)}</td>
                    </tr>
                    {openLine[i.id] && (i.breakdown || []).map((b, n) => (
                      <tr key={n} style={{ fontSize: 12, color: "var(--ink-muted)", background: "var(--surface-alt, #f7f8fa)" }}>
                        <td style={{ textAlign: "left", paddingLeft: 52 }}>↳ {b.label}{b.accountNo ? ` — ${refLabel}: ${b.accountNo}` : ""}</td>
                        <td></td>
                        <td className="mono">{money(b.amount)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </Fragment>
            );
          })}
          {extra}
        </tbody>
        <tfoot><tr><td style={{ textAlign: "left" }}>Total entered</td><td></td><td className="mono">{money(total)}</td></tr></tfoot>
      </table>
    </div>
  );
}
