import { useState } from "react";
import { api } from "../api";
import { costState } from "../context/ProgressContext";
import { actualQtyUnit, concreteVolPerPole, laborFieldsFor, tenderMaterialRows } from "../utils/tenderUnits";

const field = { border: "1px solid #aab3c0", borderRadius: 6, padding: "6px 8px", background: "#fff" };
const EITHER = ["sand", "metal"], DEFAULT_KG = { sand: 4000, metal: 4200 };

export default function TenderCosts(props) {
  const { data } = props;
  const [open, setOpen] = useState(null);
  const order = { pending: 0, submitted: 1, casting: 2, accepted: 3 };
  const list = [...data.tenders].sort((a, b) => order[costState(a).code] - order[costState(b).code]);
  const t = data.tenders.find((x) => x.id === open);
  return (
    <>
      <div className="table-wrap" style={{ marginBottom: 12 }}><table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Tender</th><th>Site</th><th>Pole</th><th>Cast / Qty</th><th>Casting period</th><th style={{ textAlign: "left" }}>Cost status</th><th></th></tr></thead>
        <tbody>
          {list.map((x) => { const s = costState(x); return (
            <tr key={x.id}><td style={{ textAlign: "left", fontWeight: 700 }}>{x.tenderNumber}</td><td>{x.siteName}</td><td>{x.productName}</td><td>{x.cast} / {x.qty}</td><td>{x.castingDone ? `${x.firstCast} to ${x.lastCast}` : "-"}</td>
              <td style={{ textAlign: "left" }}><span style={{ background: s.bg, color: s.ink, fontWeight: 700, borderRadius: 10, padding: "2px 9px", fontSize: 12 }}>{s.text}</span></td>
              <td>{s.code !== "casting" && <button className={"btn" + (s.code === "pending" ? " btn-primary" : "")} onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? "Close" : s.code === "pending" ? "Record cost" : "View"}</button>}</td></tr>
          ); })}
          {!list.length && <tr><td colSpan={7} style={{ textAlign: "left" }}>No tender yet.</td></tr>}
        </tbody>
      </table></div>
      {t && <CostForm key={`${t.id}-${t.siteCost?.status}`} {...props} t={t} />}
    </>
  );
}

