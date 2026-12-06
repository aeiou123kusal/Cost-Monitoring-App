import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";

export default function Incentives() {
  const { selectedMonthId, reference, showToast } = useApp();
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!selectedMonthId) return;
    setLoading(true);
    api.incentives(selectedMonthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[r.productId] = r.rate;
        setValues(map);
        setDirty(false);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [selectedMonthId]);

  const products = (reference?.products || []).filter((p) => !p.discontinued);

  async function save() {
    setSaving(true);
    try {
      const rows = products.map((p) => ({ productId: p.id, rate: Number(values[p.id]) || 0 }));
      await api.saveIncentives(selectedMonthId, rows);
      setDirty(false);
      showToast("Incentive rates saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <TopBar title="Quality Based Incentive Rates" subtitle="Rate paid per pole produced, by product type — applies at every site" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Incentive rate per pole</div>
                <div className="card-desc">The app multiplies this rate by units produced at each site to compute Quality Based Incentives automatically.</div>
              </div>
              <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
                {saving ? "Saving…" : "Save Rates"}
              </button>
            </div>
            <div className="card-body no-pad">
              {loading ? (
                <div className="loading-block">Loading…</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Product</th><th>Incentive Rate (Rs. / pole)</th></tr></thead>
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="row-label">{p.name}</td>
                          <td>
                            <input
                              type="number" min="0" step="0.01" className="cell-input" style={{ width: 140 }}
                              value={values[p.id] ?? ""}
                              onChange={(e) => { setValues((v) => ({ ...v, [p.id]: e.target.value })); setDirty(true); }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
