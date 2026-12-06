import { Fragment, useState } from "react";

const money = (v) => Math.round(Number(v) || 0).toLocaleString();
const sumRows = (rows) => (rows || []).reduce((a, r) => a + (Number(r.amount) || 0), 0);

// Inline expense editor (no pop-ups). One block per expense category; every row is typed directly
// in the table. A row shows a Save button as soon as something in it is changed.
//   categories : [{ key, label, hint? }]            fixed list, comes from the expense categories
//   items      : saved items; catOf(item) tells which category an item belongs to
//   nameKey    : "description" | "name"             field that holds the row's text
//   blank(cat) : returns the starting values of a new row for that category
//   onSave(draft) -> Promise, onDelete(item) -> Promise
//   refLabel(cat) : heading of the reference column in the break-down (e.g. "Account number")
export default function ExpenseGrid({ categories: cats0, items, catOf, nameKey, blank, onSave, onDelete, refLabel }) {
  const [drafts, setDrafts] = useState({});   // id (or "new-n") -> edited copy
  const [fresh, setFresh] = useState([]);     // rows added but not saved yet
  const [open, setOpen] = useState({});       // id -> break-down shown
  const [busy, setBusy] = useState(null);

  // items whose category is not in the list still show, under "Other"
  const known = new Set(cats0.map((c) => c.key));
  const hasOther = items.some((it) => !known.has(catOf(it)));
  const categories = hasOther ? [...cats0, { key: "__other", label: "Other" }] : cats0;
  const catKey = (it) => (known.has(catOf(it)) ? catOf(it) : "__other");
  const draftOf = (it) => drafts[it.id] || null;
  const change = (id, base, patch) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] || base), ...patch } }));
  const addRow = (cat) => {
    const id = "new-" + Date.now() + Math.random().toString(36).slice(2, 5);
    setFresh((f) => [...f, { id, cat: cat.key, ...blank(cat), breakdown: [], amount: "" }]);
    setOpen((o) => ({ ...o, [id]: false }));
  };

  async function save(row, isNew) {
    setBusy(row.id);
    try {
      await onSave({ ...row, id: isNew ? null : row.id });
      if (isNew) setFresh((f) => f.filter((x) => x.id !== row.id));
      else setDrafts((d) => { const n = { ...d }; delete n[row.id]; return n; });
    } catch { /* the page shows the error */ } finally { setBusy(null); }
  }
  const discard = (row, isNew) => {
    if (isNew) setFresh((f) => f.filter((x) => x.id !== row.id));
    else setDrafts((d) => { const n = { ...d }; delete n[row.id]; return n; });
  };

  // Plain function (not a component) so typing does not remount the inputs and lose focus.
  function renderRow({ base, isNew, cat }) {
    const row = isNew ? base : draftOf(base) || base;
    const dirty = isNew || !!draftOf(base);
    const hasBd = (row.breakdown || []).length > 0;
    const amount = hasBd ? sumRows(row.breakdown) : row.amount;
    const upd = (patch) => (isNew ? setFresh((f) => f.map((x) => (x.id === row.id ? { ...x, ...patch } : x))) : change(row.id, base, patch));
    const setBd = (rows) => upd({ breakdown: rows });
    const bd = row.breakdown || [];
    const canSave = String(row[nameKey] || "").trim() && Number(amount) >= 0 && String(amount) !== "";
    return (
      <Fragment>
        <tr style={dirty ? { background: "var(--warn-soft, #fff8e1)" } : undefined}>
          <td style={{ textAlign: "left", paddingLeft: 24 }}>
            <input className="cell-input" style={{ width: "100%", minWidth: 200 }} placeholder={`e.g. ${cat.label}`} value={row[nameKey] || ""} onChange={(e) => upd({ [nameKey]: e.target.value })} />
          </td>
          <td>
            <input type="number" min="0" step="any" className="cell-input" style={{ width: 130, textAlign: "right" }} disabled={hasBd} title={hasBd ? "Total of the break-down lines" : ""} value={hasBd ? Math.round(amount) : (row.amount ?? "")} onChange={(e) => upd({ amount: e.target.value })} />
          </td>
          <td style={{ whiteSpace: "nowrap" }}>
            <button className="btn" type="button" onClick={() => setOpen((o) => ({ ...o, [row.id]: !o[row.id] }))}>{open[row.id] || hasBd ? (open[row.id] ? "▾" : "▸") : "+"} Break-down{hasBd ? ` (${bd.length})` : ""}</button>
          </td>
          <td style={{ whiteSpace: "nowrap" }}>
            {dirty && <button className="btn btn-primary" disabled={!canSave || busy === row.id} onClick={() => save(row, isNew)}>Save</button>}{" "}
            {dirty && <button className="btn" onClick={() => discard(row, isNew)}>{isNew ? "Cancel" : "Undo"}</button>}
            {!isNew && !dirty && <button className="btn btn-danger" onClick={() => onDelete(base)}>Delete</button>}
          </td>
        </tr>
        {open[row.id] && (
          <tr><td colSpan={4} style={{ padding: "4px 12px 10px 48px", background: "var(--surface-alt, #f7f8fa)" }}>
            <table className="data-table" style={{ fontSize: 12, width: "auto" }}>
              <thead><tr><th style={{ textAlign: "left" }}>Description</th><th style={{ textAlign: "left" }}>{refLabel(cat)}</th><th>Amount (Rs.)</th><th></th></tr></thead>
              <tbody>
                {bd.map((b, i) => (
                  <tr key={i}>
                    <td><input className="cell-input" style={{ width: 200 }} value={b.label || ""} onChange={(e) => setBd(bd.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></td>
                    <td><input className="cell-input" style={{ width: 160 }} value={b.accountNo || ""} onChange={(e) => setBd(bd.map((x, j) => (j === i ? { ...x, accountNo: e.target.value } : x)))} /></td>
                    <td><input type="number" min="0" step="any" className="cell-input" style={{ width: 120, textAlign: "right" }} value={b.amount ?? ""} onChange={(e) => setBd(bd.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} /></td>
                    <td><button className="btn" type="button" onClick={() => setBd(bd.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
              {bd.length > 0 && <tfoot><tr><td colSpan={2} style={{ textAlign: "left" }}>Total</td><td className="mono">{money(sumRows(bd))}</td><td></td></tr></tfoot>}
            </table>
            <button className="btn" type="button" style={{ marginTop: 6 }} onClick={() => setBd([...bd, { label: "", accountNo: "", amount: "" }])}>+ Add break-down line</button>
            <span style={{ fontSize: 11, color: "var(--ink-muted)", marginLeft: 10 }}>When break-down lines exist, the row amount is their total.</span>
          </td></tr>
        )}
      </Fragment>
    );
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Expense</th><th>Amount (Rs.)</th><th></th><th></th></tr></thead>
        <tbody>
          {categories.map((cat) => {
            const rows = items.filter((it) => catKey(it) === cat.key);
            const mine = fresh.filter((f) => f.cat === cat.key);
            const total = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
            return (
              <Fragment key={cat.key}>
                <tr style={{ background: "var(--surface-alt, #eef0f3)", fontWeight: 700 }}>
                  <td style={{ textAlign: "left" }}>{cat.label}{cat.hint && <span style={{ fontWeight: 400, fontSize: 11, color: "var(--ink-muted)", marginLeft: 8 }}>{cat.hint}</span>}</td>
                  <td className="mono">{money(total)}</td>
                  <td colSpan={2} style={{ textAlign: "right" }}><button className="btn" onClick={() => addRow(cat)}>+ Add line</button></td>
                </tr>
                {rows.map((it) => <Fragment key={it.id}>{renderRow({ base: it, isNew: false, cat })}</Fragment>)}
                {mine.map((f) => <Fragment key={f.id}>{renderRow({ base: f, isNew: true, cat })}</Fragment>)}
                {rows.length === 0 && mine.length === 0 && (
                  <tr style={{ color: "var(--ink-muted)", fontSize: 12 }}><td colSpan={4} style={{ textAlign: "left", paddingLeft: 24 }}>Nothing entered — use “+ Add line”.</td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
