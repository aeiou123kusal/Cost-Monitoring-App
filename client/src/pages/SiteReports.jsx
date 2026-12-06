import { useEffect, useState } from "react";
import { api } from "../api";
import { newReport } from "../utils/pdf";
import { Reports } from "./TenderProgress";

const ascii = (s) => String(s ?? "").replace(/[^\x20-\x7E]/g, "-");
const file = (s) => ascii(s).replace(/[^A-Za-z0-9]+/g, "_");
const f1 = (v) => (v == null ? "-" : String(Math.round(v * 10) / 10));
const pc = (v) => (v == null ? "-" : `${Math.round(v)}%`);
const GREEN = "#0f7a3d", RED = "#c0392b", AMBER = "#A8502F";

function Table({ head, rows, tone }) {
  return (
    <div className="table-wrap" style={{ marginBottom: 12 }}><table className="data-table" style={{ fontSize: 12 }}>
      <thead><tr>{head.map((h, i) => <th key={h} style={i ? undefined : { textAlign: "left" }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => <tr key={k}>{r.map((v, i) => <td key={i} style={{ textAlign: i ? undefined : "left", whiteSpace: "normal", color: tone?.(r, i), fontWeight: tone?.(r, i) ? 700 : undefined }}>{v}</td>)}</tr>)}
        {!rows.length && <tr><td colSpan={head.length} style={{ textAlign: "left" }}>Nothing to show.</td></tr>}</tbody>
    </table></div>
  );
}
function savePdf(title, subtitle, sections, name, showToast) {
  try {
    const r = newReport(title, null, ascii(subtitle));
    for (const s of sections) {
      r.ensure(60); r.addSectionTitle(ascii(s.title));
      r.addTable({ head: [s.head.map(ascii)], body: s.rows.length ? s.rows.map((x) => x.map((v) => ascii(v))) : [s.head.map((_, i) => (i ? "" : "Nothing to show"))], leftAlignCols: [0], dense: true });
      if (s.note) r.addNote(ascii(s.note));
    }
    r.finish(`${file(name)}.pdf`);
  } catch (e) { showToast(e.message, "error"); }
}
const Pick = ({ label, value, onChange, children }) => <label style={{ fontSize: 12 }}>{label}<br /><select className="cell-input" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select></label>;
const Bar = ({ label, children }) => <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }} aria-label={label}>{children}</div>;

