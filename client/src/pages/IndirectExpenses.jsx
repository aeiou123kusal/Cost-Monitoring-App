import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney } from "../utils/format";

// All MONTHLY indirect costs in one place, in 7 groups. The page shows a summary; click a
// group to open its breakdown, where items can be changed, added or deleted. A value typed
// in a box is saved when you leave the box. The amounts stay the same every month until
// changed, and the Completed Tenders report uses them as they are.
//   Site column  : that site's own cost - charged to its tenders by casting days.
//   Head Office / Common : one monthly amount - shared equally between the sites, then
//                  charged to the tenders by casting days.
const STANDING = -1;
const HO = "head_office";
const GROUPS = [
  { id: "staff", label: "Staff salaries", hint: "Office staff, drivers, directors, EPF/ETF and any other salary item" },
  { id: "utility", label: "Utility charges", hint: "Electricity, water and telephone accounts" },
  { id: "hoPetty", label: "Head office petty cash / main cash", hint: "Head Office petty cash and main cash expenses" },
  { id: "security", label: "Security salaries", hint: "Security staff salaries at sites and Head Office" },
  { id: "finance", label: "Finance cost", hint: "Group finance cost" },
  { id: "welders", label: "Group welders salaries", hint: "Welders' salaries (Head Office)" },
  { id: "depreciation", label: "Depreciation allowance", hint: "Monthly depreciation allowance" },
];
const salGroup = (id) => (id === "security" ? "security" : id === "welders" ? "welders" : "staff");
const UTILITY_TYPES = [["electricity", "Electricity"], ["water", "Water"], ["telephone", "Telephone"]];
const utilName = Object.fromEntries(UTILITY_TYPES);

