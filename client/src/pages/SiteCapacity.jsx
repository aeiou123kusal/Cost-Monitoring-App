import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";

// Prevailing production capacity of each site: average poles per day for each pole type.
// Leave a cell blank (or 0) when the site cannot make that pole type.
export default function SiteCapacity() {
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const [vals, setVals] = useState({}); // "site|product" -> string
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load() {
    const d = await api.siteCapacity();
    setData(d);
    const m = {};
    for (const s of d.sites) for (const p of d.products) {
      const v = d.capacity?.[s.id]?.[p.id];
      m[`${s.id}|${p.id}`] = v ? String(v) : "";
    }
    setVals(m);
    setDirty(false);
  }
  useEffect(() => { load().catch((e) => showToast(e.message, "error")); }, []);

  async function save() {
    setSaving(true);
    try {
      const rows = [];
      for (const s of data.sites) for (const p of data.products) rows.push({ siteId: s.id, productId: p.id, dailyAvg: vals[`${s.id}|${p.id}`] });
      await api.saveSiteCapacity(rows);
      await load();
      showToast("Site capacity saved");
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <>
      <TopBar title="Site Capacity" subtitle="Prevailing production capacity of each site - average poles per day, by pole type" />
      <div className="content">
        <div className="card">
          <div className="card-body">
            <div className="card-desc" style={{ marginBottom: 12 }}>
              Enter the average number of poles a site can cast per day. Leave a cell blank when the site has no capacity for that pole type. The Overhead Calculator (Std Cost Rates) uses these averages: effective capacity = average - 1 pole per day.
            </div>
            {!data ? <div className="loading-block">Loading…</div> : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th style={{ textAlign: "left" }}>Site</th>{data.products.map((p) => <th key={p.id}>{p.name}</th>)}</tr>
                    </thead>
                    <tbody>
                      {data.sites.map((s) => (
                        <tr key={s.id}>
                          <td className="row-label" style={{ textAlign: "left" }}>{s.name}</td>
                          {data.products.map((p) => {
                            const k = `${s.id}|${p.id}`;
                            return (
                              <td key={p.id} style={{ textAlign: "right" }}>
                                <input type="number" min="0" step="any" placeholder="No" value={vals[k] ?? ""} style={{ width: 80, textAlign: "right" }}
                                  onChange={(e) => { setVals((m) => ({ ...m, [k]: e.target.value })); setDirty(true); }} />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ marginTop: 14 }}>
                  <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save Site Capacity"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
