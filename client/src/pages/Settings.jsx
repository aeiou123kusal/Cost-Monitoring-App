import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";

export default function Settings() {
  const { reference, showToast } = useApp();
  const [conversions, setConversions] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.settings()
      .then((data) => {
        setConversions(data.materialUomConversions);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, []);

  const materials = reference?.materials || [];

  return (
    <>
      <TopBar title="Conversions" subtitle="Unit conversions used across the app" />
      <div className="content">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Material unit-of-measure conversions</div>
              <div className="card-desc">Alternate purchasing units for each material, used on the Material Prices page to view/enter a price in a different unit. Value = how many of the material's standard unit equal 1 of that alternate unit.</div>
            </div>
          </div>
          <div className="card-body no-pad">
            {loading ? (
              <div className="loading-block">Loading…</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Material</th><th>Standard Unit</th><th>Alternate Units (1 unit = this many standard units)</th></tr></thead>
                  <tbody>
                    {materials.map((m) => (
                      <ConversionRow key={m.id} material={m} conversions={conversions?.[m.id] || {}} onSaved={(c) => setConversions((prev) => ({ ...prev, [m.id]: c }))} showToast={showToast} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function ConversionRow({ material, conversions, onSaved, showToast }) {
  const [values, setValues] = useState(conversions);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const entries = Object.keys(conversions);

  async function save() {
    setSaving(true);
    try {
      const cleaned = {};
      for (const uom of entries) {
        const n = Number(values[uom]);
        if (n > 0) cleaned[uom] = n;
      }
      await api.saveUomConversions(material.id, cleaned);
      onSaved(cleaned);
      setDirty(false);
      showToast(`${material.name} conversions saved`);
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (entries.length === 0) {
    return (
      <tr>
        <td className="row-label">{material.name}</td>
        <td>{material.uom}</td>
        <td style={{ color: "var(--ink-faint)" }}>No alternate units</td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="row-label">{material.name}</td>
      <td>{material.uom}</td>
      <td>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {entries.map((uom) => (
            <label key={uom} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
              {uom} =
              <input
                type="number" min="0" step="any" className="cell-input" style={{ width: 90 }}
                value={values[uom] ?? ""}
                onChange={(e) => { setValues((v) => ({ ...v, [uom]: e.target.value })); setDirty(true); }}
              />
              {material.uom}
            </label>
          ))}
          <button className="btn btn-sm" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </td>
    </tr>
  );
}
