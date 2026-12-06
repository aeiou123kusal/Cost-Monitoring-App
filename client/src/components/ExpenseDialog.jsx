import { useEffect, useMemo, useState } from "react";

// module level on purpose: a component defined inside another one would remount its inputs on every keystroke
const L = ({ t, children }) => <label style={{ display: "block", fontSize: 12 }}>{t}{children}</label>;
const NEW = "__new";
const ALL = "__all";
const sum = (rows) => (rows || []).reduce((a, r) => a + (Number(r.amount) || 0), 0);

// ONE window to add or edit any expense. The drop-downs depend on each other:
//   Site (site page only)  ->  Expense category  ->  Line (existing lines of that site + category, or "New line")
// Choosing "All sites" adds the same new line to every site at once.
export default function ExpenseDialog({ title, sites, categories, items, siteOf, catOf, nameKey, initial, onSave, onDelete, onClose, refLabel }) {
  const [siteId, setSiteId] = useState(initial.siteId || (sites ? sites[0].id : null));
  const [catKey, setCatKey] = useState(initial.catKey || categories[0].key);
  const [lineId, setLineId] = useState(NEW);
  const [form, setForm] = useState({ name: "", amount: "", breakdown: [] });
  const [busy, setBusy] = useState(false);

  const lines = useMemo(
    () => (siteId === ALL ? [] : items.filter((i) => (!sites || siteOf(i) === siteId) && catOf(i) === catKey)),
    [items, siteId, catKey]
  );
  // dependent drop-downs: a change above resets everything below
  const pickSite = (v) => { setSiteId(v); setLineId(NEW); };
  const pickCat = (v) => { setCatKey(v); setLineId(NEW); };
  useEffect(() => {
    const it = lines.find((l) => String(l.id) === String(lineId));
    if (it) setForm({ name: it[nameKey] || "", amount: it.hasBreakdown ? "" : it.amount, breakdown: (it.breakdown || []).map((b) => ({ ...b })) });
    else setForm({ name: "", amount: "", breakdown: [] });
  }, [lineId, siteId, catKey]);

  const existing = lines.find((l) => String(l.id) === String(lineId));
  const hasBd = form.breakdown.length > 0;
  const amount = hasBd ? sum(form.breakdown) : form.amount;
  const setBd = (rows) => setForm({ ...form, breakdown: rows });
  const canSave = form.name.trim() && String(amount) !== "" && Number(amount) >= 0 && !busy;
  const catLabel = categories.find((c) => c.key === catKey)?.label;

  async function save() {
    setBusy(true);
    try {
      const targets = sites ? (siteId === ALL ? sites.map((s) => s.id) : [siteId]) : [null];
      await onSave({ id: existing ? existing.id : null, line: catKey, name: form.name.trim(), amount: form.amount, breakdown: form.breakdown.filter((b) => b.label || b.amount), basis: existing?.basis || "month" }, targets);
      onClose();
    } catch { /* page shows the error */ } finally { setBusy(false); }
  }
  async function del() {
    setBusy(true);
    try { if (await onDelete(existing)) onClose(); } finally { setBusy(false); }
  }

  const sel = { width: "100%", marginTop: 2 };
  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-dialog" style={{ maxWidth: 700, width: "94vw", maxHeight: "90vh", overflow: "auto" }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        <div style={{ display: "grid", gridTemplateColumns: sites ? "1fr 1fr 1fr" : "1fr 1fr", gap: 10 }}>
          {sites && (
            <L t="1. Site">
              <select className="cell-input" style={sel} value={siteId} onChange={(e) => pickSite(e.target.value)}>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                <option value={ALL}>All sites (same line for every site)</option>
              </select>
            </L>
          )}
          <L t={sites ? "2. Expense category" : "1. Expense category"}>
            <select className="cell-input" style={sel} value={catKey} onChange={(e) => pickCat(e.target.value)}>
              {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </L>
          <L t={sites ? "3. Line" : "2. Line"}>
            <select className="cell-input" style={sel} value={lineId} onChange={(e) => setLineId(e.target.value)} disabled={siteId === ALL}>
              <option value={NEW}>+ New line</option>
              {lines.map((l) => <option key={l.id} value={l.id}>{l[nameKey]} — Rs. {Math.round(l.amount).toLocaleString()}</option>)}
            </select>
          </L>
        </div>
        <div style={{ margin: "10px 0 6px", fontSize: 12, color: "var(--ink-muted)" }}>
          {existing ? `Editing "${existing[nameKey]}" under ${catLabel}.` : siteId === ALL ? `A new ${catLabel} line will be added to every site.` : `New line under ${catLabel}.`}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
          <L t="Description"><input className="cell-input" style={sel} value={form.name} placeholder={catLabel} onChange={(e) => setForm({ ...form, name: e.target.value })} /></L>
          <L t="Amount per month (Rs.)"><input type="number" min="0" step="any" className="cell-input" style={sel} disabled={hasBd} title={hasBd ? "Total of the break-down lines" : ""} value={hasBd ? Math.round(amount) : form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></L>
        </div>
        <div style={{ marginTop: 10, fontSize: 12 }}>Break-down (optional) — e.g. salary of each person, or each utility bill with its account number. When used, the amount is their total.</div>
        {hasBd && (
          <table className="data-table" style={{ fontSize: 12, margin: "6px 0", width: "auto" }}>
            <thead><tr><th style={{ textAlign: "left" }}>Description</th><th style={{ textAlign: "left" }}>{refLabel(catKey)}</th><th>Amount (Rs.)</th><th></th></tr></thead>
            <tbody>
              {form.breakdown.map((b, i) => (
                <tr key={i}>
                  <td><input className="cell-input" style={{ width: 190 }} value={b.label || ""} onChange={(e) => setBd(form.breakdown.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></td>
                  <td><input className="cell-input" style={{ width: 150 }} value={b.accountNo || ""} onChange={(e) => setBd(form.breakdown.map((x, j) => (j === i ? { ...x, accountNo: e.target.value } : x)))} /></td>
                  <td><input type="number" min="0" step="any" className="cell-input" style={{ width: 110, textAlign: "right" }} value={b.amount ?? ""} onChange={(e) => setBd(form.breakdown.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} /></td>
                  <td><button className="btn" type="button" onClick={() => setBd(form.breakdown.filter((_, j) => j !== i))}>✕</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={2} style={{ textAlign: "left" }}>Total</td><td className="mono">{Math.round(sum(form.breakdown)).toLocaleString()}</td><td></td></tr></tfoot>
          </table>
        )}
        <div><button className="btn" type="button" onClick={() => setBd([...form.breakdown, { label: "", accountNo: "", amount: "" }])}>+ Add break-down line</button></div>
        <div className="modal-actions" style={{ marginTop: 14, display: "flex", gap: 8 }}>
          {existing && <button className="btn btn-danger" style={{ marginRight: "auto" }} disabled={busy} onClick={del}>Delete this line</button>}
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn btn-primary" disabled={!canSave} onClick={save}>{existing ? "Save changes" : siteId === ALL ? "Add to all sites" : "Add line"}</button>
        </div>
      </div>
    </div>
  );
}
