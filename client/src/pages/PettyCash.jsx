import { useEffect, useMemo, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney } from "../utils/format";

export default function PettyCash() {
  const { reference, refreshReference, showToast, confirmAction } = useApp();
  const selectedMonthId = -1; // standing provision, not a month
  const [values, setValues] = useState({}); // `${locationId}|${categoryId}` -> amount
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [search, setSearch] = useState("");
  const [newCategory, setNewCategory] = useState("");

  const [locationId, setLocationId] = useState("head_office");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!selectedMonthId) return;
    load();
  }, [selectedMonthId]);

  function load() {
    setLoading(true);
    api.pettyCash(selectedMonthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[`${r.locationId}|${r.categoryId}`] = r.amount;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }

  // Site petty cash is now recorded per tender (Tender Records); only Head Office
  // petty cash stays a monthly figure.
  const locations = (reference?.locations || []).filter((l) => l.id === "head_office");
  const allCategories = reference?.pettyCashCategories || [];
  const categories = useMemo(() => {
    if (!search.trim()) return allCategories;
    return allCategories.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));
  }, [allCategories, search]);

  const locationTotals = useMemo(() => {
    const tot = {};
    for (const loc of locations) {
      tot[loc.id] = allCategories.reduce((sum, c) => sum + (Number(values[`${loc.id}|${c.id}`]) || 0), 0);
    }
    return tot;
  }, [values, locations, allCategories]);

  // Category-wise total, across all locations.
  const categoryTotals = useMemo(() => {
    const tot = {};
    for (const c of allCategories) {
      tot[c.id] = locations.reduce((sum, l) => sum + (Number(values[`${l.id}|${c.id}`]) || 0), 0);
    }
    return tot;
  }, [values, locations, allCategories]);

  const grandTotal = useMemo(() => Object.values(locationTotals).reduce((a, b) => a + b, 0), [locationTotals]);

  const currentValue = locationId && categoryId ? Number(values[`${locationId}|${categoryId}`]) || 0 : null;

  async function submitEntry(e) {
    e.preventDefault();
    if (!locationId || !categoryId || amount === "") {
      showToast("Select a location, a category and enter an amount", "error");
      return;
    }
    setSubmitting(true);
    try {
      const amountNum = Math.max(0, Number(amount) || 0);
      await api.savePettyCash(selectedMonthId, [{ locationId, categoryId, amount: amountNum }]);
      setValues((prev) => ({ ...prev, [`${locationId}|${categoryId}`]: amountNum }));
      const locName = locations.find((l) => l.id === locationId)?.name;
      const catName = allCategories.find((c) => c.id === categoryId)?.name;
      showToast(`Saved: ${fmtMoney(amountNum)} — ${catName} at ${locName}`);
      setCategoryId("");
      setAmount("");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function clearAll() {
    const ok = await confirmAction({
      title: "Clear petty cash entries?",
      message: "This sets every location/category amount back to 0. This cannot be undone.",
      confirmLabel: "Clear entries",
    });
    if (!ok) return;
    setClearing(true);
    try {
      const rows = [];
      for (const l of locations) for (const c of allCategories) rows.push({ locationId: l.id, categoryId: c.id, amount: 0 });
      await api.savePettyCash(selectedMonthId, rows);
      setValues({});
      showToast("Petty cash entries cleared");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setClearing(false);
    }
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    try {
      await api.addPettyCashCategory(newCategory.trim());
      setNewCategory("");
      await refreshReference();
      showToast("Category added");
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  return (
    <>
      <TopBar title="Head Office Petty Cash" subtitle="Head Office petty cash entered in bulk as a standing monthly provision — charged to tenders by casting days. Site petty cash is recorded per tender on Tender Records" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="page-layout">
          <div className="page-main">
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Add / update a Head Office petty cash entry</div>
                  <div className="card-desc">Select a location and expense category, enter the amount, and it will appear in the table below.</div>
                </div>
              </div>
              <div className="card-body">
                <form onSubmit={submitEntry}>
                  <div className="entry-bar">
                    <div className="entry-field">
                      <span className="entry-step">1 · Location</span>
                      <select value={locationId} onChange={(e) => setLocationId(e.target.value)} required>
                        <option value="">Select location…</option>
                        {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </div>
                    <div className="entry-field">
                      <span className="entry-step">2 · Category</span>
                      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required style={{ minWidth: 210 }}>
                        <option value="">Select category…</option>
                        {allCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div className="entry-field">
                      <span className="entry-step">3 · Amount (Rs.)</span>
                      <input type="number" min="0" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                    </div>
                    <button type="submit" className="btn btn-primary entry-submit" disabled={submitting}>
                      {submitting ? "Saving…" : "Add / Update"}
                    </button>
                  </div>
                  {currentValue !== null && (
                    <div className="entry-hint">
                      Currently recorded for this location &amp; category: <strong>{fmtMoney(currentValue)}</strong> — saving will overwrite it.
                    </div>
                  )}
                </form>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Monthly provision — petty cash by category</div>
                  <div className="card-desc">Search to filter the table. Head Office petty cash is charged to tenders by casting days. The category list is shared with tender petty cash.</div>
                </div>
                <div className="toolbar">
                  <input
                    placeholder="Search category…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ padding: "6px 9px", border: "1px solid var(--border-strong)", borderRadius: 6, minWidth: 180, height: 30, fontSize: 12.5 }}
                  />
                  <button className="btn btn-sm btn-danger" disabled={clearing || loading} onClick={clearAll}>
                    {clearing ? "Clearing…" : "Clear All"}
                  </button>
                </div>
              </div>
              <div className="card-body no-pad">
                {loading ? (
                  <div className="loading-block">Loading…</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Category</th>
                          {locations.map((l) => <th key={l.id}>{l.name}</th>)}
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {categories.map((c) => (
                          <tr key={c.id}>
                            <td className="row-label">{c.name}{c.isCustom && <span className="badge badge-accent" style={{ marginLeft: 6 }}>custom</span>}</td>
                            {locations.map((l) => (
                              <td key={l.id} className="mono">{fmtMoney(values[`${l.id}|${c.id}`] || 0)}</td>
                            ))}
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(categoryTotals[c.id])}</td>
                          </tr>
                        ))}
                        {categories.length === 0 && (
                          <tr><td colSpan={locations.length + 2} style={{ textAlign: "center", color: "var(--ink-faint)", padding: 24 }}>No categories match "{search}"</td></tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>Location Total</td>
                          {locations.map((l) => <td key={l.id}>{fmtMoney(locationTotals[l.id])}</td>)}
                          <td>{fmtMoney(grandTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div className="card-title">Add a new expense category</div>
              </div>
              <div className="card-body">
                <div className="field-row">
                  <div className="field">
                    <label>Category name</label>
                    <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Generator Fuel" />
                  </div>
                  <button className="btn btn-primary" onClick={addCategory}>+ Add Category</button>
                </div>
              </div>
            </div>
          </div>

          </div>
        )}
      </div>
    </>
  );
}
