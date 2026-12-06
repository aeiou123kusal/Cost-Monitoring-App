import { useEffect, useMemo, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import DonutChart from "../components/DonutChart";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtNumber } from "../utils/format";

export default function Production() {
  const { selectedMonthId, reference, showToast, confirmAction } = useApp();
  const [values, setValues] = useState({}); // key `${siteId}|${productId}` -> qty
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [siteId, setSiteId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("");

  useEffect(() => {
    if (!selectedMonthId) return;
    load();
  }, [selectedMonthId]);

  function load() {
    setLoading(true);
    api.production(selectedMonthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[`${r.siteId}|${r.productId}`] = r.qty;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }

  const sites = reference?.sites || [];
  const products = reference?.products || [];
  const activeProducts = products.filter((p) => !p.discontinued);

  // Totals are built from the same activeProducts list the table body renders, so
  // the footer always foots up to exactly what's visible - a discontinued product
  // hidden from the rows can't silently pad the total out from underneath it.
  const siteVolumes = useMemo(() => {
    const vol = {};
    for (const site of sites) {
      vol[site.id] = activeProducts.reduce((sum, p) => sum + (Number(values[`${site.id}|${p.id}`]) || 0) * p.volumeM3, 0);
    }
    return vol;
  }, [values, sites, activeProducts]);

  const siteTotals = useMemo(() => {
    const tot = {};
    for (const site of sites) {
      tot[site.id] = activeProducts.reduce((sum, p) => sum + (Number(values[`${site.id}|${p.id}`]) || 0), 0);
    }
    return tot;
  }, [values, sites, activeProducts]);

  const currentValue = siteId && productId ? Number(values[`${siteId}|${productId}`]) || 0 : null;

  async function submitEntry(e) {
    e.preventDefault();
    if (!siteId || !productId || qty === "") {
      showToast("Select a site, a product and enter a quantity", "error");
      return;
    }
    setSubmitting(true);
    try {
      const qtyNum = Math.max(0, Number(qty) || 0);
      await api.saveProduction(selectedMonthId, [{ siteId, productId, qty: qtyNum }]);
      setValues((prev) => ({ ...prev, [`${siteId}|${productId}`]: qtyNum }));
      const siteName = sites.find((s) => s.id === siteId)?.name;
      const productName = products.find((p) => p.id === productId)?.name;
      showToast(`Saved: ${fmtNumber(qtyNum)} × ${productName} at ${siteName}`);
      setProductId("");
      setQty("");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function clearAll() {
    const ok = await confirmAction({
      title: "Clear production entries?",
      message: "This sets every site/product quantity back to 0 for this month. This cannot be undone.",
      confirmLabel: "Clear entries",
    });
    if (!ok) return;
    setClearing(true);
    try {
      const rows = [];
      for (const s of sites) for (const p of products) rows.push({ siteId: s.id, productId: p.id, qty: 0 });
      await api.saveProduction(selectedMonthId, rows);
      setValues({});
      showToast("Production records cleared");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setClearing(false);
    }
  }

  return (
    <>
      <TopBar title="Production Records" subtitle="Enter no. of poles produced, by site and product type" />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="page-layout">
            <div className="page-main">
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Add / update a production entry</div>
                    <div className="card-desc">Select a site and product, enter the quantity produced, and it will appear in the table below.</div>
                  </div>
                </div>
                <div className="card-body">
                  <form onSubmit={submitEntry}>
                    <div className="entry-bar">
                      <div className="entry-field">
                        <span className="entry-step">1 · Site</span>
                        <select value={siteId} onChange={(e) => setSiteId(e.target.value)} required>
                          <option value="">Select site…</option>
                          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                      <div className="entry-field">
                        <span className="entry-step">2 · Product</span>
                        <select value={productId} onChange={(e) => setProductId(e.target.value)} required>
                          <option value="">Select product…</option>
                          {activeProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                      <div className="entry-field">
                        <span className="entry-step">3 · Qty Produced</span>
                        <input type="number" min="0" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} required />
                      </div>
                      <button type="submit" className="btn btn-primary entry-submit" disabled={submitting}>
                        {submitting ? "Saving…" : "Add / Update"}
                      </button>
                    </div>
                    {currentValue !== null && (
                      <div className="entry-hint">
                        Currently recorded for this site &amp; product: <strong>{fmtNumber(currentValue)}</strong> — saving will overwrite it.
                      </div>
                    )}
                  </form>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Units produced this month</div>
                    <div className="card-desc">Live totals — drives material cost, quality incentives, test-pole charges and HO cost apportionment.</div>
                  </div>
                  <button className="btn btn-sm btn-danger" disabled={clearing || loading} onClick={clearAll}>
                    {clearing ? "Clearing…" : "Clear All"}
                  </button>
                </div>
                <div className="card-body no-pad">
                  {loading ? (
                    <div className="loading-block">Loading…</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Product</th>
                            {sites.map((s) => <th key={s.id}>{s.name}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {activeProducts.map((p) => (
                            <tr key={p.id}>
                              <td className="row-label">{p.name}<div className="row-sub">{p.volumeM3} m³ / pole</div></td>
                              {sites.map((s) => (
                                <td key={s.id} className="mono">{fmtNumber(values[`${s.id}|${p.id}`] || 0)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td>Total Units</td>
                            {sites.map((s) => <td key={s.id}>{fmtNumber(siteTotals[s.id])}</td>)}
                          </tr>
                          <tr>
                            <td>Concrete Volume (m³)</td>
                            {sites.map((s) => <td key={s.id}>{fmtNumber(siteVolumes[s.id], 2)}</td>)}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="page-charts">
              <DonutChart
                title="Site-wise Production (Poles)"
                data={sites.map((s) => ({ label: s.name, value: siteTotals[s.id] || 0 }))}
                formatValue={(n) => fmtNumber(n)}
              />
              <DonutChart
                title="Site-wise Production (Volume m³)"
                data={sites.map((s) => ({ label: s.name, value: siteVolumes[s.id] || 0 }))}
                formatValue={(n) => fmtNumber(n, 2) + " m³"}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
