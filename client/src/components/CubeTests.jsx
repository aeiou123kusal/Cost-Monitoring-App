import { useState } from "react";
import { api } from "../api";
import { FileList, uploadPdf } from "./TestFiles";

export const resultText = (x) => `${x.mpa} N/mm2 at ${x.ageAtTest} days`;
const OUT = (x, target) => (x.required == null ? ["Under 7 days - not judged", "#5b6472"] : x.met ? [x.mpa >= target ? `✓ ${target} achieved` : `✓ meets ${x.required}`, "#0f7a3d"] : [`✕ below ${x.required}`, "#c0392b"]);
const COLOR = { achieved: "#0f7a3d", failed: "#c0392b", pending: "#b45309" };
const ranges = (a) => [...a].sort((x, y) => x - y).reduce((m, n) => { const l = m[m.length - 1]; if (l && n === l[1] + 1) l[1] = n; else m.push([n, n]); return m; }, []).map(([x, y]) => (x === y ? x : `${x}-${y}`)).join(", ");
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

const rng = (a, b, u = "") => (a === b ? `${a}${u}` : `${a}-${b}${u}`);
// The strength criteria. Level-2 and Admin can change them.
export function StrengthGuide({ data, setData, showToast, confirmAction, user }) {
  const rows = [...data.cube.bands].sort((a, b) => a.from - b.from);
  const [edit, setEdit] = useState(null);
  const mayEdit = user.role !== "level1";
  async function save(body, msg) {
    if (!(await confirmAction({ title: "Change the strength criteria?", message: "All existing test results are judged again with the new values. Line approvals can lapse if a pole then fails.", confirmLabel: "Change", danger: false }))) return;
    try { setData(await api.saveCriteria(body)); setEdit(null); showToast(msg); } catch (e) { showToast(e.message, "error"); }
  }
  const box = (i, k) => <input type="number" step="any" className="cell-input" style={{ width: 62, border: "1px solid #aab3c0" }} value={edit[i][k]} onChange={(e) => setEdit(edit.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))} aria-label={`${edit[i].text} ${k}`} />;
  return (
    <div style={{ marginBottom: 8 }}>
      <table className="data-table" style={{ fontSize: 12, maxWidth: 620 }}>
        <thead><tr><th style={{ textAlign: "left" }}>Age on test date</th><th>Strength development (%)</th><th>Expected (N/mm2)</th></tr></thead>
        <tbody>{(edit || rows).map((r, i) => (
          <tr key={r.from}><td style={{ textAlign: "left" }}>{r.text}</td>
            <td>{edit ? <>{box(i, "devMin")} to {box(i, "devMax")}</> : rng(r.devMin, r.devMax, "%")}</td>
            <td>{edit ? <>{box(i, "min")} to {box(i, "max")}</> : r.from >= 28 ? `${r.min} or above` : rng(r.min, r.max)}</td></tr>))}</tbody>
      </table>
      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 3 }}>The first strength figure of each row is the pass mark.{data.criteriaBy ? ` Last changed by ${data.criteriaBy.by} on ${data.criteriaBy.date}.` : ""}</div>
      {mayEdit && !edit && <button className="btn btn-sm" style={{ marginTop: 4 }} onClick={() => setEdit(rows.map((r) => ({ ...r })))}>✎ Edit criteria</button>}
      {edit && <div style={{ display: "flex", gap: 6, marginTop: 4 }}><button className="btn btn-primary" onClick={() => save({ bands: edit }, "Criteria saved")}>Save criteria</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button>{data.criteriaBy && <button className="btn" onClick={() => save({ reset: true }, "Original criteria restored")}>Restore original</button>}</div>}
    </div>
  );
}

