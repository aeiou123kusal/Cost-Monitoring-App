import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney } from "../utils/format";

export default function MaterialPrices() {
  const { selectedMonthId, reference, showToast, confirmAction } = useApp();
  const [values, setValues] = useState({}); // `${siteId}|${materialId}` -> price, always in the material's STANDARD unit
  const [original, setOriginal] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conversions, setConversions] = useState({});
  const [displayUom, setDisplayUom] = useState({}); // materialId -> chosen UOM (defaults to standard)
  const [focusedKey, setFocusedKey] = useState(null); // `${siteId}|${materialId}` currently being edited

  useEffect(() => {
    if (!selectedMonthId) return;
    load();
  }, [selectedMonthId]);

  useEffect(() => {
    api.settings().then((data) => setConversions(data.materialUomConversions || {})).catch(() => {});
  }, []);

  function load() {
    setLoading(true);
    api.materialPrices(selectedMonthId)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[`${r.siteId}|${r.materialId}`] = r.price;
        setValues(map);
        setOriginal(map);
        setDirty(false);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }

  const sites = reference?.sites || [];
  const materials = reference?.materials || [];
  const suppliedSites = sites.filter((s) => s.suppliedFrom);

  // A cell is "derived" - shown read-only, priced from elsewhere - only where BOTH:
  // the site has no batching plant of its own (suppliedFrom) AND the material is an
  // actual concrete-mix ingredient (sand/metal/cement/chemical/water). Reinforcement
  // steel (HTS/Tor Bar/MS Rods) and Mould Oil are bought separately even at a
  // suppliedFrom site, so those stay normally editable there (2026-09-11 correction -
  // the previous version wrongly derived every material for a suppliedFrom site).
  function isDerived(site, material) {
    return !!(site.suppliedFrom && material.concreteMix);
  }

  // factor = how many standard units equal 1 of the chosen alternate unit.
  function factorFor(materialId) {
    const uom = displayUom[materialId];
    if (!uom) return 1;
    return conversions[materialId]?.[uom] || 1;
  }

  function setPrice(siteId, materialId, enteredText) {
    const factor = factorFor(materialId);
    const cleaned = enteredText.replace(/,/g, "").trim();
    const stdPrice = cleaned === "" ? "" : Number(cleaned) / factor;
    setValues((prev) => ({ ...prev, [`${siteId}|${materialId}`]: stdPrice }));
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    try {
      const rows = [];
      for (const site of sites) {
        for (const material of materials) {
          if (isDerived(site, material)) continue; // nothing entered here - priced from elsewhere
          rows.push({ siteId: site.id, materialId: material.id, price: Number(values[`${site.id}|${material.id}`]) || 0 });
        }
      }
      await api.saveMaterialPrices(selectedMonthId, rows);
      setOriginal(values);
      setDirty(false);
      showToast("Material prices saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function resetDefaults() {
    const ok = await confirmAction({
      title: "Reset material prices?",
      message: "This resets all material prices for this month back to the mill defaults. This cannot be undone.",
      confirmLabel: "Reset prices",
    });
    if (!ok) return;
    try {
      await api.resetMaterialPrices(selectedMonthId);
      load();
      showToast("Reset to default prices");
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  return (
    <>
      <TopBar title="Material Prices" subtitle="Check for deviations from default unit prices before running costs"  showMonth />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Unit prices by location</div>
                <div className="card-desc">
                  Material consumption per pole is fixed by mix design. Prices vary by purchase location — amend only where needed. Switch the unit per row if it's easier to quote a price per bag/cube.
                </div>
              </div>
              <div className="toolbar">
                <button className="btn btn-sm" onClick={resetDefaults}>Reset to Defaults</button>
                <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
                  {saving ? "Saving…" : "Save Prices"}
                </button>
              </div>
            </div>
            <div className="card-body no-pad">
              {loading ? (
                <div className="loading-block">Loading…</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th>Price per</th>
                        {sites.map((s) => <th key={s.id}>{s.name}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map((m) => {
                        const altUnits = Object.keys(conversions[m.id] || {});
                        const currentUom = displayUom[m.id] || m.uom;
                        const factor = factorFor(m.id);
                        return (
                          <tr key={m.id}>
                            <td className="row-label">{m.name}</td>
                            <td>
                              {altUnits.length > 0 ? (
                                <select
                                  value={currentUom}
                                  onChange={(e) => setDisplayUom((prev) => ({ ...prev, [m.id]: e.target.value }))}
                                  style={{ height: 28, fontSize: 12, padding: "0 6px" }}
                                >
                                  <option value={m.uom}>{m.uom}</option>
                                  {altUnits.map((u) => <option key={u} value={u}>{u}</option>)}
                                </select>
                              ) : (
                                <span className="row-sub">{m.uom}</span>
                              )}
                            </td>
                            {sites.map((s) => {
                              if (isDerived(s, m)) {
                                // Priced from the supplying site's own row, live - so this
                                // reads correctly even before this site's own row exists.
                                const sourceKey = `${s.suppliedFrom}|${m.id}`;
                                const sourceVal = values[sourceKey];
                                const sourceName = sites.find((x) => x.id === s.suppliedFrom)?.name || s.suppliedFrom;
                                const displaySourceVal = sourceVal === undefined || sourceVal === "" ? "" : round4(Number(sourceVal) * factor);
                                return (
                                  <td key={s.id} style={{ color: "var(--ink-faint)", fontStyle: "italic" }} title={`Priced from ${sourceName} + transport — see Transport Cost below`}>
                                    {displaySourceVal === "" ? "—" : fmtPrice(displaySourceVal)}
                                  </td>
                                );
                              }
                              const key = `${s.id}|${m.id}`;
                              const stdVal = values[key] ?? "";
                              const orig = original[key];
                              const deviated = orig !== undefined && Number(stdVal) !== Number(orig) && stdVal !== "";
                              const displayVal = stdVal === "" ? "" : round4(Number(stdVal) * factor);
                              const isFocused = focusedKey === key;
                              const shown = displayVal === "" ? "" : isFocused ? String(displayVal) : fmtPrice(displayVal);
                              return (
                                <td key={s.id}>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className={"cell-input" + (deviated ? " dirty" : "")}
                                    value={shown}
                                    onFocus={() => setFocusedKey(key)}
                                    onBlur={() => setFocusedKey(null)}
                                    onChange={(e) => setPrice(s.id, m.id, e.target.value)}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {suppliedSites.length > 0 && (
                <div className="card-desc" style={{ padding: "10px 14px" }}>
                  Cells shown in <em>italics</em> for {suppliedSites.map((s) => s.name).join(", ")} are ready-mix concrete ingredients (Sand, Metal, Cement, Chemical, Water) — {suppliedSites.length === 1 ? "it has" : "they have"} no batching plant of its own, so these are automatically priced from the supplying site plus a transport charge (Transport Cost card below). Reinforcement (HTS, Tor Bar, MS Rods) and Mould Oil are still entered normally, same as any other site.
                </div>
              )}
            </div>
          </div>
        )}

        {selectedMonthId && suppliedSites.length > 0 && (
          <TransportSettingsCard selectedMonthId={selectedMonthId} suppliedSites={suppliedSites} sites={sites} showToast={showToast} />
        )}
      </div>
    </>
  );
}

// Transport cost for a site with no batching plant of its own (e.g. Embilipitiya,
// supplied from Kanabandi Ara) - the 4 inputs behind the per-M3 truck-transport
// surcharge costEngine.js folds straight into that site's Material Cost. Editable per
// month (like material prices) so a later fuel-price change never rewrites a past
// month's already-computed costs (2026-09-10).
function TransportSettingsCard({ selectedMonthId, suppliedSites, sites, showToast }) {
  const [rows, setRows] = useState({}); // siteId -> { distanceKm, fuelEfficiencyKmPerL, fuelPriceRsPerL, truckCapacityM3 }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null); // siteId currently saving
  const [dirty, setDirty] = useState({});

  useEffect(() => {
    setLoading(true);
    api.transportSettings(selectedMonthId)
      .then((data) => {
        const map = {};
        for (const r of data) map[r.siteId] = r;
        setRows(map);
        setDirty({});
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [selectedMonthId]);

  function update(siteId, field, value) {
    setRows((prev) => ({ ...prev, [siteId]: { ...prev[siteId], [field]: value } }));
    setDirty((prev) => ({ ...prev, [siteId]: true }));
  }

  async function save(siteId) {
    setSaving(siteId);
    try {
      const r = rows[siteId] || {};
      const payload = {
        siteId,
        distanceKm: Number(r.distanceKm) || 0,
        fuelEfficiencyKmPerL: Number(r.fuelEfficiencyKmPerL) || 0,
        fuelPriceRsPerL: Number(r.fuelPriceRsPerL) || 0,
        truckCapacityM3: Number(r.truckCapacityM3) || 0,
        labourPerM3: Number(r.labourPerM3) || 0,
      };
      await api.saveTransportSettings(selectedMonthId, [payload]);
      setRows((prev) => ({ ...prev, [siteId]: payload }));
      setDirty((prev) => ({ ...prev, [siteId]: false }));
      showToast("Transport cost settings saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-header">
        <div>
          <div className="card-title">Transport cost — sites without their own batching plant</div>
          <div className="card-desc">
            Rs./M³ = (Distance ÷ Fuel Efficiency) × Fuel Price ÷ Truck Capacity (a full round-trip's fuel cost spread over one truck-load of concrete) + the loading labour per M³. Folded straight into that site's Material Cost for this month, everywhere costs are shown.
          </div>
        </div>
      </div>
      <div className="card-body no-pad">
        {loading ? (
          <div className="loading-block">Loading…</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Supplied From</th>
                  <th>Distance (km, both ways)</th>
                  <th>Fuel Efficiency (km/l)</th>
                  <th>Fuel Price (Rs./l)</th>
                  <th>Truck Capacity (m³)</th>
                  <th>Loading Labour (Rs./m³)</th>
                  <th>= Transport + Labour / M³</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {suppliedSites.map((s) => {
                  const r = rows[s.id] || {};
                  const rate = ratePerM3(r);
                  const sourceName = sites.find((x) => x.id === s.suppliedFrom)?.name || s.suppliedFrom;
                  return (
                    <tr key={s.id}>
                      <td className="row-label">{s.name}</td>
                      <td>{sourceName}</td>
                      <td>
                        <input type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                          value={r.distanceKm ?? ""} onChange={(e) => update(s.id, "distanceKm", e.target.value)} />
                      </td>
                      <td>
                        <input type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                          value={r.fuelEfficiencyKmPerL ?? ""} onChange={(e) => update(s.id, "fuelEfficiencyKmPerL", e.target.value)} />
                      </td>
                      <td>
                        <input type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                          value={r.fuelPriceRsPerL ?? ""} onChange={(e) => update(s.id, "fuelPriceRsPerL", e.target.value)} />
                      </td>
                      <td>
                        <input type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                          value={r.truckCapacityM3 ?? ""} onChange={(e) => update(s.id, "truckCapacityM3", e.target.value)} />
                      </td>
                      <td>
                        <input type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                          value={r.labourPerM3 === undefined || r.labourPerM3 === "" ? "" : Math.round(Number(r.labourPerM3) * 100) / 100} onChange={(e) => update(s.id, "labourPerM3", e.target.value)} />
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(rate)}</td>
                      <td>
                        <button className="btn btn-sm" disabled={!dirty[s.id] || saving === s.id} onClick={() => save(s.id)}>
                          {saving === s.id ? "Saving…" : "Save"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ratePerM3(r) {
  const eff = Number(r.fuelEfficiencyKmPerL) || 0;
  const cap = Number(r.truckCapacityM3) || 0;
  const labour = Number(r.labourPerM3) || 0;
  if (!eff || !cap) return labour;
  return ((Number(r.distanceKm) || 0) / eff) * (Number(r.fuelPriceRsPerL) || 0) / cap + labour;
}

function round4(n) {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function fmtPrice(n) {
  return Number(n).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
