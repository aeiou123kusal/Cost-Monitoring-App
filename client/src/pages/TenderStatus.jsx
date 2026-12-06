import { useState } from "react";
import { costState } from "../context/ProgressContext";

// Tender Status: choose a tender to see where every pole is, the day plan, curing, tests and delivery.
const STAGE_COLOR = { "Not started": "#8a94a3", Casting: "#2f6f9f", Curing: "#B5573A", "Ready for external test": "#b08a1c", "External test failed": "#c0392b", "Ready to deliver": "#3f9b6a", Delivered: "#566A3A", Completed: "#566A3A" };
const stageName = (s) => (s === "Finished" ? "Completed" : s);
const Badge = ({ stage }) => <span style={{ background: STAGE_COLOR[stageName(stage)] || "#8a94a3", color: "#fff", borderRadius: 10, padding: "2px 9px", fontSize: 11, whiteSpace: "nowrap" }}>{stageName(stage)}</span>;
const dshort = (d) => (d ? d.slice(5).replace("-", "/") : "-");
const f1 = (v) => (v == null ? "-" : (Math.round(v * 10) / 10).toLocaleString());
const LOC = { bed: ["In bed", "#A8502F"], stack: ["In pole stack", "#0f7a3d"], delivered: ["Delivered", "#566A3A"], test: ["External test pole (not delivered)", "#6d28d9"], rejected: ["Rejected", "#c0392b"], unplaced: ["Cast - place not recorded", "#5b6472"] };
const count = (t, loc) => Object.values(t.places).filter((p) => p.loc === loc).length;
// 102,103,104,110 -> "102-104, 110"
const ranges = (list) => { const out = []; for (const n of list) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); } return out.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ") || "none"; };
const Box = ({ title, children }) => <div style={{ border: "1px solid #c3c9d3", borderRadius: 8, padding: 10, marginBottom: 12, background: "#fff" }}><div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>{children}</div>;

