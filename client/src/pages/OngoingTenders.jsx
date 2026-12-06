import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import TopBar from "../components/TopBar";
import RecordsPanel from "./TenderRecords";
import TenderBudget, { useTenderBudgetPdf } from "./TenderBudget";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtNumber } from "../utils/format";
import { buildCostComparisonPdf } from "../utils/costComparisonPdf";
import { useProgress } from "../context/ProgressContext";
import { printProgressReport } from "../utils/progressReport";

// Ongoing Tenders: every tender assigned on "Assign New Tender" that is not yet completed.
//  - enter the results reported by the site (material, labour, petty cash, dates, poles)
//  - print the comparison (material, labour and petty cash only - no overheads)
//  - mark the tender completed (it then moves to Completed Tenders)
//  - delete a tender entered by mistake (then assign it again)
export default function OngoingTenders() {
  const { reference, showToast, confirmAction } = useApp();
  const [params, setParams] = useSearchParams();
  const tenderId = params.get("tender") || "";
  const [tenders, setTenders] = useState([]);
  const [conversions, setConversions] = useState({});
  const [loading, setLoading] = useState(true);
  const [siteId, setSiteId] = useState("all");
  const [assigning, setAssigning] = useState(false); // "Assign New Tender" pop-up
  const panelRef = useRef(null);
  const prog = useProgress();
  const progOf = (t) => prog?.data?.tenders.find((x) => x.id === t.id); // poles cast (daily log) and the record the site entered
  const { downloadPdf: budgetPdf, generatingId } = useTenderBudgetPdf();

  const sites = reference?.sites || [];
  const load = () => api.tenders().then((l) => setTenders(l.slice().reverse())).catch((e) => showToast(e.message, "error")).finally(() => setLoading(false));
  useEffect(() => {
    load();
    api.settings().then((d) => setConversions(d.materialUomConversions || {})).catch(() => {});
  }, []);

  const list = useMemo(() => tenders.filter((t) => !t.completedAt && (siteId === "all" || t.siteId === siteId)), [tenders, siteId]);
  const selected = tenders.find((t) => String(t.id) === tenderId && !t.completedAt) || null;

  function pick(id) {
    setParams(String(id) === tenderId ? {} : { tender: String(id) });
    setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }

  function pdf(t) {
    try { buildCostComparisonPdf(t, reference, conversions, "ongoing"); showToast("Comparison PDF downloaded"); }
    catch (e) { showToast(e.message, "error"); }
  }

  async function complete(t) {
    const ok = await confirmAction({
      title: "Mark this tender as completed?",
      message: `Tender ${t.tenderNumber} will move to Completed Tenders. Its indirect costs keep following the Site Indirect and Head Office Common lists and the absorption rates. Make sure the results are saved first.`,
      confirmLabel: "Mark completed", danger: false,
    });
    if (!ok) return;
    try {
      await api.completeTender(t.id);
      setParams({});
      await load();
      showToast(`Tender ${t.tenderNumber} moved to Completed Tenders`);
    } catch (e) { showToast(e.message, "error"); }
  }

  async function remove(t) {
    const ok = await confirmAction({
      title: "Delete this tender?",
      message: `Tender ${t.tenderNumber} (${t.productName}) and any results entered for it will be removed permanently. To correct it, assign it again with the Assign New Tender button.`,
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await api.deleteTender(t.id);
      if (String(t.id) === tenderId) setParams({});
      await load();
      showToast("Tender deleted");
    } catch (e) { showToast(e.message, "error"); }
  }

  return (
    <>
      <TopBar title="Ongoing Tenders" subtitle="Tenders in progress — enter the results from site, print the comparison, then mark the tender completed" />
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
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Ongoing tenders ({list.length})</div>
              <div className="card-desc">Click a tender (or “Enter results”) to enter what the site reported.</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setAssigning(true)}>+ Assign New Tender</button>
          </div>
          <div className="card-body no-pad">
            {loading ? <div className="loading-block">Loading…</div> : list.length === 0 ? (
              <div className="empty-state"><p>No ongoing tenders. Press “Assign New Tender” to add one.</p></div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left" }}>Tender No.</th><th>Site</th><th>Pole Type</th><th>Tender Qty</th><th>Poles Produced (to date)</th><th>Site record</th><th>Results</th><th></th>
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
                          <td className="mono">{fmtNumber(t.qty)}</td>
                          <td className="mono">{(() => { const n = progOf(t) ? progOf(t).cast : s.producedQty || 0; return <>{fmtNumber(n)} <span style={{ color: "#7b879a", fontSize: 11 }}>({((n / Math.max(1, t.qty)) * 100).toFixed(0)}%)</span></>; })()}</td>
                          <td style={{ fontSize: 12 }}>{progOf(t)?.siteProgress ? `${progOf(t).siteProgress.asAt} · ${progOf(t).siteProgress.produced} poles` : <span className="badge badge-gray">None</span>}</td>
                          <td>{none ? <span className="badge badge-gray">Not entered</span> : <span className="badge badge-green">Entered</span>}</td>
                          <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: "nowrap" }}>
                            <button type="button" className="btn btn-sm" disabled={generatingId === t.id} title="Site guideline & completion record - can be printed again at any time" onClick={() => budgetPdf(t)}>⎘ Budget PDF</button>{" "}
                            <button type="button" className="btn btn-sm" onClick={() => pick(t.id)}>Enter results</button>{" "}
                            <button type="button" className="btn btn-sm" disabled={none} title={none ? "Enter the results first" : ""} onClick={() => pdf(t)}>⎘ Comparison PDF</button>{" "}
                            <button type="button" className="btn btn-sm" disabled={!progOf(t)?.siteProgress} title={progOf(t)?.siteProgress ? "% completion report from the record the site entered" : "The site has not recorded actuals yet"} onClick={() => printProgressReport(t.id, showToast)}>⎘ % Progress report</button>{" "}
                            <button type="button" className="btn btn-sm btn-primary" disabled={none} title={none ? "Enter the results first" : ""} onClick={() => complete(t)}>Mark completed</button>{" "}
                            <button type="button" className="btn btn-sm btn-danger" onClick={() => remove(t)}>Delete</button>
                          </td>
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
                Results from site — {selected.tenderNumber} · {selected.siteName} · {selected.productName}
              </div>
              <RecordsPanel tenderId={tenderId} onSaved={load} />
            </>
          ) : (
            !loading && list.length > 0 && <div className="entry-hint">Select a tender above to enter its results.</div>
          )}
        </div>
      </div>

      {assigning && (
        <div className="modal-overlay">
          <div className="modal-dialog" style={{ maxWidth: 1040, width: "96vw", maxHeight: "92vh", overflow: "auto", padding: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
              <div className="modal-title" style={{ margin: 0, fontSize: 15 }}>Assign New Tender</div>
              <button type="button" className="btn" onClick={() => setAssigning(false)}>✕ Close</button>
            </div>
            <TenderBudget embedded onAssigned={() => { setAssigning(false); load(); }} />
          </div>
        </div>
      )}
    </>
  );
}
