import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney, fmtNumber, fmtPercent } from "../utils/format";

const ROWS = [
  { key: "materialCost", label: "Material Cost" },
  { key: "directLabor", label: "Direct Labor Cost" },
  { key: "qcIncentive", label: "Quality Based Incentive" },
  { key: "testPoleCharges", label: "Test Pole Charges" },
  { key: "machineCost", label: "Machine Cost (Line Release / Loading / Unloading)" },
  { key: "overhead", label: "Overhead (incl. HO Apportionment)" },
];

const OVERHEAD_ROWS = [
  { key: "indirectSalaries", label: "Indirect Salaries & Wages" },
  { key: "pettyCash", label: "Petty Cash Expenses" },
  { key: "utility", label: "Utility Charges" },
  { key: "hoApportionment", label: "Head Office Apportionment" },
];

export default function CostSummary() {
  const { selectedMonthId, showToast } = useApp();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [siteTab, setSiteTab] = useState(null);

  useEffect(() => {
    if (!selectedMonthId) return;
    setLoading(true);
    api.summary(selectedMonthId)
      .then((data) => {
        setSummary(data);
        setSiteTab((prev) => prev || data.siteRows[0]?.siteId);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [selectedMonthId]);

  const activeSite = summary?.siteRows.find((s) => s.siteId === siteTab);

  return (
    <>
      <TopBar title="Cost Summary" subtitle="Per-product unit cost computation, by site" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : loading || !summary ? (
          <div className="loading-block">Loading…</div>
        ) : (
          <>
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Cost category totals — {summary.month.label}</div>
                  <div className="card-desc">Direct costs are Material, Direct Labor, Quality Incentive, Machine Cost and Test Pole Charges - each tied to a specific product. Machine Cost is the std Line Release/Loading/Unloading rate (Std Cost Catalog) &times; actual qty produced, nothing else added; Test Pole Charges = (Material + Direct Labor + Incentive + Machine Cost) &divide; 100. Overhead is everything that can't be tied to one product - indirect salaries, petty cash, utility, and this site's HO share - see the breakdown below.</div>
                </div>
              </div>
              <div className="card-body no-pad">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Cost Category</th>
                        {summary.siteRows.map((r) => <th key={r.siteId}>{r.siteName}</th>)}
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ROWS.map((row) => (
                        <tr key={row.key}>
                          <td className="row-label">{row.label}</td>
                          {summary.siteRows.map((r) => <td key={r.siteId} className="mono">{fmtMoney(r[row.key])}</td>)}
                          <td className="mono">{fmtMoney(summary.totals[row.key])}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Site Total Cost</td>
                        {summary.siteRows.map((r) => <td key={r.siteId}>{fmtMoney(r.siteTotalCost)}</td>)}
                        <td>{fmtMoney(summary.totals.siteTotalCost)}</td>
                      </tr>
                      <tr>
                        <td>Units Produced</td>
                        {summary.siteRows.map((r) => <td key={r.siteId}>{fmtNumber(r.units)}</td>)}
                        <td>{fmtNumber(summary.totals.units)}</td>
                      </tr>
                      <tr>
                        <td>HO Apportionment Share</td>
                        {summary.siteRows.map((r) => <td key={r.siteId}>{fmtPercent(r.hoApportionmentShare)}</td>)}
                        <td>100.0%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Overhead cost pool — by site</div>
                  <div className="card-desc">What makes up each site's Overhead figure above, before it's allocated to products by volume share.</div>
                </div>
              </div>
              <div className="card-body no-pad">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Component</th>
                        {summary.siteRows.map((r) => <th key={r.siteId}>{r.siteName}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {OVERHEAD_ROWS.map((row) => (
                        <tr key={row.key}>
                          <td className="row-label">{row.label}</td>
                          {summary.siteRows.map((r) => <td key={r.siteId} className="mono">{fmtMoney(r.overheadBreakdown[row.key])}</td>)}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total Overhead Pool</td>
                        {summary.siteRows.map((r) => <td key={r.siteId}>{fmtMoney(r.overheadBreakdown.total)}</td>)}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Unit cost per product</div>
                  <div className="card-desc">Full cost breakdown for each product actually produced at this site this month.</div>
                </div>
              </div>
              <div className="tabs">
                {summary.siteRows.map((s) => (
                  <button key={s.siteId} className={"tab-btn" + (siteTab === s.siteId ? " active" : "")} onClick={() => setSiteTab(s.siteId)}>
                    {s.siteName}
                  </button>
                ))}
              </div>
              <div className="card-body no-pad">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Qty</th>
                        <th>Vol Share</th>
                        <th>Material</th>
                        <th>Direct Labor</th>
                        <th>Incentive</th>
                        <th>Test Pole</th>
                        <th>Machine</th>
                        <th>Overhead</th>
                        <th>Total Cost</th>
                        <th>Cost / Pole</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeSite?.products.length === 0 && (
                        <tr><td colSpan={11} style={{ textAlign: "center", color: "var(--ink-faint)", padding: 24 }}>No production recorded at this site this month.</td></tr>
                      )}
                      {activeSite?.products.map((p) => (
                        <tr key={p.productId}>
                          <td className="row-label">{p.productName}</td>
                          <td>{fmtNumber(p.qty)}</td>
                          <td>{fmtPercent(p.volumeShare)}</td>
                          <td className="mono">{fmtMoney(p.materialCost)}</td>
                          <td className="mono">{fmtMoney(p.directLabor)}</td>
                          <td className="mono">{fmtMoney(p.incentive)}</td>
                          <td className="mono">{fmtMoney(p.testPoleCharges)}</td>
                          <td className="mono">{fmtMoney(p.machineCost)}</td>
                          <td className="mono">{fmtMoney(p.overhead)}</td>
                          <td className="mono">{fmtMoney(p.totalCost)}</td>
                          <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(p.perPoleCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Cost composition by site</div>
                  <div className="card-desc">Each cost category as a % of that site's total cost.</div>
                </div>
              </div>
              <div className="card-body no-pad">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Cost Category</th>
                        {summary.siteRows.map((r) => <th key={r.siteId}>{r.siteName}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {ROWS.map((row) => (
                        <tr key={row.key}>
                          <td className="row-label">{row.label}</td>
                          {summary.siteRows.map((r) => (
                            <td key={r.siteId}>{r.siteTotalCost ? fmtPercent((r[row.key] / r.siteTotalCost) * 100) : "—"}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
