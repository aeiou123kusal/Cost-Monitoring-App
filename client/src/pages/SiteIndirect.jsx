import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import ExpenseSummary from "../components/ExpenseSummary";
import ExpenseDialog from "../components/ExpenseDialog";
import { useApp } from "../context/AppContext";
import { api } from "../api";

const money = (v) => Math.round(Number(v) || 0).toLocaleString();

export default function SiteIndirect() {
  const { showToast, confirmAction } = useApp();
  const [data, setData] = useState(null);
  const [siteId, setSiteId] = useState(null);
  const [dlg, setDlg] = useState(false);

  const load = () => api.indirectSetup().then((d) => { setData(d); setSiteId((s) => s || d.sites[0]?.id); }).catch((e) => showToast(e.message, "error"));
  useEffect(() => { load(); }, []);
  if (!data) return <><TopBar title="Site Indirect Expenses" subtitle="Monthly costs of each manufacturing site" /><div className="content"><div className="loading-block">Loading…</div></div></>;

  const set = data.settings;
  const items = data.siteIndirect.filter((i) => i.siteId === siteId);
  const ho = data.hoShare[siteId];
  const totals = data.siteTotals[siteId];
  const monthlyAll = totals.monthly + ho.common + ho.finance;
  
  async function saveRow(r, siteIds) {
    try {
      let d;
      for (const sid of siteIds) d = await api.saveSiteIndirect(r.id, { siteId: sid, line: r.line, description: r.name, basis: r.basis, amount: r.amount, breakdown: r.breakdown });
      setData(d); showToast(siteIds.length > 1 ? "Added to all sites" : "Saved");
    } catch (e) { showToast(e.message, "error"); throw e; }
  }
  async function removeRow(it) {
    const ok = await confirmAction({ title: "Delete this expense?", message: `${it.description} (${data.sites.find((s) => s.id === it.siteId)?.name}) will be removed from the calculations, including completed tenders.`, confirmLabel: "Delete", danger: true });
    if (!ok) return false;
    try { setData(await api.deleteSiteIndirect(it.id)); showToast("Deleted"); return true; } catch (e) { showToast(e.message, "error"); return false; }
  }
  const cats = data.siteLines.map((l) => ({ key: l.key, label: l.label }));

  return (
    <>
      <TopBar title="Site Indirect Expenses" subtitle="Monthly costs of each manufacturing site, plus its share of Head Office cost" />
      <div className="content">
        <div className="card">
          <div className="tabs">
            {data.sites.map((s) => <button key={s.id} className={"tab-btn" + (siteId === s.id ? " active" : "")} onClick={() => setSiteId(s.id)}>{s.name}</button>)}
          </div>
          <div className="card-body">
            <div className="card-desc" style={{ marginBottom: 10 }}>
              Daily cost = monthly cost ÷ {set.effectiveDays} effective working days (Settings). Budget per pole = daily cost ÷ average production per day (site capacity − {set.effectiveReduction}).
              Changing anything here changes every tender's actual indirect cost, completed tenders included.
            </div>
            <div style={{ marginBottom: 10 }}><button className="btn btn-primary" onClick={() => setDlg(true)}>+ Add / edit expenses</button></div>
            <ExpenseSummary
              categories={cats}
              items={items}
              catOf={(it) => it.line}
              nameKey="description"
              refLabel={(cat) => "Reference"}
            />
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="data-table">
                <thead><tr><th style={{ textAlign: "left" }}>Share of Head Office cost (set in Indirect Settings)</th><th>Amount (Rs. / month)</th></tr></thead>
                <tbody>
                  <tr><td style={{ textAlign: "left" }}>Head Office Cost Allocation — {ho.rate}% of common expenses ({money(data.totals.common)})</td><td className="mono">{money(ho.common)}</td></tr>
                  <tr><td style={{ textAlign: "left" }}>Finance Cost Allocation — {ho.rate}% of finance cost ({money(data.totals.finance)})</td><td className="mono">{money(ho.finance)}</td></tr>
                </tbody>
                <tfoot>
                  <tr><td style={{ textAlign: "left" }}>Total per month (site + Head Office share)</td><td className="mono">{money(monthlyAll)}</td></tr>
                  <tr><td style={{ textAlign: "left" }}>Daily cost (monthly total ÷ {set.effectiveDays} days)</td><td className="mono">{money(monthlyAll / set.effectiveDays)}</td></tr>
                  {totals.perTender > 0 && <tr><td style={{ textAlign: "left" }}>Per tender items (not in the monthly total)</td><td className="mono">{money(totals.perTender)}</td></tr>}
                </tfoot>
              </table>
            </div>
            <div className="card-desc" style={{ marginTop: 8 }}>
              Click a category to see its lines (and a line's details). Use “Add / edit expenses” to add or change anything. Site petty cash is not an indirect expense: it is recorded on each tender and shown as its own line in the cost report.
            </div>
          </div>
        </div>
      </div>
      {dlg && (
        <ExpenseDialog
          title="Add / edit site expenses"
          sites={data.sites}
          categories={cats}
          items={data.siteIndirect}
          siteOf={(it) => it.siteId}
          catOf={(it) => it.line}
          nameKey="description"
          initial={{ siteId }}
          onSave={saveRow}
          onDelete={removeRow}
          onClose={() => setDlg(false)}
          refLabel={(k) => (k === "utility" ? "Account number" : "Reference")}
        />
      )}
    </>
  );
}
