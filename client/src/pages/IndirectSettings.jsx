import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";

export default function IndirectSettings() {
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const [f, setF] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api.indirectSetup().then((d) => { setData(d); setF({ ...d.settings, absorption: { ...d.settings.absorption } }); setReason(""); }).catch((e) => showToast(e.message, "error"));
  useEffect(() => { load(); }, []);
  if (!data || !f) return <><TopBar title="Indirect Settings" subtitle="Working days and Head Office absorption rates" /><div className="content"><div className="loading-block">Loading…</div></div></>;

  const rateChanged = data.sites.some((s) => Number(f.absorption[s.id]) !== Number(data.settings.absorption[s.id]));
  const total = data.sites.reduce((a, s) => a + (Number(f.absorption[s.id]) || 0), 0);
  const other = ["workingDays", "effectiveDays", "effectiveReduction", "stdTenderQty"].some((k) => Number(f[k]) !== Number(data.settings[k]));
  const dirty = rateChanged || other;

  async function save() {
    setBusy(true);
    try {
      const d = await api.saveIndirectSettings({ ...f, reason });
      setData(d); setF({ ...d.settings, absorption: { ...d.settings.absorption } }); setReason("");
      showToast("Settings saved — every tender's indirect cost now uses them");
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  const inp = (k, w = 90) => <input type="number" min="0" step="any" className="cell-input" style={{ width: w, textAlign: "right" }} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;

  return (
    <>
      <TopBar title="Indirect Settings" subtitle="Working days and Head Office absorption rates" />
      <div className="content">
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-header"><div><div className="card-title">Working days</div><div className="card-desc">Changing these changes every calculation, completed tenders included.</div></div></div>
          <div className="card-body">
            <table className="data-table" style={{ maxWidth: 640 }}>
              <tbody>
                <tr><td style={{ textAlign: "left" }}>Working days in a month</td><td>{inp("workingDays")}</td><td style={{ textAlign: "left" }}>For information (a normal month)</td></tr>
                <tr><td style={{ textAlign: "left" }}>Effective working days in a month</td><td>{inp("effectiveDays")}</td><td style={{ textAlign: "left" }}>Used in all calculations: daily cost = monthly cost ÷ this</td></tr>
                <tr><td style={{ textAlign: "left" }}>Average daily production = capacity −</td><td>{inp("effectiveReduction")}</td><td style={{ textAlign: "left" }}>poles per day (capacity from the Site Capacity page)</td></tr>
                <tr><td style={{ textAlign: "left" }}>Standard tender size (poles)</td><td>{inp("stdTenderQty")}</td><td style={{ textAlign: "left" }}>Only to turn "per tender" costs into a catalog cost per pole</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-header"><div><div className="card-title">Head Office absorption rate by site</div><div className="card-desc">The share of Head Office common expenses and finance cost that each site carries. Changing a rate needs a reason, which is kept on record.</div></div></div>
          <div className="card-body">
            <table className="data-table" style={{ maxWidth: 640 }}>
              <thead><tr><th style={{ textAlign: "left" }}>Site location</th><th>Absorption rate (%)</th></tr></thead>
              <tbody>
                {data.sites.map((s) => (
                  <tr key={s.id}><td className="row-label" style={{ textAlign: "left" }}>{s.name}</td>
                    <td><input type="number" min="0" max="100" step="any" className="cell-input" style={{ width: 90, textAlign: "right" }} value={f.absorption[s.id] ?? ""} onChange={(e) => setF({ ...f, absorption: { ...f.absorption, [s.id]: e.target.value } })} /></td></tr>
                ))}
              </tbody>
              <tfoot><tr><td style={{ textAlign: "left" }}>Total</td><td className="mono" style={{ color: Math.round(total * 100) / 100 === 100 ? undefined : "#A8502F" }}>{Math.round(total * 100) / 100}%{Math.round(total * 100) / 100 === 100 ? "" : " (not 100% — part of Head Office cost will not be charged / will be over-charged)"}</td></tr></tfoot>
            </table>
            {rateChanged && (
              <div style={{ marginTop: 12 }}>
                <label>Reason for changing the rate (required)<br />
                  <input className="cell-input" style={{ width: "100%", maxWidth: 640 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Embilipitiya now produces more, so it carries a larger share" /></label>
              </div>
            )}
            <div style={{ marginTop: 14 }}><button className="btn btn-primary" disabled={!dirty || busy} onClick={save}>Save settings</button></div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><div><div className="card-title">Absorption rate history</div></div></div>
          <div className="card-body no-pad">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th style={{ textAlign: "left" }}>Date</th><th style={{ textAlign: "left" }}>Site</th><th>From</th><th>To</th><th style={{ textAlign: "left" }}>Reason</th></tr></thead>
                <tbody>
                  {data.settings.history.length === 0 && <tr><td colSpan={5} style={{ textAlign: "left" }}>No changes yet.</td></tr>}
                  {[...data.settings.history].reverse().map((h, i) => (
                    <tr key={i}><td style={{ textAlign: "left" }}>{String(h.at).slice(0, 10)}</td><td style={{ textAlign: "left" }}>{h.siteName}</td><td className="mono">{h.from}%</td><td className="mono">{h.to}%</td><td style={{ textAlign: "left" }}>{h.reason}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
