import { useState } from "react";
import { api } from "../api";
import { dailyStatusPdf, tenderEvaluationPdf, siteComparisonPdf } from "../utils/progressPdf";

// Progress PDF reports (shown under Reports).


// ---------- 6. reports ----------
export function Reports({ data, showToast }) {
  const [date, setDate] = useState(data.today);
  const [siteId, setSiteId] = useState("");
  const [from, setFrom] = useState(() => { const d = new Date(data.today + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 29); return d.toISOString().slice(0, 10); });
  const [to, setTo] = useState(data.today);
  const [busy, setBusy] = useState("");
  async function run(kind) {
    setBusy(kind);
    try {
      const rep = await api.progressReport({ date, from, to });
      if (kind === "daily") dailyStatusPdf(rep, siteId);
      else if (kind === "eval") tenderEvaluationPdf(rep, siteId);
      else siteComparisonPdf(rep);
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(""); }
  }
  const box = { border: "1px solid #c3c9d3", borderRadius: 8, padding: 12, background: "#fff" };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14, maxWidth: 1100 }}>
      <div style={box}>
        <strong>Daily Site Status Report</strong>
        <div className="card-desc" style={{ margin: "4px 0 8px" }}>For any date: each site's production status that day, its ongoing tenders and the completed-but-undelivered tenders (stock at site), with incomplete logs.</div>
        <label style={{ fontSize: 12 }}>Date<input type="date" max={data.today} className="cell-input" style={{ width: "100%", marginTop: 2 }} value={date} onChange={(e) => setDate(e.target.value || data.today)} /></label>
        <label style={{ fontSize: 12, display: "block", marginTop: 6 }}>Site<select className="cell-input" style={{ width: "100%", marginTop: 2 }} value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">All sites</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={!!busy} onClick={() => run("daily")}>{busy === "daily" ? "Preparing…" : "Download PDF"}</button>
      </div>
      <div style={box}>
        <strong>Tender-wise Progress Evaluation</strong>
        <div className="card-desc" style={{ margin: "4px 0 8px" }}>Each tender: poles cast, days used against plan, average vs needed per day, no-production days and main reason, cube alerts, stage and an assessment. Uses the date and site chosen on the left.</div>
        <button className="btn btn-primary" disabled={!!busy} onClick={() => run("eval")}>{busy === "eval" ? "Preparing…" : "Download PDF"}</button>
      </div>
      <div style={box}>
        <strong>Site-wise Comparison Report</strong>
        <div className="card-desc" style={{ margin: "4px 0 8px" }}>Compares the sites for a period: production days, no-production days by reason, incomplete logs, poles per day against capacity, tenders by stage.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <label style={{ fontSize: 12, flex: 1 }}>From<input type="date" max={data.today} className="cell-input" style={{ width: "100%", marginTop: 2 }} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label style={{ fontSize: 12, flex: 1 }}>To<input type="date" max={data.today} className="cell-input" style={{ width: "100%", marginTop: 2 }} value={to} onChange={(e) => setTo(e.target.value || data.today)} /></label>
        </div>
        <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={!!busy} onClick={() => run("cmp")}>{busy === "cmp" ? "Preparing…" : "Download PDF"}</button>
      </div>
    </div>
  );
}
