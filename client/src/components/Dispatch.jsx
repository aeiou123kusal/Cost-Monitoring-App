import { useState } from "react";
import { api } from "../api";
import { dispatchPdf } from "../utils/dispatchPdf";

// "1-10, 15, 22" -> [1..10, 15, 22]; null when something cannot be read
function parseSerials(txt) {
  const out = [];
  for (const part of String(txt).replace(/\s*[-–]\s*/g, "-").split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)-(\d+)$/.exec(part);
    if (m) { for (let n = Number(m[1]); n <= Number(m[2]) && out.length < 3000; n++) out.push(n); }
    else if (/^\d+$/.test(part)) out.push(Number(part));
    else return null;
  }
  return out;
}
const isFailed = (t, s) => t.poles.find((p) => p.serial === s)?.strength === "failed";

// The transport vehicle list: Level-2 and Admin add; only the Admin removes.
export function Vehicles({ data, setData, showToast, confirmAction, user }) {
  const [f, setF] = useState({ number: "", note: "" });
  const mayEdit = user.role !== "level1";
  const run = async (fn, msg) => { try { setData(await fn()); if (msg) showToast(msg); return true; } catch (e) { showToast(e.message, "error"); return false; } };
  return (
    <details style={{ border: "1px solid #c3c9d3", borderRadius: 8, padding: 10, marginBottom: 10 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>🚚 Transport vehicles ({data.vehicles.filter((v) => v.active).length} in use)</summary>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {data.vehicles.map((v) => (
          <span key={v.id} style={{ border: "1px solid #c3c9d3", borderRadius: 14, padding: "3px 10px", fontSize: 12, opacity: v.active ? 1 : 0.5 }}>
            <strong>{v.number}</strong>{v.note ? ` · ${v.note}` : ""}{!v.active ? " (not in use)" : ""}
            {mayEdit && <button className="btn btn-sm" style={{ marginLeft: 6 }} onClick={() => run(() => api.setVehicle(v.id, !v.active))}>{v.active ? "Stop using" : "Use again"}</button>}
            {user.role === "admin" && <button className="btn btn-sm" title="Remove" style={{ marginLeft: 4 }} onClick={async () => { if (await confirmAction({ title: "Remove vehicle?", message: `${v.number}. Loads already recorded keep the number.`, confirmLabel: "Remove" })) run(() => api.deleteVehicle(v.id), "Removed"); }}>✕</button>}
          </span>
        ))}
        {!data.vehicles.length && <span style={{ fontSize: 12 }}>No vehicle entered yet.</span>}
      </div>
      {mayEdit ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          <input className="cell-input" style={{ border: "1px solid #aab3c0", textAlign: "left" }} placeholder="Vehicle number, e.g. LB-4521" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
          <input className="cell-input" style={{ border: "1px solid #aab3c0", textAlign: "left", width: 220 }} placeholder="Note (driver, type) - optional" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <button className="btn btn-primary" disabled={!f.number.trim()} onClick={async () => { if (await run(() => api.addVehicle(f), "Vehicle added")) setF({ number: "", note: "" }); }}>Add vehicle</button>
        </div>
      ) : <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 6 }}>Vehicles are added by the Engineer (Level-2) or Admin.</div>}
    </details>
  );
}

