import { useEffect, useMemo, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import DonutChart from "../components/DonutChart";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney } from "../utils/format";

export default function Salaries() {
  const { reference, showToast, confirmAction } = useApp();
  const selectedMonthId = -1; // standing provision, not a month
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [locationId, setLocationId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!selectedMonthId) return;
    load();
  }, [selectedMonthId]);

  function load() {
    setLoading(true);
    api.salaries(selectedMonthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[`${r.locationId}|${r.categoryId}`] = r.amount;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }

  const locations = reference?.locations || [];
  // Wages- Production Labours and Extra Work Cost are recorded per tender now (Tender
  // Records > Labour & Machine), so they are no longer entered monthly.
  const tenderRecorded = reference?.tenderRecordedSalaryCategoryIds || [];
  const categories = (reference?.salaryCategories || []).filter((c) => !tenderRecorded.includes(c.id));

  // Only categories applicable at the currently-selected location can be chosen.
  const availableCategories = useMemo(() => {
    if (!locationId) return categories;
    return categories.filter((c) => c.applicable[locationId]);
  }, [categories, locationId]);

  useEffect(() => {
    if (categoryId && locationId && !categories.find((c) => c.id === categoryId)?.applicable[locationId]) {
      setCategoryId("");
    }
  }, [locationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const locationTotals = useMemo(() => {
    const tot = {};
    for (const loc of locations) {
      tot[loc.id] = categories.reduce((sum, c) => {
        if (!c.applicable[loc.id]) return sum;
        return sum + (Number(values[`${loc.id}|${c.id}`]) || 0);
      }, 0);
    }
    return tot;
  }, [values, locations, categories]);

  // Category-wise total, across whichever locations that category applies to.
  const categoryTotals = useMemo(() => {
    const tot = {};
    for (const c of categories) {
      tot[c.id] = locations.reduce((sum, l) => {
        if (!c.applicable[l.id]) return sum;
        return sum + (Number(values[`${l.id}|${c.id}`]) || 0);
      }, 0);
    }
    return tot;
  }, [values, locations, categories]);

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
      await api.saveSalaries(selectedMonthId, [{ locationId, categoryId, amount: amountNum }]);
      setValues((prev) => ({ ...prev, [`${locationId}|${categoryId}`]: amountNum }));
      const locName = locations.find((l) => l.id === locationId)?.name;
      const catName = categories.find((c) => c.id === categoryId)?.name;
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
      title: "Clear salary & wage entries?",
      message: "This sets every applicable location/category amount back to 0. This cannot be undone.",
      confirmLabel: "Clear entries",
    });
    if (!ok) return;
    setClearing(true);
    try {
      const rows = [];
      for (const l of locations) for (const c of categories) if (c.applicable[l.id]) rows.push({ locationId: l.id, categoryId: c.id, amount: 0 });
      await api.saveSalaries(selectedMonthId, rows);
      setValues({});
      showToast("Salary & wage entries cleared");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setClearing(false);
    }
  }

  return (
    <>
      <TopBar title="Salary & Wage Provisions" subtitle="Standing monthly provision per category — enter once and change only if the actual exceeds it. Charged to tenders by casting days. Site Staff Salaries = admin, supervisor, manager, batching plant operators and helpers" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="page-layout">
          <div className="page-main">
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Add / update a salary or wage entry</div>
                  <div className="card-desc">Select a location and category, enter the amount, and it will appear in the table below. The category list only shows categories applicable at the chosen location.</div>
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
                      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required style={{ minWidth: 230 }} disabled={!locationId}>
                        <option value="">{locationId ? "Select category…" : "Select a location first"}</option>
                        {availableCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
                  <div className="card-title">Monthly provision — salaries & wages</div>
                  <div className="card-desc">"—" cells are not applicable at that location (e.g. Directors Remuneration is Head Office only).</div>
                </div>
                <button className="btn btn-sm btn-danger" disabled={clearing || loading} onClick={clearAll}>
                  {clearing ? "Clearing…" : "Clear All"}
                </button>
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
                            <td className="row-label">{c.name}</td>
                            {locations.map((l) => (
                              <td key={l.id} className="mono">
                                {c.applicable[l.id] ? fmtMoney(values[`${l.id}|${c.id}`] || 0) : <span style={{ color: "var(--ink-faint)" }}>—</span>}
                              </td>
                            ))}
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(categoryTotals[c.id])}</td>
                          </tr>
                        ))}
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
          </div>

          <div className="page-charts">
            <DonutChart
              title="Site-wise Salary Distribution"
              data={locations.map((l) => ({ label: l.name, value: locationTotals[l.id] || 0 }))}
              formatValue={(n) => fmtMoney(n)}
            />
          </div>
          </div>
        )}
      </div>
    </>
  );
}