// ---------- test results: achieved against required ----------
function Scatter({ rows, cube }) {
  const pts = rows.filter((r) => r.mpa != null);
  const W = 700, H = 240, maxAge = Math.max(35, ...pts.map((p) => p.age)), maxM = Math.max(cube.target + 15, ...pts.map((p) => p.mpa + 5));
  const x = (a) => 40 + (a / maxAge) * (W - 52), y = (m) => 10 + (1 - m / maxM) * (H - 36);
  const asc = [...cube.bands].sort((a, b) => a.from - b.from);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: 760 }}>
      {[0, 10, 20, 30, 40, 50, 60].filter((v) => v <= maxM).map((v) => <g key={v}><line x1="40" x2={W - 12} y1={y(v)} y2={y(v)} stroke="#e6e9ee" /><text x="34" y={y(v) + 3} fontSize="10" textAnchor="end" fill="#667">{v}</text></g>)}
      {asc.map((b, i) => <line key={b.from} x1={x(b.from)} x2={x(asc[i + 1]?.from ?? maxAge)} y1={y(b.min)} y2={y(b.min)} stroke="#B5573A" strokeWidth="2.5" />)}
      {[0, 7, 14, 28].map((a) => <text key={a} x={x(a)} y={H - 10} fontSize="10" textAnchor="middle" fill="#667">{a} d</text>)}
      {pts.map((p, i) => <circle key={i} cx={x(p.age)} cy={y(p.mpa)} r="5" fill={p.need == null ? "#94a3b8" : p.mpa >= p.need ? GREEN : RED} fillOpacity=".8"><title>{`Cast ${p.castDate}: ${p.mpa} N/mm2 at ${p.age} days`}</title></circle>)}
    </svg>
  );
}
function TestAnalysis({ data, showToast }) {
  const [siteId, setSiteId] = useState("");
  const [tid, setTid] = useState("");
  const list = data.tenders.filter((t) => t.poles.length && (!siteId || t.siteId === siteId));
  const chosen = list.filter((t) => !tid || String(t.id) === tid);
  const rows = [];
  for (const t of chosen) {
    const days = {};
    for (const p of t.poles) (days[p.castDate] = days[p.castDate] || []).push(p);
    for (const [castDate, poles] of Object.entries(days).sort()) {
      const tests = [...new Map(poles.flatMap((p) => p.tests).map((x) => [`${x.date}|${x.mpa}`, x])).values()].sort((a, b) => a.date.localeCompare(b.date));
      const status = [...new Set(poles.map((p) => p.status.label))].join("; ");
      const base = { t, castDate, n: poles.length, status, alert: poles.some((p) => p.status.alert), age: poles[0].age };
      if (!tests.length) rows.push({ ...base, mpa: null });
      else for (const x of tests) rows.push({ ...base, age: x.ageAtTest, date: x.date, mpa: x.mpa, need: x.required });
    }
  }
  const poles = chosen.flatMap((t) => t.poles);
  const count = (f) => poles.filter(f).length;
  const judged = rows.filter((r) => r.mpa != null && r.need != null);
  const pending = chosen.flatMap((t) => { const days = {}; for (const p of t.poles) if (["due", "overdue28"].includes(p.status.code)) (days[p.castDate] = days[p.castDate] || []).push(p); return Object.entries(days).map(([d, ps]) => [t.tenderNumber, t.siteName, d, ps.length, `${ps[0].age} days`, ps[0].age >= 28 ? "28-day result" : "early result (7 days or more)"]); });
  const summary = [["Poles cast", poles.length], ["Achieved target", count((p) => p.strength === "achieved")], ["Failed at 28 days", count((p) => p.strength === "failed")], ["Low early result", count((p) => p.status.code === "low")], ["Result pending", count((p) => ["due", "overdue28"].includes(p.status.code))], ["Results meeting the age requirement", judged.length ? `${judged.filter((r) => r.mpa >= r.need).length} of ${judged.length}` : "-"]];
  const pHead = ["Tender", "Site", "Cast on", "Poles", "Age today", "Waiting for"];
  const head = ["Tender / cast date", "Poles", "Test date", "Age at test", "Achieved N/mm2", "Required N/mm2", "Difference", "Position today"];
  const body = rows.map((r) => [`${r.t.tenderNumber} - ${r.castDate}`, r.n, r.date || "-", r.mpa == null ? "-" : `${r.age} d`, r.mpa ?? "-", r.mpa == null ? "-" : r.need ?? "not judged", r.mpa == null || r.need == null ? "-" : `${r.mpa >= r.need ? "+" : ""}${f1(r.mpa - r.need)}`, r.status]);
  const title = `${siteId ? data.sites.find((s) => s.id === siteId)?.name : "All sites"}${tid ? ` - ${chosen[0]?.tenderNumber}` : ""} - as at ${data.today}`;
  return (
    <>
      <Bar label="filters"><Pick label="Site" value={siteId} onChange={(v) => { setSiteId(v); setTid(""); }}><option value="">All sites</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Pick>
        <Pick label="Tender number" value={tid} onChange={setTid}><option value="">All tenders</option>{list.map((t) => <option key={t.id} value={t.id}>{t.tenderNumber}</option>)}</Pick>
        <button className="btn btn-primary" onClick={() => savePdf("Cube Test Analysis", title, [{ title: "Summary", head: ["Item", "Value"], rows: summary }, { title: "Pending test results", head: pHead, rows: pending }, { title: "Achieved against required", head, rows: body, note: "Required = pass mark for the pole age on the test date. Results under 7 days are not judged." }], `Test_Analysis_${data.today}`, showToast)}>⎙ Download PDF</button></Bar>
      <div className="kpi-grid" style={{ marginBottom: 10 }}>{summary.map(([l, v]) => <div key={l} className="kpi-card"><div className="kpi-label">{l}</div><div className="kpi-value">{v}</div></div>)}</div>
      <div className="donut-card-title">Achieved strength (dots) against the required pass mark (orange line), by age</div>
      <Scatter rows={rows} cube={data.cube} />
      <div className="donut-card-title">Pending test results</div>
      <Table head={pHead} rows={pending} />
      <div className="donut-card-title">Achieved against required</div>
      <Table head={head} rows={body} tone={(r, i) => (i === 6 && r[6] !== "-" ? (String(r[6]).startsWith("+") ? GREEN : RED) : i === 4 && r[4] === "-" ? AMBER : undefined)} />
    </>
  );
}