// Cube results are entered per casting date: one result covers every pole of the tender cast that day.
export default function CubeTests(props) {
  const { data, setData, showToast, confirmAction, focus } = props;
  const withPoles = data.tenders.filter((t) => t.poles.length > 0);
  const siteOpts = data.sites.filter((x) => withPoles.some((t) => t.siteId === x.id));
  const [siteId, setSiteId] = useState(focus?.siteId || siteOpts[0]?.id || "");
  const tList = withPoles.filter((t) => t.siteId === siteId);
  const [tid, setTid] = useState(focus?.tid || "");
  const tender = tList.find((t) => String(t.id) === tid) || tList[0] || null;
  const focusDate = tender?.poles.find((p) => String(p.serial) === focus?.pole)?.castDate || focus?.castDate || "";
  const [day, setDay] = useState(focusDate);
  const [f, setF] = useState({ date: data.today, mpa: "" });
  const [file, setFile] = useState(null);
  const [k, setK] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!tender) return <div className="card-desc">No poles are logged as cast yet. Enter the daily logs first; each casting date then appears here.</div>;
  const groups = Object.values(tender.poles.reduce((m, p) => { (m[p.castDate] = m[p.castDate] || { castDate: p.castDate, poles: [] }).poles.push(p); return m; }, {})).sort((a, b) => b.castDate.localeCompare(a.castDate));
  const sel = groups.find((g) => g.castDate === day) || null;
  const age = sel && f.date >= sel.castDate ? days(sel.castDate, f.date) : null;
  const need = age == null ? null : data.cube.bands.find((b) => age >= b.from) || null;
  const serials = (g) => g.poles.map((p) => p.serial);
  // the results of one date, same value on several poles shown once
  const results = (g) => Object.values(g.poles.reduce((m, p) => { for (const x of p.tests) { const key = x.id.startsWith("d:") ? x.id : `${x.date}|${x.mpa}`; const r = (m[key] = m[key] || { ...x, ids: new Set(), serials: [] }); r.ids.add(x.id); r.serials.push(p.serial); } return m; }, {})).sort((a, b) => a.date.localeCompare(b.date));
  async function save() {
    setBusy(true);
    try {
      let d = await api.saveTenderProgress(tender.id, { addCubeTest: { castDate: sel.castDate, date: f.date, mpa: f.mpa } });
      setData(d);
      if (file) { d = await uploadPdf(tender, "cube", serials(sel), file); setData(d); }
      showToast(`Result saved for ${sel.poles.length} pole(s) cast on ${sel.castDate}`); setF({ date: data.today, mpa: "" }); setFile(null); setK(k + 1);
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  async function remove(g, r) {
    if (!(await confirmAction({ title: "Delete this result?", message: `${r.mpa} N/mm2 tested ${r.date}, for ${r.serials.length} pole(s) cast on ${g.castDate}.`, confirmLabel: "Delete" }))) return;
    try { setData(await api.saveTenderProgress(tender.id, { removeCubeTests: [...r.ids] })); showToast("Deleted"); } catch (e) { showToast(e.message, "error"); }
  }
  const s = tender.cubeSummary, w = { fontSize: 12 };
  return (
    <>
      <StrengthGuide {...props} />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <label style={w}>Site<br /><select className="cell-input" value={siteId} onChange={(e) => { setSiteId(e.target.value); setTid(""); setDay(""); }}>{siteOpts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label style={w}>Tender<br /><select className="cell-input" value={String(tender.id)} onChange={(e) => { setTid(e.target.value); setDay(""); }}>{tList.map((t) => <option key={t.id} value={t.id}>{t.tenderNumber}{t.cubeSummary.alerts ? ` (${t.cubeSummary.alerts} alerts)` : ""}</option>)}</select></label>
      </div>
      <div style={{ fontSize: 12, margin: "8px 0" }}>{s.poles} poles cast: <span style={{ color: COLOR.achieved }}>{s.passed} achieved {data.cube.target}</span>, <span style={{ color: COLOR.failed }}>{s.failed} failed</span>, {s.low} low early result, {s.overdue} waiting for 28-day result.</div>
      <div className="table-wrap"><table className="data-table" style={{ fontSize: 12 }}>
        <thead><tr><th style={{ width: 90 }}>Cast on</th><th style={{ textAlign: "left", paddingLeft: 24 }}>Poles</th><th>Age today</th><th style={{ textAlign: "left" }}>Results (apply to all poles of the date)</th><th style={{ textAlign: "left" }}>Status</th><th></th></tr></thead>
        <tbody>{groups.map((g) => { const list = results(g); return (
          <tr key={g.castDate} style={day === g.castDate ? { background: "#EEF3F6" } : undefined}>
            <td style={{ fontWeight: 700 }}>{g.castDate}</td><td style={{ textAlign: "left", paddingLeft: 24 }}>{ranges(serials(g))}</td><td>{g.poles[0].age} days</td>
            <td style={{ textAlign: "left" }}>{list.map((r) => <div key={r.id}>{resultText(r)} ({r.date}) <strong style={{ color: OUT(r, data.cube.target)[1] }}>{OUT(r, data.cube.target)[0]}</strong>{r.serials.length < g.poles.length ? ` - poles ${ranges(r.serials)} only` : ""} <button className="btn btn-sm" title="Delete" onClick={() => remove(g, r)}>✕</button></div>)}{!list.length && "-"}</td>
            <td style={{ textAlign: "left" }}>{[...new Set(g.poles.map((p) => p.status.label))].map((l) => { const p = g.poles.find((x) => x.status.label === l); return <div key={l} style={{ color: p.status.alert ? COLOR.failed : COLOR[p.strength], fontWeight: 700 }}>{l}</div>; })}</td>
            <td><button className="btn btn-primary" onClick={() => { setDay(g.castDate); setF({ date: data.today, mpa: "" }); }}>Add result</button></td>
          </tr>); })}</tbody>
      </table></div>
      {sel && (
        <div style={{ border: "2px solid #4F6B7A", borderRadius: 8, padding: 10, marginTop: 10 }}>
          <strong style={{ fontSize: 13 }}>New result for {sel.poles.length} pole(s) cast on {sel.castDate}</strong> <span style={{ fontSize: 12 }}>(serials {ranges(serials(sel))})</span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginTop: 6 }}>
            <label style={w}>Test date<br /><input type="date" min={sel.castDate} max={data.today} className="cell-input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label style={w}>Strength (N/mm2)<br /><input type="number" min="0" step="any" className="cell-input" style={{ width: 100, border: "1px solid #aab3c0" }} value={f.mpa} onChange={(e) => setF({ ...f, mpa: e.target.value })} /></label>
            <label style={w}>PDF report (optional)<br /><input key={k} type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files[0] || null)} /></label>
            <button className="btn btn-primary" disabled={busy || f.mpa === "" || age == null} onClick={save}>Save result</button>
            <button className="btn" onClick={() => setDay("")}>Close</button>
          </div>
          {age != null && <div style={{ fontSize: 12, marginTop: 6 }}>Age on test date: <strong>{age} days</strong>. {need ? <>Expected at least <strong>{need.min} N/mm2</strong>.{f.mpa !== "" && <strong style={{ color: Number(f.mpa) >= need.min ? COLOR.achieved : COLOR.failed }}> {Number(f.mpa) >= need.min ? (Number(f.mpa) >= data.cube.target ? `Achieves ${data.cube.target} - can be released.` : `Meets this stage, but ${data.cube.target} not yet reached.`) : "Below expected."}</strong>}</> : "Under 7 days: recorded but not judged."}</div>}
        </div>
      )}
      <div style={{ marginTop: 10 }}><strong style={{ fontSize: 13 }}>Cube test reports (PDF)</strong><FileList {...props} tender={tender} kind="cube" /></div>
    </>
  );
}