// Loads already recorded for a tender, with the dispatch report.
export function LoadList({ t, data, setData, showToast, confirmAction, user }) {
  const loads = t.progress.loads || [];
  if (!loads.length) return null;
  const pdf = (only) => { try { dispatchPdf(t, only); } catch (e) { showToast(e.message, "error"); } };
  async function remove(l) {
    if (!(await confirmAction({ title: `Delete load ${l.no}?`, message: `${l.serials.length} pole(s) go back to the Pole Stack${t.progress.delivery ? " and the tender is no longer Completed" : ""}.`, confirmLabel: "Delete load" }))) return;
    try { setData(await api.deleteLoad(t.id, l.id)); showToast("Load deleted"); } catch (e) { showToast(e.message, "error"); }
  }
  return (
    <div style={{ marginTop: 8 }}>
      <div className="table-wrap"><table className="data-table" style={{ fontSize: 12 }}>
        <thead><tr><th style={{ textAlign: "left" }}>Load</th><th>Date</th><th>Vehicle</th><th>Poles</th><th style={{ textAlign: "left" }}>Serial numbers</th><th>Dispatch note</th><th></th></tr></thead>
        <tbody>{loads.map((l) => (
          <tr key={l.id}><td style={{ textAlign: "left", fontWeight: 700 }}>Load {l.no}</td><td>{l.date}</td><td>{l.vehicleNo}</td><td>{l.serials.length}</td>
            <td style={{ textAlign: "left", whiteSpace: "normal", maxWidth: 360 }}>{l.serials.map((s, i) => <span key={s} style={isFailed(t, s) ? { color: "#c0392b", fontWeight: 700 } : undefined}>{i ? ", " : ""}{s}{isFailed(t, s) ? " (failed)" : ""}</span>)}</td>
            <td>{l.dispatchNo || "-"}</td>
            <td style={{ whiteSpace: "nowrap" }}><button className="btn btn-sm" onClick={() => pdf(l.id)}>Delivery report</button>{user.role === "admin" && <button className="btn btn-sm" style={{ marginLeft: 4 }} onClick={() => remove(l)}>Delete</button>}</td></tr>))}</tbody>
      </table></div>
      <button className="btn" style={{ marginTop: 6 }} onClick={() => pdf(null)}>⎙ Dispatch report (all loads)</button>
    </div>
  );
}