// ---------- monthly production, site against site ----------
const monthRange = (m, today) => { const [y, mo] = m.split("-").map(Number); const end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); return { from: `${m}-01`, to: end > today ? today : end }; };
const before = (m) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); };
function Monthly({ data, showToast }) {
  const [month, setMonth] = useState(data.today.slice(0, 7));
  const [rep, setRep] = useState(null);
  useEffect(() => {
    let on = true; setRep(null);
    Promise.all([month, before(month)].map((m) => api.progressReport(monthRange(m, data.today)))).then(([a, b]) => on && setRep({ now: a, prev: b })).catch((e) => showToast(e.message, "error"));
    return () => { on = false; };
  }, [month]);
  const sites = rep?.now.comparison || [];
  const reason = (s) => { const top = Object.entries(s.reasons).sort((a, b) => b[1] - a[1])[0]; return top ? `${rep.now.reasons.find((r) => r.id === top[0])?.label || top[0]} (${top[1]})` : "-"; };
  const ranked = [...sites].sort((a, b) => (b.utilisation ?? -1) - (a.utilisation ?? -1) || b.poles - a.poles);
  const change = (s) => { const p = rep.prev.comparison.find((x) => x.siteId === s.siteId)?.poles || 0; return p ? `${s.poles >= p ? "+" : ""}${Math.round(((s.poles - p) / p) * 100)}%` : "-"; };
  const verdict = (s) => (!s.loggedDays ? "No log entered" : [s.utilisation == null ? "Site capacity not set" : s.utilisation >= 85 ? "Good use of capacity" : s.utilisation >= 60 ? "Moderate use of capacity" : "Low use of capacity", s.noProductionPct > 20 ? "frequent stoppages" : "", s.missingLogs ? `${s.missingLogs} log day(s) missing` : ""].filter(Boolean).join("; "));
  const head = ["Rank / site", "Poles cast", "Previous month", "Change", "Production days", "No-production days", "Avg / production day", "Capacity used", "Missing logs", "Main stoppage reason", "Evaluation"];
  const body = rep ? ranked.map((s, i) => [`${s.loggedDays ? i + 1 : "-"}. ${s.siteName}`, s.poles, rep.prev.comparison.find((x) => x.siteId === s.siteId)?.poles || 0, change(s), s.productionDays, s.noProductionDays, f1(s.avgPerProductionDay), pc(s.utilisation), s.missingLogs, reason(s), verdict(s)]) : [];
  const mx = Math.max(1, ...ranked.map((s) => s.poles), ...(rep?.prev.comparison.map((s) => s.poles) || []));
  const total = sites.reduce((a, s) => a + s.poles, 0);
  return (
    <>
      <Bar label="filters"><label style={{ fontSize: 12 }}>Month<br /><input type="month" className="cell-input" max={data.today.slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value || data.today.slice(0, 7))} /></label>
        <button className="btn btn-primary" disabled={!rep} onClick={() => savePdf("Monthly Production Report - Site Comparison", `Month ${month} (to ${rep.now.to}) against ${before(month)}`, [{ title: "Site comparison and evaluation", head, rows: body, note: "Ranked by capacity used (poles cast / site capacity on production days). Poles marked by hand as the opening position are not counted." }], `Monthly_Production_${month}`, showToast)}>⎙ Download PDF</button></Bar>
      {!rep ? <div className="loading-block">Loading…</div> : (
        <>
          <div style={{ fontSize: 13, marginBottom: 8 }}><strong>{total}</strong> pole(s) cast in {month} by all sites.</div>
          {ranked.map((s) => { const p = rep.prev.comparison.find((x) => x.siteId === s.siteId)?.poles || 0; return (
            <div key={s.siteId} style={{ display: "grid", gridTemplateColumns: "120px 1fr 90px", gap: 8, alignItems: "center", fontSize: 12, marginBottom: 5 }}>
              <span>{s.siteName}</span>
              <span><span style={{ display: "block", height: 12, width: `${(s.poles / mx) * 100}%`, background: "var(--accent)", borderRadius: 3 }} /><span style={{ display: "block", height: 5, width: `${(p / mx) * 100}%`, background: "#b9c2cf", borderRadius: 3, marginTop: 2 }} /></span>
              <span><strong>{s.poles}</strong> <span style={{ color: "var(--ink-muted)" }}>({p})</span></span>
            </div>); })}
          <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 8 }}>Green = selected month, grey = previous month.</div>
          <Table head={head} rows={body} tone={(r, i) => (i === 3 && r[3] !== "-" ? (r[3].startsWith("+") ? GREEN : RED) : i === 8 && r[8] ? RED : undefined)} />
        </>
      )}
    </>
  );
}