// A cell that holds its own text while typing and saves on blur / Enter.
function Cell({ value, onSave, width = 100 }) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => { setText(value ? String(value) : ""); }, [value]);
  const commit = () => {
    const n = text === "" ? 0 : Number(text);
    if (!Number.isFinite(n) || n < 0) { setText(value ? String(value) : ""); return; }
    if (n !== (value || 0)) onSave(n);
  };
  return (
    <input type="number" min="0" step="any" placeholder="0" value={text} style={{ width, textAlign: "right" }}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

const NA = <span style={{ color: "var(--ink-faint)" }}>—</span>;
const R = { textAlign: "right" };

export default function IndirectExpenses() {
  const { reference, refreshReference, showToast, confirmAction } = useApp();
  const [sal, setSal] = useState({});     // `${loc}|${cat}` -> amount
  const [util, setUtil] = useState({});   // accountId -> amount
  const [petty, setPetty] = useState({}); // categoryId -> amount (Head Office)
  const [reg, setReg] = useState([]);     // editable register items
  const [open, setOpen] = useState(null); // group id of the open breakdown
  const [newAcc, setNewAcc] = useState({ no: "", type: "electricity", loc: "" });
  const [newCat, setNewCat] = useState("");
  const [newItem, setNewItem] = useState({ name: "", basis: "common" });

  const sites = reference?.sites || [];
  const nSites = sites.length || 1;
  const cols = [...sites.map((s) => ({ id: s.id, name: s.name })), { id: HO, name: "Head Office / Common" }];
  const tenderRecorded = reference?.tenderRecordedSalaryCategoryIds || [];
  const categories = (reference?.salaryCategories || []).filter((c) => !tenderRecorded.includes(c.id));
  const accounts = reference?.utilityAccounts || [];
  const pettyCats = reference?.pettyCashCategories || [];

  async function load() {
    const [s, u, p, ie] = await Promise.all([api.salaries(STANDING), api.utility(STANDING), api.pettyCash(STANDING), api.indirectExpenses()]);
    setSal(Object.fromEntries(s.map((r) => [`${r.locationId}|${r.categoryId}`, r.amount])));
    setUtil(Object.fromEntries(u.map((r) => [r.accountId, r.amount])));
    setPetty(Object.fromEntries(p.filter((r) => r.locationId === HO).map((r) => [r.categoryId, r.amount])));
    setReg(ie.rows.filter((r) => r.editable));
  }
  useEffect(() => { load().catch((e) => showToast(e.message, "error")); }, []);

  const fail = (e) => showToast(e.message, "error");
  const saveSal = (loc, cat, amount) => api.saveSalaries(STANDING, [{ locationId: loc, categoryId: cat, amount }])
    .then(() => setSal((m) => ({ ...m, [`${loc}|${cat}`]: amount }))).catch(fail);
  const saveUtil = (id, amount) => api.saveUtility(STANDING, [{ accountId: id, amount }])
    .then(() => setUtil((m) => ({ ...m, [id]: amount }))).catch(fail);
  const savePetty = (id, amount) => api.savePettyCash(STANDING, [{ locationId: HO, categoryId: id, amount }])
    .then(() => setPetty((m) => ({ ...m, [id]: amount }))).catch(fail);
  const saveReg = (row, patch) => {
    const next = { ...row, ...patch };
    setReg((rows) => rows.map((r) => (r.id === row.id ? next : r)));
    return api.updateIndirectExpense(row.id, { name: next.name, group: next.group, basis: next.basis, description: next.description, amount: next.amount, amounts: next.amounts }).catch((e) => { fail(e); load(); });
  };
  async function removeReg(row) {
    if (!(await confirmAction({ title: "Delete this item?", message: `"${row.name}" will no longer be charged to tenders.`, confirmLabel: "Delete" }))) return;
    try { await api.deleteIndirectExpense(row.id); await load(); showToast("Deleted"); } catch (e) { fail(e); }
  }
  async function addReg(group) {
    if (!newItem.name.trim()) { showToast("Enter a name for the new item", "error"); return; }
    try { await api.addIndirectExpense({ name: newItem.name.trim(), basis: newItem.basis, group, description: "", amount: 0, amounts: {} }); setNewItem({ name: "", basis: newItem.basis }); await load(); showToast("Item added - enter its amount"); } catch (e) { fail(e); }
  }
  async function addAccount() {
    if (!newAcc.no.trim() || !newAcc.loc) { showToast("Enter an account number and choose a location", "error"); return; }
    try { await api.addUtilityAccount({ utilityType: newAcc.type, accountNo: newAcc.no.trim(), locationId: newAcc.loc }); setNewAcc({ ...newAcc, no: "" }); await refreshReference(); showToast("Account added"); } catch (e) { fail(e); }
  }
  async function removeAccount(a) {
    if (!(await confirmAction({ title: "Remove account?", message: `Remove ${a.accountNo} (${a.locationLabel})?`, confirmLabel: "Remove" }))) return;
    try { await api.removeUtilityAccount(a.id); await refreshReference(); } catch (e) { fail(e); }
  }
  async function addPettyCat() {
    if (!newCat.trim()) return;
    try { await api.addPettyCashCategory(newCat.trim()); setNewCat(""); await refreshReference(); showToast("Category added"); } catch (e) { fail(e); }
  }
  async function removePettyCat(c) {
    if (!(await confirmAction({ title: "Delete category?", message: `Delete "${c.name}"?`, confirmLabel: "Delete" }))) return;
    try { await api.removePettyCashCategory(c.id); await refreshReference(); } catch (e) { fail(e); }
  }

  // ----- totals -------------------------------------------------------------
  const locOf = (a) => a.costLocationId;
  const regOf = (g) => reg.filter((r) => (r.group || "staff") === g);
  const catsOf = (g) => categories.filter((c) => salGroup(c.id) === g);
  const amt = (g, loc) => {
    let t = catsOf(g).reduce((x, c) => x + (c.applicable[loc] ? Number(sal[`${loc}|${c.id}`]) || 0 : 0), 0);
    if (g === "utility") t += accounts.filter((a) => locOf(a) === loc).reduce((x, a) => x + (Number(util[a.id]) || 0), 0);
    if (g === "hoPetty" && loc === HO) t += Number(petty.ho_total) || 0;
    t += regOf(g).reduce((x, r) => x + (loc === HO ? (r.basis === "common" ? Number(r.amount) || 0 : 0) : (r.basis === "site" ? Number(r.amounts?.[loc]) || 0 : 0)), 0);
    return t;
  };
  const locTotal = (loc) => GROUPS.reduce((x, g) => x + amt(g.id, loc), 0);
  const hoTotal = locTotal(HO);
  const money = (v) => (v ? fmtMoney(v) : NA);
  const label = (c) => (c.id === "staff_salaries" ? "Office Staff Salaries" : c.name);

  // ----- breakdown pop-up ----------------------------------------------------
  const g = GROUPS.find((x) => x.id === open);
  function Editor() {
    const cats = catsOf(g.id);
    const items = regOf(g.id);
    const accList = g.id === "utility" ? accounts : [];
    const H = ({ children }) => <div style={{ fontWeight: 700, margin: "16px 0 6px" }}>{children}</div>;
    return (
      <div className="modal-overlay" onMouseDown={() => setOpen(null)}>
        <div className="modal-dialog" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 1100, width: "94vw", maxHeight: "88vh", overflowY: "auto", textAlign: "left" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <div className="modal-title">{g.label} — monthly amounts (Rs.)</div>
              <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{g.hint}. Type an amount and it saves when you leave the box. If you change nothing here, the reports use the amounts shown.</div>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(null)}>Close</button>
          </div>

          {cats.length > 0 && (
            <>
              <H>Salaries</H>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th style={{ textAlign: "left" }}>Item</th>{cols.map((c) => <th key={c.id}>{c.name}</th>)}</tr></thead>
                  <tbody>
                    {cats.map((c) => (
                      <tr key={c.id}>
                        <td className="row-label" style={{ textAlign: "left" }}>{label(c)}</td>
                        {cols.map((col) => <td key={col.id} style={R}>{c.applicable[col.id] ? <Cell value={sal[`${col.id}|${c.id}`]} onSave={(n) => saveSal(col.id, c.id, n)} /> : NA}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {g.id === "utility" && (
            <>
              <H>Accounts</H>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th style={{ textAlign: "left" }}>Account</th><th style={{ textAlign: "left" }}>Location</th><th>Monthly amount</th><th></th></tr></thead>
                  <tbody>
                    {accList.map((a) => (
                      <tr key={a.id}>
                        <td className="row-label" style={{ textAlign: "left" }}>{utilName[a.utilityType] || a.utilityType} — {a.accountNo}</td>
                        <td style={{ textAlign: "left" }}>{a.locationLabel}</td>
                        <td style={R}><Cell value={util[a.id]} onSave={(n) => saveUtil(a.id, n)} /></td>
                        <td>{a.isCustom && <button type="button" className="btn btn-sm" style={{ color: "#b91c1c" }} onClick={() => removeAccount(a)}>Remove</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ marginTop: 8, fontSize: 13 }}>
                + New account:{" "}
                <select value={newAcc.type} onChange={(e) => setNewAcc({ ...newAcc, type: e.target.value })}>{UTILITY_TYPES.map(([t, n]) => <option key={t} value={t}>{n}</option>)}</select>{" "}
                <input type="text" placeholder="Account no." value={newAcc.no} onChange={(e) => setNewAcc({ ...newAcc, no: e.target.value })} style={{ width: 150 }} />{" "}
                <select value={newAcc.loc} onChange={(e) => setNewAcc({ ...newAcc, loc: e.target.value })}>
                  <option value="">Location…</option>
                  {(reference?.locations || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>{" "}
                <button type="button" className="btn btn-sm" onClick={addAccount}>Add account</button>
              </div>
            </>
          )}

          {g.id === "hoPetty" && (
            <>
              <H>Head Office petty cash / main cash - one monthly total</H>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th style={{ textAlign: "left" }}>Item</th><th>Monthly amount</th></tr></thead>
                  <tbody>
                    <tr>
                      <td className="row-label" style={{ textAlign: "left" }}>Total petty cash / main cash</td>
                      <td style={R}><Cell value={petty.ho_total} onSave={(n) => savePetty("ho_total", n)} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          <H>{cats.length > 0 || g.id === "utility" || g.id === "hoPetty" ? "Other items in this group" : "Items"}</H>
          {items.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th style={{ textAlign: "left" }}>Item</th><th style={{ textAlign: "left" }}>Charged as</th>{cols.map((c) => <th key={c.id}>{c.name}</th>)}<th></th></tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={r.id}>
                      <td style={{ textAlign: "left" }}>
                        <input type="text" defaultValue={r.name} style={{ width: 200 }} onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && saveReg(r, { name: e.target.value.trim() })} />
                      </td>
                      <td style={{ textAlign: "left" }}>
                        <select value={r.basis} onChange={(e) => saveReg(r, { basis: e.target.value })} style={{ fontSize: 12 }}>
                          <option value="common">Common (shared by sites)</option><option value="site">Site (own amount per site)</option>
                        </select>
                      </td>
                      {cols.map((col) => (
                        <td key={col.id} style={R}>
                          {col.id === HO
                            ? (r.basis === "common" ? <Cell value={r.amount} onSave={(n) => saveReg(r, { amount: n })} /> : NA)
                            : (r.basis === "site" ? <Cell value={r.amounts?.[col.id]} onSave={(n) => saveReg(r, { amounts: { ...(r.amounts || {}), [col.id]: n } })} /> : NA)}
                        </td>
                      ))}
                      <td>{r.isCustom && <button type="button" className="btn btn-sm" style={{ color: "#b91c1c" }} onClick={() => removeReg(r)}>Delete</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ marginTop: 8, fontSize: 13 }}>
            + New item:{" "}
            <input type="text" placeholder="Name" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} style={{ width: 220 }} />{" "}
            <select value={newItem.basis} onChange={(e) => setNewItem({ ...newItem, basis: e.target.value })}>
              <option value="common">Common (shared equally by sites)</option><option value="site">Site (own amount per site)</option>
            </select>{" "}
            <button type="button" className="btn btn-sm" onClick={() => addReg(g.id)}>Add item</button>
            <span style={{ color: "var(--ink-muted)", marginLeft: 8 }}>Then type its amount in the table.</span>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 10 }}>Standard items cannot be deleted — set them to 0. Items you add can be deleted.</div>

          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="data-table">
              <tfoot><tr><td style={{ textAlign: "left" }}>Total — {g.label}</td>{cols.map((c) => <td key={c.id} className="mono" style={R}>{fmtMoney(amt(g.id, c.id))}</td>)}</tr></tfoot>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <TopBar title="Indirect Expenses" subtitle="Monthly costs that cannot be charged to one tender directly — click a row to see and change its breakdown" />
      <div className="content">
        <div className="card">
          <div className="card-body" style={{ fontSize: 13, lineHeight: 1.7 }}>
            <b>Site column</b> = that site's own monthly cost, charged to its tenders for the days they were casting. <b>Head Office / Common</b> = one monthly amount, shared <b>equally between the {nSites} sites</b> first, then charged to tenders by casting days.
            Amounts stay the same every month until you change them. A tender takes these amounts when it is marked completed. Wages of production labour, extra work and company labours are recorded per tender, not here.
          </div>
        </div>

        <div className="card">
          <div className="card-header"><div><div className="card-title">Summary (monthly, Rs.)</div><div className="card-desc">Click a row to open its breakdown — change, add or delete items there.</div></div></div>
          <div className="card-body table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>Expense group</th>
                  {cols.map((c) => <th key={c.id}>{c.name}</th>)}
                  <th>HO share per site</th>
                </tr>
              </thead>
              <tbody>
                {GROUPS.map((x) => (
                  <tr key={x.id} onClick={() => setOpen(x.id)} style={{ cursor: "pointer" }}>
                    <td className="row-label" style={{ textAlign: "left" }}>▸ {x.label}</td>
                    {cols.map((c) => <td key={c.id} className="mono" style={R}>{money(amt(x.id, c.id))}</td>)}
                    <td className="mono" style={R}>{money(amt(x.id, HO) / nSites)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ textAlign: "left" }}>Total per month</td>
                  {cols.map((c) => <td key={c.id} className="mono" style={R}>{fmtMoney(locTotal(c.id))}</td>)}
                  <td className="mono" style={R}>{fmtMoney(hoTotal / nSites)}</td>
                </tr>
                <tr>
                  <td style={{ textAlign: "left" }}>Total carried by each site (own + HO share)</td>
                  {sites.map((s) => <td key={s.id} className="mono" style={R}>{fmtMoney(locTotal(s.id) + hoTotal / nSites)}</td>)}
                  <td></td><td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
      {g && Editor()}
    </>
  );
}