// Record the next load: vehicle, date, tick the poles.
export function LoadForm({ t, data, setData, showToast, confirmAction }) {
  const loads = t.progress.loads || [];
  const gone = new Set(loads.flatMap((l) => l.serials));
  const left = t.castSerials.filter((s) => s !== t.progress.testPoleSerial && !gone.has(s));
  const blank = { vehicleId: "", date: data.today, dispatchNo: "", note: "" };
  const [f, setF] = useState(blank);
  const [sel, setSel] = useState([]);
  const [n, setN] = useState("");
  const [rangeTxt, setRangeTxt] = useState("");
  const [ins, setIns] = useState({ fio: "", sup: t.siteSign?.supervisor || "", mgr: t.siteSign?.manager || "", drv: "" });
  const [busy, setBusy] = useState(false);
  const no = Math.max(0, ...loads.map((l) => l.no)) + 1;
  const vehicles = data.vehicles.filter((v) => v.active);
  const chosen = sel.filter((s) => left.includes(s));
  const failed = chosen.filter((s) => isFailed(t, s));
  async function save() {
    const v = vehicles.find((x) => String(x.id) === f.vehicleId);
    if (!(await confirmAction({ title: `Dispatch load ${no}?`, message: `${chosen.length} pole(s) on ${v.number} on ${f.date}.${failed.length ? ` WARNING: pole(s) ${failed.join(", ")} FAILED the strength test.` : ""}${chosen.length === left.length ? " This is the last load: the tender will be Completed." : ""}`, confirmLabel: "Dispatch", danger: failed.length > 0 }))) return;
    setBusy(true);
    try { setData(await api.addLoad(t.id, { ...f, vehicleId: Number(f.vehicleId), serials: chosen, inspectors: [{ role: "Final Inspection Officer", name: ins.fio }, { role: "Site Supervisor", name: ins.sup }, { role: "Site Manager", name: ins.mgr }, { role: "Driver / Received by", name: ins.drv }].filter((x) => x.name.trim()) })); showToast(`Load ${no} recorded`); setSel([]); setF(blank); }
    catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  const w = { fontSize: 12 }, box = { border: "1px solid #aab3c0", textAlign: "left" };
  return (
    <div style={{ border: "2px solid var(--accent)", borderRadius: 8, padding: 10, marginTop: 8 }}>
      <strong>🚚 Load {no}</strong> <span style={{ fontSize: 12 }}>· {left.length} pole(s) still to dispatch</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 6 }}>
        <label style={w}>Vehicle<br /><select className="cell-input" value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}><option value="">{vehicles.length ? "Select…" : "No vehicle in the list"}</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.number}</option>)}</select></label>
        <label style={w}>Loading date<br /><input type="date" className="cell-input" min={t.progress.externalTest?.date} max={data.today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label style={w}>Dispatch note no.<br /><input className="cell-input" style={box} value={f.dispatchNo} onChange={(e) => setF({ ...f, dispatchNo: e.target.value })} /></label>
        <label style={{ ...w, flex: 1 }}>Remarks<br /><input className="cell-input" style={{ ...box, width: "100%" }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", margin: "8px 0 4px", fontSize: 12 }}>
        Tick the poles loaded, or take the first <input type="number" min="1" className="cell-input" style={{ ...box, width: 60 }} value={n} onChange={(e) => setN(e.target.value)} />
        <button className="btn btn-sm" disabled={!(Number(n) > 0)} onClick={() => setSel(left.slice(0, Number(n)))}>Select</button>
        <button className="btn btn-sm" onClick={() => setSel(left)}>All</button><button className="btn btn-sm" onClick={() => setSel([])}>None</button>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", margin: "0 0 6px", fontSize: 12 }}>
        Or type the serial numbers (any order) <input className="cell-input" style={{ ...box, width: 230 }} placeholder="e.g. 1-10, 15, 22" value={rangeTxt} onChange={(e) => setRangeTxt(e.target.value)} />
        <button className="btn btn-sm" disabled={!rangeTxt.trim()} onClick={() => { const nums = parseSerials(rangeTxt); if (!nums) return showToast("Type serial numbers like 1-10, 15, 22", "error"); const ok = nums.filter((x) => left.includes(x)), no = nums.filter((x) => !left.includes(x)); setSel([...new Set([...chosen, ...ok])]); setRangeTxt(""); if (no.length) showToast(`Not available for loading: ${no.slice(0, 8).join(", ")}${no.length > 8 ? "…" : ""}`, "error"); }}>Add to load</button>
        <span style={{ color: "var(--ink-muted)" }}>{chosen.length} selected</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 130, overflow: "auto" }}>
        {left.map((s) => { const on = chosen.includes(s), bad = isFailed(t, s); return (
          <button key={s} aria-pressed={on} onClick={() => setSel(on ? chosen.filter((x) => x !== s) : [...chosen, s])} style={{ minWidth: 46, padding: "4px 8px", borderRadius: 6, cursor: "pointer", fontWeight: 700, fontSize: 12, border: `2px solid ${bad ? "#c0392b" : on ? "#566A3A" : "#c3c9d3"}`, background: on ? (bad ? "#c0392b" : "#566A3A") : bad ? "#fdecea" : "#fff", color: on ? "#fff" : bad ? "#c0392b" : "#14181f" }}>{on ? "✓ " : ""}{s}</button>); })}
      </div>
      {left.some((s) => isFailed(t, s)) && <div style={{ color: "#c0392b", fontSize: 12, marginTop: 4 }}>Red = failed the strength test. It can be loaded, and is marked on the dispatch report.</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, fontSize: 12 }}>
        <span style={{ alignSelf: "center", fontWeight: 700 }}>Names for the delivery report:</span>
        {[["fio", "Final inspection officer"], ["sup", "Site supervisor"], ["mgr", "Site manager"], ["drv", "Driver"]].map(([k, l]) => <label key={k}>{l}<br /><input className="cell-input" style={{ ...box, width: 170 }} value={ins[k]} onChange={(e) => setIns({ ...ins, [k]: e.target.value })} /></label>)}
      </div>
      <button className="btn btn-primary" style={{ marginTop: 8 }} disabled={busy || !f.vehicleId || !chosen.length} onClick={save}>Dispatch load {no} ({chosen.length} pole{chosen.length === 1 ? "" : "s"})</button>
    </div>
  );
}