// ---------- bed yard status ----------
function YardStatus({ data, showToast }) {
  const [siteId, setSiteId] = useState("");
  const sites = data.sites.filter((s) => !siteId || s.id === siteId);
  const head = ["Bed / line", "Poles", "Serial numbers", "Cast dates", "Age (days)", "Latest test results", "Achieved / failed / pending", "Release position"];
  const blocks = sites.map((s) => {
    const lines = data.yard.beds.filter((b) => b.siteId === s.id).flatMap((b) => b.lines.map((l) => ({ b, l })));
    const rows = lines.filter((x) => x.l.poles.length).map(({ b, l }) => {
      const ages = l.poles.map((p) => p.age).filter((a) => a != null);
      const latest = [...new Set(l.poles.map((p) => { const x = (p.tests || []).slice(-1)[0]; return x ? `${x.mpa} at ${x.ageAtTest} d` : null; }).filter(Boolean))];
      const n = (k) => l.poles.filter((p) => p.strength === k).length;
      const pos = l.approval ? `APPROVED by ${l.approval.approvedBy} - release at site` : l.status === "ready" ? (n("failed") ? "Ready for approval (has failed poles)" : "Ready for approval") : `Curing - 28 days on ${l.readyOn || "-"}`;
      return [`${b.ref} Line ${l.ref}`, l.poles.length, l.poles.map((p) => (p.serial < 0 ? "old" : p.serial)).sort((a, c) => a - c).join(", "), [...new Set(l.poles.map((p) => p.castDate))].sort().join(", "), ages.length ? (Math.min(...ages) === Math.max(...ages) ? ages[0] : `${Math.min(...ages)}-${Math.max(...ages)}`) : "-", latest.join("; ") || "none", `${n("achieved")} / ${n("failed")} / ${n("pending")}`, pos];
    });
    return { s, rows, total: lines.length, filled: rows.length, ready: rows.filter((r) => r[7].startsWith("Ready")).length, approved: rows.filter((r) => r[7].startsWith("APPROVED")).length };
  }).filter((x) => x.total);
  const sum = (b) => `${b.filled} of ${b.total} lines filled, ${b.ready} ready for approval, ${b.approved} approved`;
  return (
    <>
      <Bar label="filters"><Pick label="Site" value={siteId} onChange={setSiteId}><option value="">All sites</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Pick>
        <button className="btn btn-primary" onClick={() => savePdf("Bed Yard Status Report", `As at ${data.today}`, blocks.map((b) => ({ title: `${b.s.name} - ${sum(b)}`, head, rows: b.rows })), `Bed_Yard_Status_${data.today}`, showToast)}>⎙ Download PDF</button></Bar>
      {blocks.map((b) => (
        <div key={b.s.id}><div className="donut-card-title">{b.s.name} <span style={{ fontWeight: 400 }}>· {sum(b)}</span></div>
          <Table head={head} rows={b.rows} tone={(r, i) => (i === 7 ? (r[7].startsWith("Curing") ? undefined : r[7].includes("failed") ? RED : GREEN) : undefined)} /></div>
      ))}
    </>
  );
}

export default function SiteReports(props) {
  const [tab, setTab] = useState("tests");
  return (
    <>
      <div className="tabs" style={{ padding: 0, marginBottom: 12 }}>{[["tests", "Test result analysis"], ["month", "Monthly production"], ["yard", "Bed yard status"], ["other", "Progress reports"]].map(([k, l]) => <button key={k} className={"tab-btn" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "tests" && <TestAnalysis {...props} />}
      {tab === "month" && <Monthly {...props} />}
      {tab === "yard" && <YardStatus {...props} />}
      {tab === "other" && <Reports {...props} />}
    </>
  );
}
