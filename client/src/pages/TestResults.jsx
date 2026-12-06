import { useState } from "react";
import { api } from "../api";
import CubeTests from "../components/CubeTests";
import { FileList, uploadPdf } from "../components/TestFiles";
import { pendingCubes, tenderReadiness } from "../context/ProgressContext";

export default function TestResults(props) {
  const { data, focus } = props;
  const [tab, setTab] = useState("cube");
  const [pick, setPick] = useState(focus || null);
  const pending = pendingCubes(data);
  const forTest = data.tenders.filter((t) => tenderReadiness(t, data).code === "forTest").length;
  const groups = Object.values(pending.reduce((m, p) => { const k = `${p.tender.id}|${p.castDate}|${p.stage}`; (m[k] = m[k] || { ...p, serials: [] }).serials.push(p.serial); return m; }, {})).sort((a, b) => a.due.localeCompare(b.due));
  return (
    <>
      <div className="tabs" style={{ padding: 0, marginBottom: 12 }}>{[["cube", `Cube tests${pending.length ? ` (${pending.length} pending)` : ""}`], ["internal", "Internal tests"], ["external", `External tests${forTest ? ` (${forTest} waiting)` : ""}`]].map(([k, l]) => <button key={k} className={"tab-btn" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "cube" && (
        <>
          {groups.length > 0 && (
            <div style={{ border: "1px solid #f0c36d", background: "#fff8e8", borderRadius: 6, padding: 10, marginBottom: 10, fontSize: 12, maxHeight: 150, overflow: "auto" }}>
              <strong>🔔 Pending cube test results</strong>
              {groups.map((g) => <div key={`${g.tender.id}${g.castDate}${g.stage}`} style={{ marginTop: 3 }}><button className="btn btn-sm" style={{ marginRight: 8 }} onClick={() => setPick({ siteId: g.tender.siteId, tid: String(g.tender.id), castDate: g.castDate, k: Date.now() })}>Open</button>{g.tender.siteName} · {g.tender.tenderNumber} · {g.stage} result for {g.serials.length} pole(s) cast {g.castDate} (due {g.due})</div>)}
            </div>
          )}
          <CubeTests key={pick?.k || 0} {...props} focus={pick} />
        </>
      )}
      {tab !== "cube" && <PoleTests key={tab} {...props} kind={tab} />}
    </>
  );
}

// Internal and external tests: date, tested pole, result, PDF.
function PoleTests(props) {
  const { data, setData, showToast, confirmAction, user, kind } = props;
  const external = kind === "external", engineer = user.role === "level2";
  const list = data.tenders.filter((t) => t.poles.length);
  const first = external ? list.find((t) => tenderReadiness(t, data).code === "forTest") : null;
  const [tid, setTid] = useState(String((first || list[0])?.id || ""));
  const t = list.find((x) => String(x.id) === tid) || list[0];
  const blank = { date: data.today, serial: "", result: "pass", strength: "", client: "", note: "" };
  const [f, setF] = useState(blank);
  const [file, setFile] = useState(null);
  const [k, setK] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!t) return <div className="card-desc">No pole is logged as cast yet.</div>;
  const pr = t.progress, ready = tenderReadiness(t, data);
  const rows = external ? (pr.externalTest ? [pr.externalTest] : []) : pr.internalTests;
  const open = engineer && (!external || ready.code === "forTest");
  async function save() {
    setBusy(true);
    try {
      let d = await api.saveTenderProgress(t.id, external ? { externalTest: f } : { internalTests: [...pr.internalTests, f] });
      setData(d);
      if (file) { d = await uploadPdf(t, kind, [Number(f.serial)], file); setData(d); }
      showToast("Test saved"); setF(blank); setFile(null); setK(k + 1);
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  async function attach(serial, pdf) { if (!pdf) return; try { setData(await uploadPdf(t, kind, [serial], pdf)); showToast("PDF attached"); } catch (e) { showToast(e.message, "error"); } }
  async function remove(i) {
    if (!(await confirmAction({ title: "Delete this test?", message: "The test record is removed.", confirmLabel: "Delete" }))) return;
    try { setData(await api.saveTenderProgress(t.id, external ? { externalTest: null } : { internalTests: pr.internalTests.filter((_, j) => j !== i) })); } catch (e) { showToast(e.message, "error"); }
  }
  const w = { display: "block", fontSize: 12 };
  return (
    <>
      <label style={w}>Tender<br /><select className="cell-input" value={String(t.id)} onChange={(e) => { setTid(e.target.value); setF(blank); }}>{list.map((x) => <option key={x.id} value={x.id}>{x.tenderNumber} - {x.siteName}</option>)}</select></label>
      <div style={{ fontSize: 13, margin: "8px 0" }}>{external ? <>Status: <strong>{ready.text}</strong></> : "Engineer tests a randomly picked pole during manufacture."}</div>
      <div className="table-wrap"><table className="data-table" style={{ fontSize: 12 }}>
        <thead><tr><th>Test date</th><th>Pole</th><th>Result</th><th>Strength / reading</th>{external && <th>Client</th>}<th style={{ textAlign: "left" }}>Comment</th><th>By</th><th style={{ textAlign: "left" }}>PDF report</th><th></th></tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.serial}</td><td style={{ fontWeight: 700, color: r.result === "pass" ? "#0f7a3d" : "#c0392b" }}>{r.result === "pass" ? "Passed" : "Failed"}</td><td>{r.strength || "-"}</td>{external && <td>{r.client || "-"}</td>}<td style={{ textAlign: "left" }}>{r.note || "-"}</td><td>{r.by || "-"}</td>
            <td style={{ textAlign: "left" }}><FileList {...props} tender={t} kind={kind} serial={r.serial} />{engineer && <input type="file" accept="application/pdf,.pdf" onChange={(e) => { attach(r.serial, e.target.files[0]); e.target.value = ""; }} />}</td>
            <td>{engineer && !pr.delivery && <button className="btn btn-sm" onClick={() => remove(i)}>Delete</button>}</td></tr>)}
          {!rows.length && <tr><td colSpan={9} style={{ textAlign: "left" }}>No {kind} test recorded.</td></tr>}
        </tbody>
      </table></div>
      {!engineer && <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 6 }}>Recorded by the Engineer (Level-2).</div>}
      {open && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
          <label style={w}>Test date<br /><input type="date" max={data.today} min={external ? t.maturityDate : undefined} className="cell-input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label style={w}>{external ? "Pole chosen by client" : "Tested pole"}<br /><select className="cell-input" value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })}><option value="">Select…</option>{t.castSerials.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          {!external && <button className="btn" onClick={() => setF({ ...f, serial: String(t.castSerials[Math.floor(Math.random() * t.castSerials.length)]) })}>Pick at random</button>}
          <label style={w}>Result<br /><select className="cell-input" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}><option value="pass">Passed</option><option value="fail">Failed</option></select></label>
          <label style={w}>Strength / reading<br /><input className="cell-input" value={f.strength} onChange={(e) => setF({ ...f, strength: e.target.value })} /></label>
          {external && <label style={w}>Client representative<br /><input className="cell-input" value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} /></label>}
          <label style={{ ...w, flex: 1 }}>Comment{external ? "" : " (required)"}<br /><input className="cell-input" style={{ width: "100%" }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <label style={w}>PDF report<br /><input key={k} type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files[0] || null)} /></label>
          <button className="btn btn-primary" disabled={busy || !f.serial || (!external && !f.note.trim())} onClick={save}>Save test</button>
        </div>
      )}
    </>
  );
}
