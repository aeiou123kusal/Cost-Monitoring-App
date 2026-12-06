import { useEffect, useMemo, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import DonutChart from "../components/DonutChart";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney } from "../utils/format";

const UTILITY_TYPE_ORDER = ["electricity", "water", "telephone"];
const UTILITY_TYPE_LABELS = { electricity: "Electricity", water: "Water", telephone: "Telephone" };

// An account's "location" as the user picks it in the UI. Directors' bills share the
// same costLocationId as Head Office (they're pooled together for costing - see
// seed.js) but need to read as their own choice here, so key on locationLabel instead.
function accountLocationKey(account) {
  return account.locationLabel === "Directors" ? "directors" : account.costLocationId;
}

export default function OtherCosts() {
  const { reference, refreshReference, showToast, confirmAction } = useApp();
  const selectedMonthId = -1; // standing provision, not a month

  return (
    <>
      <TopBar title="Utility Provisions" subtitle="Standing monthly provision per electricity, water and telephone account — change only if the actual exceeds it" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <UtilityPanel
            monthId={selectedMonthId}
            reference={reference}
            refreshReference={refreshReference}
            showToast={showToast}
            confirmAction={confirmAction}
          />
        )}
      </div>
    </>
  );
}

function UtilityPanel({ monthId, reference, refreshReference, showToast, confirmAction }) {
  const [values, setValues] = useState({}); // accountId -> amount
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expandedType, setExpandedType] = useState(null);

  const [utilityType, setUtilityType] = useState("");
  const [locationId, setLocationId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");

  const [newAccountNo, setNewAccountNo] = useState("");
  const [newAccountLocation, setNewAccountLocation] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);

  const accounts = reference?.utilityAccounts || [];
  const locations = reference?.locations || [];
  const locationOptions = useMemo(() => [...locations, { id: "directors", name: "Directors" }], [locations]);

  useEffect(() => {
    if (!monthId) return;
    load();
  }, [monthId]);

  function load() {
    setLoading(true);
    api.utility(monthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[r.accountId] = r.amount;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }

  // Account Number choices narrow as Category / Location are picked.
  const accountChoices = useMemo(() => {
    if (!utilityType) return [];
    return accounts.filter((a) => a.utilityType === utilityType && (!locationId || accountLocationKey(a) === locationId));
  }, [accounts, utilityType, locationId]);

  useEffect(() => {
    setLocationId("");
    setAccountId("");
  }, [utilityType]);

  useEffect(() => {
    if (accountId && !accountChoices.find((a) => a.id === accountId)) setAccountId("");
  }, [locationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentValue = accountId ? Number(values[accountId]) || 0 : null;

  async function submitEntry(e) {
    e.preventDefault();
    if (!utilityType || !accountId || amount === "") {
      showToast("Select a category, an account and enter an amount", "error");
      return;
    }
    setSubmitting(true);
    try {
      const amountNum = Math.max(0, Number(amount) || 0);
      await api.saveUtility(monthId, [{ accountId, amount: amountNum }]);
      setValues((prev) => ({ ...prev, [accountId]: amountNum }));
      const account = accounts.find((a) => a.id === accountId);
      showToast(`Saved: ${fmtMoney(amountNum)} — ${UTILITY_TYPE_LABELS[utilityType]} ${account?.accountNo} (${account?.locationLabel})`);
      setAccountId("");
      setAmount("");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function addAccount(type) {
    if (!newAccountNo.trim() || !newAccountLocation) {
      showToast("Enter an account number and select a location", "error");
      return;
    }
    setAddingAccount(true);
    try {
      await api.addUtilityAccount({ utilityType: type, accountNo: newAccountNo.trim(), locationId: newAccountLocation });
      setNewAccountNo("");
      setNewAccountLocation("");
      await refreshReference();
      showToast("Account added");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setAddingAccount(false);
    }
  }

  async function removeAccount(account) {
    const ok = await confirmAction({
      title: "Remove account?",
      message: `Remove ${account.accountNo} (${account.locationLabel})? This cannot be undone.`,
      confirmLabel: "Remove",
    });
    if (!ok) return;
    try {
      await api.removeUtilityAccount(account.id);
      await refreshReference();
      showToast("Account removed");
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  const typeSummaries = useMemo(() => {
    return UTILITY_TYPE_ORDER.map((type) => {
      const list = accounts.filter((a) => a.utilityType === type);
      const total = list.reduce((sum, a) => sum + (Number(values[a.id]) || 0), 0);
      return { type, label: UTILITY_TYPE_LABELS[type], count: list.length, total };
    });
  }, [accounts, values]);

  const grandTotal = typeSummaries.reduce((sum, s) => sum + s.total, 0);
  const expandedAccounts = expandedType ? accounts.filter((a) => a.utilityType === expandedType) : [];

  return (
    <div className="page-layout">
      <div className="page-main">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Add / update a utility entry</div>
              <div className="card-desc">Select the utility category, location and account, enter the amount, then save.</div>
            </div>
          </div>
          <div className="card-body">
            <form onSubmit={submitEntry}>
              <div className="entry-bar">
                <div className="entry-field">
                  <span className="entry-step">1 · Utility Category</span>
                  <select value={utilityType} onChange={(e) => setUtilityType(e.target.value)} required>
                    <option value="">Select category…</option>
                    {UTILITY_TYPE_ORDER.map((t) => <option key={t} value={t}>{UTILITY_TYPE_LABELS[t]}</option>)}
                  </select>
                </div>
                <div className="entry-field">
                  <span className="entry-step">2 · Location</span>
                  <select value={locationId} onChange={(e) => setLocationId(e.target.value)} disabled={!utilityType}>
                    <option value="">All locations</option>
                    {locationOptions.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                <div className="entry-field">
                  <span className="entry-step">3 · Account No</span>
                  <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required disabled={!utilityType} style={{ minWidth: 190 }}>
                    <option value="">{utilityType ? "Select account…" : "Select a category first"}</option>
                    {accountChoices.map((a) => (
                      <option key={a.id} value={a.id}>{a.accountNo}{!locationId ? ` — ${a.locationLabel}` : ""}</option>
                    ))}
                  </select>
                </div>
                <div className="entry-field">
                  <span className="entry-step">4 · Amount (Rs.)</span>
                  <input type="number" min="0" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                </div>
                <button type="submit" className="btn btn-primary entry-submit" disabled={submitting}>
                  {submitting ? "Saving…" : "Add / Update"}
                </button>
              </div>
              {currentValue !== null && (
                <div className="entry-hint">
                  Currently recorded for this account: <strong>{fmtMoney(currentValue)}</strong> — saving will overwrite it.
                </div>
              )}
            </form>
          </div>
        </div>

        <div className="card-title" style={{ margin: "16px 0 8px" }}>Summary — click a category to see the accounts</div>
        {loading ? (
          <div className="loading-block">Loading…</div>
        ) : (
          <div className="kpi-grid">
            {typeSummaries.map((s) => (
              <div
                key={s.type}
                className={`kpi-tile clickable${expandedType === s.type ? " selected" : ""}`}
                onClick={() => setExpandedType(expandedType === s.type ? null : s.type)}
              >
                <div className="kpi-label">{s.label}</div>
                <div className="kpi-value">{fmtMoney(s.total)}</div>
                <div className="kpi-note">{s.count} account{s.count === 1 ? "" : "s"} — {expandedType === s.type ? "hide detail ↑" : "view detail ↓"}</div>
              </div>
            ))}
            <div className="kpi-tile">
              <div className="kpi-label">Total</div>
              <div className="kpi-value">{fmtMoney(grandTotal)}</div>
              <div className="kpi-note">all utility categories</div>
            </div>
          </div>
        )}

        {expandedType && (
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">{UTILITY_TYPE_LABELS[expandedType]} accounts</div>
                <div className="card-desc">Head Office and Directors' bills are pooled together and apportioned to sites by production volume; site bills add to that site's own overhead.</div>
              </div>
              <button className="btn btn-sm" onClick={() => setExpandedType(null)}>Close</button>
            </div>
            <div className="card-body no-pad">
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th style={{ textAlign: "left" }}>Account No</th><th style={{ textAlign: "left" }}>Location</th><th>Amount (Rs.)</th><th></th></tr></thead>
                  <tbody>
                    {expandedAccounts.map((a) => (
                      <tr key={a.id}>
                        <td className="row-label">{a.accountNo}</td>
                        <td className="row-label">
                          {a.locationLabel}
                          {a.locationLabel === "Directors" && <div className="row-sub">Pooled with Head Office</div>}
                          {a.locationLabel === "Head Office" && <div className="row-sub">Common — apportioned by volume</div>}
                        </td>
                        <td>{fmtMoney(values[a.id] || 0)}</td>
                        <td>
                          {a.isCustom && (
                            <button className="btn btn-sm btn-danger" onClick={() => removeAccount(a)} title="Remove this account">✕</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td colSpan={2}>Total</td><td>{fmtMoney(expandedAccounts.reduce((sum, a) => sum + (Number(values[a.id]) || 0), 0))}</td><td></td></tr>
                  </tfoot>
                </table>
              </div>
            </div>
            <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
              <div className="card-title" style={{ marginBottom: 8 }}>+ Add new {UTILITY_TYPE_LABELS[expandedType]} account</div>
              <div className="field-row">
                <div className="field">
                  <label>Account No</label>
                  <input value={newAccountNo} onChange={(e) => setNewAccountNo(e.target.value)} placeholder="e.g. 4104213306" />
                </div>
                <div className="field">
                  <label>Location</label>
                  <select value={newAccountLocation} onChange={(e) => setNewAccountLocation(e.target.value)}>
                    <option value="">Select location…</option>
                    {locationOptions.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                <button className="btn btn-primary" disabled={addingAccount} onClick={() => addAccount(expandedType)}>
                  {addingAccount ? "Adding…" : "+ Add Account"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="page-charts">
        <DonutChart
          title="Utility Charges by Category"
          data={typeSummaries.map((s) => ({ label: s.label, value: s.total }))}
          formatValue={(n) => fmtMoney(n)}
        />
      </div>
    </div>
  );
}
