import { useState } from "react";
import { api } from "../api";
import { actualQtyUnit, concreteVolPerPole, laborFieldsFor, tenderMaterialRows } from "../utils/tenderUnits";
import { printProgressReport } from "../utils/progressReport";

// Ongoing Tenders for the sites (2026-12-06). The site user records what has been done TO DATE (poles produced, material used,
// labour and petty cash) at any stage of a tender, and prints the progress report (% completion) for the progress meeting.
// The record is kept apart from costing: it feeds this report only.
const field = { border: "1px solid #aab3c0", borderRadius: 6, padding: "6px 8px", background: "#fff" };
const EITHER = ["sand", "metal"], DEFAULT_KG = { sand: 4000, metal: 4200 };
const box = { border: "1px solid #c3c9d3", borderRadius: 8, padding: 10, marginBottom: 10 };

export default function SiteOngoing(props) {
  const { data, showToast } = props;
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const list = data.tenders.filter((t) => !t.costCompleted && !t.progress.finishedAt);
  const t = list.find((x) => x.id === open);
  return (
    <>
      <div style={{ fontSize: 13, marginBottom: 8 }}>Record what the site has done <strong>to date</strong> for each tender, then print the progress report for the meeting. You can record again and print again at any time.</div>
      <div className="table-wrap" style={{ marginBottom: 12 }}><table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Tender</th><th>Site</th><th>Pole</th><th>Tender qty</th><th>Poles produced</th><th>Completion</th><th style={{ textAlign: "left" }}>Last site record</th><th></th></tr></thead>
        <tbody>
          {list.map((x) => { const sp = x.siteProgress, pct = (x.cast / Math.max(1, x.qty)) * 100; return (
            <tr key={x.id}><td style={{ textAlign: "left", fontWeight: 700 }}>{x.tenderNumber}</td><td>{x.siteName}</td><td>{x.productName}</td><td>{x.qty}</td><td>{x.cast}</td><td>{pct.toFixed(1)}%</td>
              <td style={{ textAlign: "left" }}>{sp ? `${sp.asAt} · ${sp.produced} poles · by ${sp.savedBy}` : <span style={{ color: "#A8502F" }}>Not recorded yet</span>}</td>
              <td style={{ whiteSpace: "nowrap" }}><button className="btn btn-primary" onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? "Close" : "Record actuals"}</button>{" "}
                <button className="btn" disabled={!sp || busy === x.id} title={sp ? "" : "Record the actuals first"} onClick={async () => { setBusy(x.id); await printProgressReport(x.id, showToast); setBusy(null); }}>⎙ Progress report</button></td></tr>
          ); })}
          {!list.length && <tr><td colSpan={8} style={{ textAlign: "left" }}>No ongoing tender.</td></tr>}
        </tbody>
      </table></div>
      {t && <ProgressForm key={`${t.id}-${t.siteProgress?.savedOn}-${t.cast}`} {...props} t={t} onSaved={() => {}} />}
    </>
  );
}

function ProgressForm({ data, setData, showToast, t }) {
  const c = t.siteProgress || {};
  const str = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v)]));
  const [f, setF] = useState({ asAt: c.asAt || data.today, produced: String(c.produced ?? t.cast ?? 0), material: str(c.material), labor: str(c.labor), pettyCash: str(c.pettyCash), note: c.note || "" });
  const [kg, setKg] = useState({});
  const [busy, setBusy] = useState(false);
  const ref = data.costRef;
  const concrete = concreteVolPerPole(t, ref);
  const rows = [...(concrete ? [{ id: "concrete_m3", name: "Concrete (supplied ready-mixed)", unit: "M3" }] : []), ...tenderMaterialRows(t, ref).map((m) => ({ id: m.id, name: m.name, unit: actualQtyUnit(m.id, m.uom) }))];
  const set = (g, k, v) => setF((p) => ({ ...p, [g]: { ...p[g], [k]: v } }));
  const perCube = (id) => ref.conversions?.[id]?.Cube || DEFAULT_KG[id];
  const input = (g, k) => <input type="number" min="0" step="any" style={{ ...field, width: 130, textAlign: "right" }} value={f[g][k] ?? ""} onChange={(e) => set(g, k, e.target.value)} />;
  async function save(print) {
    setBusy(true);
    try { setData(await api.saveSiteProgress(t.id, f)); showToast("Site record saved"); if (print) await printProgressReport(t.id, showToast); }
    catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  const pct = Math.min(100, ((Number(f.produced) || 0) / Math.max(1, t.qty)) * 100);
  return (
    <div style={{ borderTop: "2px solid var(--accent)", paddingTop: 10 }}>
      <div style={{ fontSize: 14, marginBottom: 6 }}><strong>{t.tenderNumber}</strong> · {t.siteName} · {t.productName} · {t.cast} of {t.qty} poles in the daily log</div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>1. Progress</strong>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 6, alignItems: "flex-end" }}>
          <label style={{ fontSize: 12 }}>Figures are up to (date)<br /><input type="date" max={data.today} style={field} value={f.asAt} onChange={(e) => setF({ ...f, asAt: e.target.value })} /></label>
          <label style={{ fontSize: 12 }}>Poles produced to date<br /><input type="number" min="0" max={t.qty} step="1" style={{ ...field, width: 130, textAlign: "right" }} value={f.produced} onChange={(e) => setF({ ...f, produced: e.target.value })} /></label>
          <button className="btn btn-sm" onClick={() => setF({ ...f, produced: String(t.cast) })}>Use the daily log count ({t.cast})</button>
          <span style={{ fontSize: 13 }}>Completion: <strong>{pct.toFixed(1)}%</strong></span>
        </div>
      </div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>2. Material used to date</strong>
        <table className="data-table" style={{ fontSize: 13, marginTop: 6 }}><tbody>
          {rows.map((m) => <tr key={m.id}><td style={{ textAlign: "left" }}>{m.name}</td><td>{input("material", m.id)}</td><td style={{ textAlign: "left" }}>{m.unit}</td>
            <td style={{ textAlign: "left" }}>{EITHER.includes(m.id) && <span style={{ fontSize: 12 }}>or type Kg <input type="number" min="0" style={{ ...field, width: 110 }} value={kg[m.id] ?? ""} onChange={(e) => { const v = e.target.value; setKg({ ...kg, [m.id]: v }); set("material", m.id, v === "" ? "" : String(Math.round((Number(v) / perCube(m.id)) * 1000) / 1000)); }} /></span>}</td></tr>)}
        </tbody></table>
      </div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>3. Labour cost paid to date (Rs.)</strong>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6 }}>{laborFieldsFor(t.siteId, ref.sites, f.labor).map((x) => <label key={x.key} style={{ fontSize: 12 }}>{x.label}<br />{input("labor", x.key)}</label>)}</div>
      </div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>4. Petty cash spent at site for this tender to date (Rs.)</strong><div style={{ marginTop: 6 }}>{input("pettyCash", "total")}</div>
        <label style={{ fontSize: 12, display: "block", marginTop: 8 }}>Note (optional)<br /><input style={{ ...field, width: "100%" }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn" disabled={busy} onClick={() => save(false)}>Save record</button>
        <button className="btn btn-primary" disabled={busy || !(Number(f.produced) > 0)} onClick={() => save(true)}>Save & print progress report</button>
      </div>
    </div>
  );
}