export default function TenderStatus({ data, user, onLog, go }) {
  const [siteId, setSiteId] = useState("");
  const [tid, setTid] = useState("");
  const list = data.tenders.filter((t) => !siteId || t.siteId === siteId);
  const t = list.find((x) => String(x.id) === tid) || null;
  return (
    <>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        {data.sites.length > 1 && <label style={{ fontSize: 12 }}>Site<br /><select className="cell-input" value={siteId} onChange={(e) => { setSiteId(e.target.value); setTid(""); }}><option value="">All sites</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <label style={{ fontSize: 12 }}>Tender<br /><select className="cell-input" value={tid} onChange={(e) => setTid(e.target.value)}><option value="">All tenders (summary)</option>{list.map((x) => <option key={x.id} value={x.id}>{x.tenderNumber} - {x.siteName}</option>)}</select></label>
      </div>
      {!t ? (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th style={{ textAlign: "left" }}>Tender</th><th>Site</th><th>Pole</th><th>Qty</th><th>Cast</th><th>Pending to cast</th><th>In bed</th><th>In stack</th><th>Delivered</th><th>Stage</th></tr></thead>
          <tbody>
            {list.map((x) => <tr key={x.id} style={{ cursor: "pointer" }} onClick={() => setTid(String(x.id))}><td style={{ textAlign: "left" }}>▸ {x.tenderNumber}</td><td>{x.siteName}</td><td>{x.productName}</td><td>{x.qty}</td><td>{x.cast}</td><td>{x.remaining}</td><td>{count(x, "bed")}</td><td>{count(x, "stack")}</td><td>{count(x, "delivered")}</td><td><Badge stage={x.stage} /></td></tr>)}
            {!list.length && <tr><td colSpan={10} style={{ textAlign: "left" }}>No tenders yet. A tender appears here as soon as the Admin assigns it.</td></tr>}
          </tbody>
        </table></div>
      ) : <Detail key={t.id} t={t} data={data} onLog={onLog} go={go} />}
    </>
  );
}

function Detail({ t, data, onLog, go }) {
  const today = data.today, pr = t.progress;
  const [filter, setFilter] = useState("");

  const range = Array.from({ length: t.serialTo - t.serialFrom + 1 }, (_, i) => t.serialFrom + i);
  const pending = range.filter((s) => !t.castSerials.includes(s));
  const young = t.poles.filter((p) => p.age < data.maturityDays);
  const groups = [...new Set(young.map((p) => p.castDate))].sort().map((d) => ({ d, poles: young.filter((p) => p.castDate === d) }));
  const matured = !!t.maturityDate && today >= t.maturityDate;
  const inBed = count(t, "bed");
  const next = pr.delivery ? "Tender completed."
    : !t.castingDone ? `Casting: ${pending.length} pole(s) still to cast.`
    : !matured ? `Curing: the last pole matures on ${t.maturityDate}.`
    : !pr.externalTest && inBed ? `Release the remaining ${inBed} pole(s) from the beds; then the external test can be done.`
    : !pr.externalTest ? "Engineer: carry out the external test with the client."
    : pr.externalTest.result !== "pass" ? "External test failed. Delivery is blocked."
    : inBed ? `Release the remaining ${inBed} pole(s) from the beds (Engineer approval needed), then deliver.`
    : "Ready to deliver. Mark delivered when the poles leave the site.";
  const steps = [["Casting", t.castingDone, t.castingDone ? t.lastCast : `${t.cast} / ${t.qty}`], ["28-day maturity", matured, t.maturityDate || "-"], ["External test", pr.externalTest?.result === "pass", pr.externalTest ? `${pr.externalTest.result === "pass" ? "passed" : "FAILED"} ${pr.externalTest.date}` : "pending"], ["Delivered - completed", !!pr.delivery, pr.delivery?.date || "pending"]];

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}><strong style={{ fontSize: 15 }}>{t.tenderNumber}</strong><span>{t.siteName} · {t.productName} · serials {t.serialFrom}-{t.serialTo}</span><Badge stage={t.stage} /></div>
      <div style={{ background: "#EEF3F6", border: "1px solid #b7c8f5", borderRadius: 6, padding: "6px 10px", marginBottom: 10 }}><strong>Next:</strong> {next}</div>
      <div className="kpi-grid" style={{ marginBottom: 12 }}>
        {[["Tender qty", t.qty], ["Pending to cast", pending.length], ["In bed", inBed], ["In pole stack", count(t, "stack")], ["Delivered", count(t, "delivered")], ["Still maturing", young.length]].map(([l, v]) => <div key={l} className="kpi-card"><div className="kpi-label">{l}</div><div className="kpi-value">{v}</div></div>)}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {steps.map(([l, done, d]) => <div key={l} style={{ border: "1px solid #c3c9d3", borderLeft: `5px solid ${done ? "#3f9b6a" : "#c3c9d3"}`, borderRadius: 6, padding: "4px 12px", fontSize: 12 }}><strong>{done ? "✓ " : ""}{l}</strong><div style={{ color: "var(--ink-muted)" }}>{d}</div></div>)}
      </div>

      <Box title="Day plan">
        <div style={{ fontSize: 13, marginBottom: 6 }}>Planned <strong>{t.plannedDays || "-"}</strong> days · used <strong>{t.elapsedDays}</strong> · left <strong style={{ color: t.overdue ? "#c0392b" : undefined }}>{t.overdue ? "Overdue" : t.castingDone ? "-" : t.remainingDays}</strong> · needed per day <strong>{f1(t.requiredPerDay)}</strong> · average per day <strong>{f1(t.avgPerDay)}</strong>{t.capacity ? ` (site capacity ${t.capacity})` : ""}</div>
        <CastingCurve t={t} />
        {t.missingLogs > 0 && <button className="btn" style={{ color: "#c0392b" }} onClick={() => onLog(t.siteId, t.id, t.missingDates[0])}>{t.missingLogs} day(s) not logged - enter now</button>}{" "}
        {!t.castingDone && <button className="btn btn-primary" onClick={() => onLog(t.siteId, t.id)}>+ Daily log</button>}
      </Box>

      <Box title={`Pending to cast (${pending.length})`}><div style={{ fontSize: 13 }}>Serials: {ranges(pending)}</div></Box>
      <Box title={`Waiting for maturity (${young.length})`}>
        {!groups.length ? <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>No pole is waiting for maturity.</div> : (
          <table className="data-table" style={{ fontSize: 12 }}><thead><tr><th>Cast on</th><th style={{ textAlign: "left" }}>Serials</th><th>Poles</th><th>Matures on</th><th>Days left</th></tr></thead>
            <tbody>{groups.map((g) => <tr key={g.d}><td>{g.d}</td><td style={{ textAlign: "left" }}>{ranges(g.poles.map((p) => p.serial))}</td><td>{g.poles.length}</td><td>{g.poles[0].due28}</td><td>{data.maturityDays - g.poles[0].age}</td></tr>)}</tbody></table>
        )}
      </Box>

      <Box title="Poles and cube test results">
        <label style={{ fontSize: 12 }}>Show <select className="cell-input" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All cast poles</option>{Object.entries(LOC).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <div className="table-wrap" style={{ maxHeight: 320, overflow: "auto", marginTop: 6 }}><table className="data-table" style={{ fontSize: 12 }}>
          <thead><tr><th>Pole</th><th>Cast on</th><th>Age</th><th style={{ textAlign: "left" }}>Where now</th><th>Latest cube result</th><th style={{ textAlign: "left" }}>Test status</th></tr></thead>
          <tbody>{t.poles.filter((p) => !filter || t.places[p.serial]?.loc === filter).map((p) => { const at = t.places[p.serial] || { loc: "unplaced" }; return (
            <tr key={p.serial}><td><strong>{p.serial}</strong></td><td>{p.castDate}</td><td>{p.age}</td>
              <td style={{ textAlign: "left", color: LOC[at.loc][1] }}>{LOC[at.loc][0]}{at.text ? ` · ${at.text}${at.approved ? " (approved to release)" : ""}` : at.releasedOn ? ` · released ${at.releasedOn}` : ""}</td>
              <td>{p.latest ? `${p.latest.mpa} N/mm2 at ${p.latest.ageAtTest} d` : "-"}</td><td style={{ textAlign: "left", color: p.status.alert ? "#c0392b" : undefined }}>{p.status.label}</td></tr>
          ); })}{!t.poles.length && <tr><td colSpan={6}>No pole cast yet.</td></tr>}</tbody>
        </table></div>
      </Box>

      <Box title="Tests and delivery">
        <div style={{ fontSize: 13 }}>Internal tests: {pr.internalTests.length ? pr.internalTests.map((x) => `${x.date} pole ${x.serial} ${x.result === "pass" ? "passed" : "FAILED"}`).join("; ") : "none yet"}</div>
        <div style={{ fontSize: 13 }}>External test: {pr.externalTest ? `${pr.externalTest.result === "pass" ? "passed" : "FAILED"} on ${pr.externalTest.date}, pole ${pr.externalTest.serial}` : "pending"}</div>
        <div style={{ fontSize: 13 }}>Tender cost: <strong>{costState(t).text}</strong></div>
        <div style={{ fontSize: 13 }}>Delivery: {pr.delivery ? `delivered on ${pr.delivery.date}` : "pending"}</div>
        <div style={{ marginTop: 6, display: "flex", gap: 6 }}><button className="btn" onClick={() => go("/test-results")}>Open Test Results</button><button className="btn" onClick={() => go("/pole-stack")}>Open Pole Stack</button></div>
      </Box>
    </>
  );
}