function CostForm({ data, setData, showToast, confirmAction, user, t }) {
  const c = t.siteCost || {};
  const str = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v)]));
  const [f, setF] = useState({ material: str(c.material), labor: str(c.labor), pettyCash: str(c.pettyCash), note: c.note || "" });
  const [kg, setKg] = useState({}); // sand / metal typed in Kg: { sand: "12000" }
  const [busy, setBusy] = useState(false);
  const isAdmin = user.role === "admin";
  const locked = c.status === "accepted" || (c.status === "submitted" && !isAdmin);
  const ref = data.costRef;
  const concrete = concreteVolPerPole(t, ref);
  const rows = [...(concrete ? [{ id: "concrete_m3", name: "Concrete (supplied ready-mixed)", unit: "M3" }] : []), ...tenderMaterialRows(t, ref).map((m) => ({ id: m.id, name: m.name, unit: actualQtyUnit(m.id, m.uom) }))];
  const set = (g, k, v) => setF((p) => ({ ...p, [g]: { ...p[g], [k]: v } }));
  const perCube = (id) => ref.conversions?.[id]?.Cube || DEFAULT_KG[id];
  const run = async (fn, msg) => { setBusy(true); try { await fn(); showToast(msg); } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); } };
  async function save(submit) {
    if (submit && !(await confirmAction({ title: "Submit tender cost?", message: "After submitting, only the Admin can return it for changes.", confirmLabel: "Submit", danger: false }))) return;
    await run(async () => setData(await api.saveSiteCost(t.id, { ...f, submit })), submit ? "Cost submitted" : "Draft saved");
  }
  async function accept() {
    if (!(await confirmAction({ title: "Accept into costing?", message: `These figures, casting ${t.firstCast} to ${t.lastCast} and ${t.cast} poles produced are saved as the actual results of ${t.tenderNumber} in Ongoing Tenders. Actual results saved there before for this tender are REPLACED.`, confirmLabel: "Accept", danger: false }))) return;
    await run(async () => {
      await api.saveTenderRecords(t.id, { castStart: t.firstCast, castEnd: t.lastCast, polesProduced: String(t.cast), material: c.material, labor: c.labor, pettyCash: c.pettyCash });
      setData(await api.siteCostStatus(t.id, { status: "accepted" }));
    }, "Saved into costing");
  }
  const input = (g, k) => <input type="number" min="0" step="any" disabled={locked} style={{ ...field, width: 130, textAlign: "right" }} value={f[g][k] ?? ""} onChange={(e) => set(g, k, e.target.value)} />;
  const box = { border: "1px solid #c3c9d3", borderRadius: 8, padding: 10, marginBottom: 10 };
  return (
    <>
      <div style={{ fontSize: 14, marginBottom: 6 }}><strong>{t.tenderNumber}</strong> · {t.siteName} · {t.cast} poles cast {t.firstCast} to {t.lastCast}</div>
      {c.status === "returned" && <div style={{ ...box, background: "#fdecea", color: "#c0392b", fontSize: 13 }}>Returned by Admin: {c.returnNote || "please check the figures"}</div>}
      {c.submittedOn && <div style={{ fontSize: 12, color: "var(--ink-muted)", marginBottom: 6 }}>Submitted by {c.submittedBy} on {c.submittedOn}</div>}
      <div style={box}>
        <strong style={{ fontSize: 13 }}>1. Material actually used (whole tender)</strong>
        <table className="data-table" style={{ fontSize: 13, marginTop: 6 }}><tbody>
          {rows.map((m) => <tr key={m.id}><td style={{ textAlign: "left" }}>{m.name}</td><td>{input("material", m.id)}</td><td style={{ textAlign: "left" }}>{m.unit}</td>
            <td style={{ textAlign: "left" }}>{EITHER.includes(m.id) && !locked && <span style={{ fontSize: 12 }}>or type Kg <input type="number" min="0" style={{ ...field, width: 110 }} value={kg[m.id] ?? ""} onChange={(e) => { const v = e.target.value; setKg({ ...kg, [m.id]: v }); set("material", m.id, v === "" ? "" : String(Math.round((Number(v) / perCube(m.id)) * 1000) / 1000)); }} /></span>}</td></tr>)}
        </tbody></table>
      </div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>2. Labour cost paid (Rs.)</strong>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6 }}>{laborFieldsFor(t.siteId, ref.sites, f.labor).map((x) => <label key={x.key} style={{ fontSize: 12 }}>{x.label}<br />{input("labor", x.key)}</label>)}</div>
      </div>
      <div style={box}>
        <strong style={{ fontSize: 13 }}>3. Petty cash spent at site for this tender (Rs.)</strong><div style={{ marginTop: 6 }}>{input("pettyCash", "total")}</div>
        <label style={{ fontSize: 12, display: "block", marginTop: 8 }}>Note<br /><input disabled={locked} style={{ ...field, width: "100%" }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!locked && !(isAdmin && c.status === "submitted") && <><button className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button><button className="btn btn-primary" disabled={busy} onClick={() => save(true)}>Submit cost</button></>}
        {isAdmin && c.status === "submitted" && <>
          <button className="btn" disabled={busy} onClick={() => save(true)}>Save my corrections</button>
          <button className="btn btn-primary" disabled={busy} onClick={accept}>Accept into costing</button>
          <button className="btn" disabled={busy} onClick={() => run(async () => setData(await api.siteCostStatus(t.id, { status: "returned", note: f.note })), "Returned to site")}>Return to site (note above is sent)</button>
        </>}
        {isAdmin && c.status === "accepted" && <button className="btn" disabled={busy} onClick={() => run(async () => setData(await api.siteCostStatus(t.id, { status: "returned", note: "Reopened by Admin" })), "Reopened")}>Reopen for the site</button>}
      </div>
    </>
  );
}
