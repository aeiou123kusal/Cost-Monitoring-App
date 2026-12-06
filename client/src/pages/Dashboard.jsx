import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import TopBar from "../components/TopBar";
import RecordsPanel from "./TenderRecords";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney, fmtNumber, fmtPercent } from "../utils/format";

// Tender Dashboard & Records (one page): the tenders of a site with their progress and
// result, and - under the list - the form to record the actual results of the tender
// that was clicked.
const STATUS_BADGE = { "Awaiting actuals": "badge-gray", Incomplete: "badge-amber", "In progress": "badge-accent", Completed: "badge-green" };
const varianceColor = (v) => (v > 0 ? "var(--red)" : "var(--green)");

export default function Dashboard() {
  const { reference, showToast } = useApp();
  const [params, setParams] = useSearchParams();
  const tenderId = params.get("tender") || "";
  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [siteId, setSiteId] = useState("all");
  const [show, setShow] = useState("all"); // ongoing | completed | all
  const panelRef = useRef(null);

  const sites = reference?.sites || [];

  const load = () => api.tenders().then((l) => setTenders(l.slice().reverse())).catch((e) => showToast(e.message, "error")).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  // opening a tender from elsewhere (?tender=ID) selects its site and status tab
  useEffect(() => {
    const t = tenders.find((x) => String(x.id) === tenderId);
    if (t) { setSiteId(t.siteId); setShow("all"); }
  }, [tenders.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const inSite = useMemo(() => tenders.filter((t) => siteId === "all" || t.siteId === siteId), [tenders, siteId]);
  const ongoing = inSite.filter((t) => t.summary.status !== "Completed");
  const completed = inSite.filter((t) => t.summary.status === "Completed");
  const list = show === "ongoing" ? ongoing : show === "completed" ? completed : inSite;
  const withActuals = inSite.filter((t) => t.summary.status !== "Awaiting actuals");

  const budget = withActuals.reduce((a, t) => a + t.summary.budgetToDate.total, 0);
  const actual = withActuals.reduce((a, t) => a + t.summary.actual.total, 0);
  const variance = actual - budget;
  const produced = inSite.reduce((a, t) => a + t.summary.producedQty, 0);
  const qty = inSite.reduce((a, t) => a + t.summary.qty, 0);
  const selected = tenders.find((t) => String(t.id) === tenderId) || null;

  function pick(id) {
    setParams(String(id) === tenderId ? {} : { tender: String(id) });
    setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }

  return (
    <>
      <TopBar title="Tender Dashboard & Records" subtitle="Progress of every tender, and the place to record the actual results sent by site" />
      <div className="content">
        <div className="card">
          <div className="card-body">
            <div className="field-row">
              <div className="field">
                <label>Site</label>
                <select value={siteId} onChange={(e) => setSiteId(e.target.value)} style={{ minWidth: 220 }}>
                  <option value="all">All sites</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Show</label>
                <div className="tabs" style={{ border: "none", padding: 0 }}>
                  {[["ongoing", `Ongoing (${ongoing.length})`], ["completed", `Completed (${completed.length})`], ["all", `All (${inSite.length})`]].map(([k, l]) => (
                    <button key={k} type="button" className={"tab-btn" + (show === k ? " active" : "")} onClick={() => setShow(k)}>{l}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="kpi-grid">
          <Kpi label="Poles Produced" value={`${fmtNumber(produced)} / ${fmtNumber(qty)}`} note="produced / tender qty" />
          <Kpi label="Budget to Date" value={fmtMoney(budget)} note="for the poles produced" />
          <Kpi label="Actual to Date" value={fmtMoney(actual)} note="Material + Labour + Site costs" />
          <Kpi
            label="Variance"
            value={withActuals.length ? (variance > 0 ? "+" : "") + fmtMoney(variance) : "—"}
            note={withActuals.length && budget > 0 ? `${variance > 0 ? "+" : ""}${fmtPercent((variance / budget) * 100)} of budget` : "no actuals entered yet"}
            color={withActuals.length ? varianceColor(variance) : undefined}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Tenders</div>
              <div className="card-desc">Click a tender to record or correct its actual results below.</div>
            </div>
            <Link className="btn btn-sm" to="/ongoing">+ Assign new tender</Link>
          </div>
          <div className="card-body no-pad">
            {loading ? <div className="loading-block">Loading…</div> : list.length === 0 ? (
              <div className="empty-state"><p>No tenders to show.</p></div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left" }}>Tender No.</th><th>Site</th><th>Pole Type</th><th>Status</th><th>Progress</th>
                      <th>Budget (to date)</th><th>Actual</th><th>Variance %</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((t) => {
                      const s = t.summary;
                      const none = s.status === "Awaiting actuals";
                      const open = String(t.id) === tenderId;
                      return (
                        <tr key={t.id} onClick={() => pick(t.id)} style={{ cursor: "pointer", background: open ? "var(--accent-soft, #E8EDDB)" : undefined }}>
                          <td className="row-label" style={{ textAlign: "left" }}>{open ? "▾" : "▸"} {t.tenderNumber}</td>
                          <td>{t.siteName}</td>
                          <td>{t.productName}</td>
                          <td><span className={`badge ${STATUS_BADGE[s.status]}`}>{s.status}</span></td>
                          <td>
                            <div className="mono">{fmtNumber(s.producedQty)} / {fmtNumber(s.qty)} ({fmtPercent(s.progressPct, 0)})</div>
                            <div className="progress-track"><div className="progress-fill" style={{ width: `${s.progressPct}%` }} /></div>
                          </td>
                          <td className="mono">{fmtMoney(s.budgetToDate.total)}</td>
                          <td className="mono" style={{ fontWeight: 700 }}>{none ? "—" : fmtMoney(s.actual.total)}</td>
                          <td className="mono" style={{ color: none ? undefined : varianceColor(s.variance) }}>{none ? "—" : (s.variancePct > 0 ? "+" : "") + fmtPercent(s.variancePct)}</td>
                          <td onClick={(e) => e.stopPropagation()}><Link className="btn btn-sm" to={`/cost-comparison?tender=${t.id}`}>Cost comparison →</Link></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div ref={panelRef}>
          {selected ? (
            <>
              <div className="card-title" style={{ margin: "18px 0 8px", fontSize: 15 }}>
                Record actual results — {selected.tenderNumber} · {selected.siteName} · {selected.productName}
              </div>
              <RecordsPanel tenderId={tenderId} onSaved={load} />
            </>
          ) : (
            !loading && list.length > 0 && <div className="entry-hint">Select a tender above to enter its actual results.</div>
          )}
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, note, color }) {
  return (
    <div className="kpi-tile">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={color ? { color } : undefined}>{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