function CastingCurve({ t }) {
  const pts = t.curve || [];
  if (!t.firstCast) return <div style={{ padding: 8 }}>No production logged yet.</div>;
  const dayN = (d) => Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(t.firstCast + "T00:00:00Z")) / 86400000);
  const planCal = Math.ceil((t.plannedDays || 1) * 7 / 6);
  const todayN = Math.max(dayN(pts.length ? pts[pts.length - 1].date : t.firstCast), 0);
  const xMax = Math.max(planCal, todayN + 1, 5), W = 560, H = 190, L = 38, B = 24, T = 10;
  const x = (n) => L + (n / xMax) * (W - L - 8), y = (v) => T + (1 - v / t.qty) * (H - T - B);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(dayN(p.date))},${y(p.cumulative)}`).join(" ");
  return (
    <div style={{ padding: 8 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: 620 }}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - 8} y1={y(t.qty * f)} y2={y(t.qty * f)} stroke="#d5d9e0" /><text x={L - 4} y={y(t.qty * f) + 4} fontSize="10" textAnchor="end" fill="#667">{Math.round(t.qty * f)}</text></g>)}
        {t.plannedDays > 0 && <line x1={x(0)} y1={y(0)} x2={x(planCal)} y2={y(t.qty)} stroke="#8a94a3" strokeDasharray="5 4" />}
        <path d={path} fill="none" stroke="#2f6f9f" strokeWidth="2.5" />
        {pts.map((p) => <circle key={p.date} cx={x(dayN(p.date))} cy={y(p.cumulative)} r="3" fill="#2f6f9f"><title>{p.date}: +{p.poles} (total {p.cumulative})</title></circle>)}
        <text x={L} y={H - 6} fontSize="10" fill="#667">{dshort(t.firstCast)}</text>
        <text x={W - 8} y={H - 6} fontSize="10" textAnchor="end" fill="#667">day {xMax}</text>
      </svg>
      <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Solid line = poles cast so far. Dashed line = the plan ({t.plannedDays} working days for {t.qty} poles). Above the dashed line = ahead of plan.</div>
    </div>
  );
}
