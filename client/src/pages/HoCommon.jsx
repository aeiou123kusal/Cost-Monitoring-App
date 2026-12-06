import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TopBar from "../components/TopBar";
import ExpenseSummary from "../components/ExpenseSummary";
import ExpenseDialog from "../components/ExpenseDialog";
import { useApp } from "../context/AppContext";
import { api } from "../api";

const money = (v) => Math.round(Number(v) || 0).toLocaleString();

export default function HoCommon() {
  const { showToast, confirmAction } = useApp();
  const [data, setData] = useState(null);
  const [dlg, setDlg] = useState(false);

  useEffect(() => { api.indirectSetup().then(setData).catch((e) => showToast(e.message, "error")); }, []);
  if (!data) return <><TopBar title="Head Office Common Expenses" subtitle="Costs that cannot be assigned to one site" /><div className="content"><div className="loading-block">Loading…</div></div></>;

  const cats = [...data.hoLines.filter((l) => l.key !== "financeCost").map((l) => ({ key: l.key, label: l.label })), { key: "financeCost", label: "Finance cost", hint: "kept separate from the common expenses" }];

  async function saveRow(r) {
    const body = { name: r.name, group: r.line === "financeCost" ? "finance" : "common", line: r.line, amount: r.amount, breakdown: r.breakdown };
    try { setData(await api.saveHoCommon(r.id, body)); showToast("Saved"); } catch (e) { showToast(e.message, "error"); throw e; }
  }
  async function removeRow(it) {
    const ok = await confirmAction({ title: "Delete this expense?", message: `${it.name} will be removed from every site's Head Office share, including completed tenders.`, confirmLabel: "Delete", danger: true });
    if (!ok) return false;
    try { setData(await api.deleteHoCommon(it.id)); showToast("Deleted"); return true; } catch (e) { showToast(e.message, "error"); return false; }
  }

  return (
    <>
      <TopBar title="Head Office Common Expenses" subtitle="Costs that cannot be assigned to one site — each site carries its absorption rate of them" />
      <div className="content">
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-header"><div><div className="card-title">Head Office expenses (monthly)</div><div className="card-desc">Click a category to see its lines (and a line's details such as each person's salary or a bill's account number). Use “Add / edit expenses” to add or change anything.</div></div></div>
          <div className="card-body no-pad">
            <div style={{ padding: "0 12px 10px" }}><button className="btn btn-primary" onClick={() => setDlg(true)}>+ Add / edit expenses</button></div>
            <ExpenseSummary
              categories={cats}
              items={data.hoCommon}
              catOf={(it) => it.line}
              nameKey="name"
              refLabel="Account / reference no."
            />
            <div style={{ padding: "8px 12px", fontSize: 13 }}><strong>Common expenses:</strong> Rs. {money(data.totals.common)} &nbsp;|&nbsp; <strong>Finance cost:</strong> Rs. {money(data.totals.finance)} (per month)</div>
          </div>
        </div>
        <div className="card">
          <div className="card-header"><div><div className="card-title">Share carried by each site</div><div className="card-desc">Set in <Link to="/indirect-settings">Indirect Settings</Link> (the default is 20% each).</div></div></div>
          <div className="card-body no-pad">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th style={{ textAlign: "left" }}>Site</th><th>Absorption rate</th><th>Common expenses (Rs./month)</th><th>Finance cost (Rs./month)</th></tr></thead>
                <tbody>
                  {data.sites.map((s) => (
                    <tr key={s.id}><td className="row-label" style={{ textAlign: "left" }}>{s.name}</td><td className="mono">{data.hoShare[s.id].rate}%</td><td className="mono">{money(data.hoShare[s.id].common)}</td><td className="mono">{money(data.hoShare[s.id].finance)}</td></tr>
                  ))}
                </tbody>
                <tfoot><tr><td style={{ textAlign: "left" }}>Total</td><td className="mono">{data.sites.reduce((a, s) => a + data.hoShare[s.id].rate, 0)}%</td><td className="mono">{money(data.sites.reduce((a, s) => a + data.hoShare[s.id].common, 0))}</td><td className="mono">{money(data.sites.reduce((a, s) => a + data.hoShare[s.id].finance, 0))}</td></tr></tfoot>
              </table>
            </div>
          </div>
        </div>
      </div>

      {dlg && (
        <ExpenseDialog
          title="Add / edit Head Office expenses"
          sites={null}
          categories={cats}
          items={data.hoCommon}
          catOf={(it) => it.line}
          nameKey="name"
          initial={{}}
          onSave={saveRow}
          onDelete={removeRow}
          onClose={() => setDlg(false)}
          refLabel={() => "Account / reference no."}
        />
      )}
    </>
  );
}
