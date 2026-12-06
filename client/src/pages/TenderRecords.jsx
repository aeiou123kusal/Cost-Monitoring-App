import { useCallback, useEffect, useMemo, useState } from "react";
import MaterialVarianceTable from "../components/MaterialVarianceTable";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtNumber } from "../utils/format";
import {
  laborFieldsFor,
  actualQtyUnit, commonUnitQty, tenderMaterialRows, concreteVolPerPole, fmtDate,
} from "../utils/tenderUnits";

// Sand and Metal may be recorded in Cubes or Kg; they are always stored as Cubes.
const EITHER_UNIT = ["sand", "metal"];
const DEFAULT_KG_PER_CUBE = { sand: 4000, metal: 4200 };
const emptyForm = { castStart: "", castEnd: "", polesProduced: "", material: {}, labor: {}, pettyCash: {} };

function daysBetween(a, b) {
  if (!a || !b) return 0;
  const d = (new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000;
  return d >= 0 ? Math.round(d) + 1 : 0;
}

// Actual results entry for ONE tender - shown on the Tenders page under the tender list.
export default function RecordsPanel({ tenderId, onSaved }) {
  const { reference, showToast, refreshReference } = useApp();

  const [tenders, setTenders] = useState([]);
  const [entries, setEntries] = useState([]);
  const [conversions, setConversions] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);


  const load = useCallback(async (id) => {
    const list = await api.tenders();
    setTenders(list.slice().reverse());
    const rows = id ? await api.tenderEntries(id) : [];
    setEntries(rows);
    const t = list.find((x) => String(x.id) === String(id));
    const pick = (type) => Object.fromEntries(rows.filter((e) => e.type === type).map((e) => [e.key, String(e.amount)]));
    setForm(t ? {
      castStart: t.castStart || "", castEnd: t.castEnd || "",
      polesProduced: t.polesProduced ? String(t.polesProduced) : "",
      material: pick("material"), labor: pick("labor"), pettyCash: pick("pettyCash"),
    } : emptyForm);
  }, []);

  useEffect(() => { api.settings().then((d) => setConversions(d.materialUomConversions || {})).catch(() => {}); }, []);
  useEffect(() => {
    setUnitPick({});
    setLoading(true);
    load(tenderId).catch((e) => showToast(e.message, "error")).finally(() => setLoading(false));
  }, [tenderId, load]);

  const tender = tenders.find((t) => String(t.id) === tenderId) || null;
  const materials = tender ? tenderMaterialRows(tender, reference) : [];
  const concreteVol = tender ? concreteVolPerPole(tender, reference) : null;
  const s = tender?.summary;
  const days = useMemo(() => daysBetween(form.castStart, form.castEnd), [form.castStart, form.castEnd]);

  const [unitPick, setUnitPick] = useState({}); // { sand: "Kg" }
  const kgPerCube = (id) => conversions?.[id]?.Cube || DEFAULT_KG_PER_CUBE[id];
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  // Changing the unit converts what is already typed, so the quantity stays the same.
  function switchUnit(id, unit) {
    const from = unitPick[id] || "Cube";
    if (from === unit) return;
    const cur = form.material[id];
    if (cur !== undefined && cur !== "" && !isNaN(Number(cur))) {
      const f = kgPerCube(id);
      const next = unit === "Kg" ? Number(cur) * f : Number(cur) / f;
      setItem("material", id, String(Math.round(next * 1000) / 1000));
    }
    setUnitPick((u) => ({ ...u, [id]: unit }));
  }
  const setItem = (group, key, v) => setForm((f) => ({ ...f, [group]: { ...f[group], [key]: v } }));

  async function save(ev) {
    ev.preventDefault();
    if (!tender) return;
    if (!!form.castStart !== !!form.castEnd) { showToast("Enter both the casting start and end date", "error"); return; }
    if (form.castStart && form.castEnd < form.castStart) { showToast("End date cannot be before the start date", "error"); return; }
    setSaving(true);
    try {
      const material = { ...form.material };
      for (const id of EITHER_UNIT) {
        if (unitPick[id] === "Kg" && material[id] !== undefined && material[id] !== "") {
          material[id] = String(Number(material[id]) / kgPerCube(id));
        }
      }
      await api.saveTenderRecords(tender.id, { ...form, material });
      setUnitPick({});
      showToast("Actual results saved");
      await load(tenderId);
      if (onSaved) onSaved();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div>
        {tender && s && !loading && (
          <>
            <form onSubmit={save}>
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">1. Casting period &amp; poles produced</div>
                    <div className="card-desc">These dates decide the indirect costs (salaries, utilities, etc.) charged when the tender is marked completed.</div>
                  </div>
                </div>
                <div className="card-body">
                  <div className="entry-bar">
                    <div className="entry-field">
                      <span className="entry-step">Casting Start Date</span>
                      <input type="date" value={form.castStart} onChange={(e) => setField("castStart", e.target.value)} />
                    </div>
                    <div className="entry-field">
                      <span className="entry-step">Casting End Date</span>
                      <input type="date" value={form.castEnd} onChange={(e) => setField("castEnd", e.target.value)} />
                    </div>
                    <div className="entry-field">
                      <span className="entry-step">Casting Days</span>
                      <input type="text" readOnly value={days ? `${days}${s.daysAllowed ? " (allowed " + s.daysAllowed + ")" : ""}` : "—"} style={{ width: 150 }} />
                    </div>
                    <div className="entry-field">
                      <span className="entry-step">Poles Produced</span>
                      <input type="number" min="0" step="1" placeholder="0" value={form.polesProduced} onChange={(e) => setField("polesProduced", e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">2. Material consumption (actual)</div>
                    <div className="card-desc">Total quantity actually used for the whole tender, in the unit shown. Priced at the tender's own month prices.</div>
                  </div>
                </div>
                <div className="card-body no-pad">
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr><th style={{ textAlign: "left" }}>Material</th><th>Budgeted (full tender)</th><th>Actual Consumed</th><th style={{ textAlign: "left" }}>Unit</th></tr>
                      </thead>
                      <tbody>
                        {concreteVol && (
                          <tr>
                            <td className="row-label" style={{ textAlign: "left" }}>Concrete (supplied ready-mixed)</td>
                            <td className="mono">{fmtNumber(concreteVol * tender.qty, 1)}</td>
                            <td><input type="number" min="0" step="any" placeholder="0" value={form.material.concrete_m3 ?? ""} onChange={(e) => setItem("material", "concrete_m3", e.target.value)} style={{ width: 130, textAlign: "right" }} /></td>
                            <td style={{ textAlign: "left", color: "var(--ink-muted)" }}>M³</td>
                          </tr>
                        )}
                        {materials.map((m) => {
                          const std = (tender.perPole?.materialQty?.[m.id] || 0) * tender.qty;
                          const b = commonUnitQty(m.id, std, conversions, m.uom);
                          const unit = actualQtyUnit(m.id, m.uom);
                          const either = EITHER_UNIT.includes(m.id);
                          const inKg = either && unitPick[m.id] === "Kg";
                          return (
                            <tr key={m.id}>
                              <td className="row-label" style={{ textAlign: "left" }}>{m.name}</td>
                              <td className="mono">{inKg ? fmtNumber(std, 0) : fmtNumber(b.qty, 2)}</td>
                              <td><input type="number" min="0" step="any" placeholder="0" value={inKg ? (form.material[m.id] === undefined || form.material[m.id] === "" ? "" : form.material[m.id]) : (form.material[m.id] ?? "")} onChange={(e) => setItem("material", m.id, e.target.value)} style={{ width: 130, textAlign: "right" }} /></td>
                              <td style={{ textAlign: "left", color: "var(--ink-muted)" }}>
                                {either ? (
                                  <select value={unitPick[m.id] || "Cube"} onChange={(e) => switchUnit(m.id, e.target.value)}>
                                    <option value="Cube">Cube</option>
                                    <option value="Kg">Kg</option>
                                  </select>
                                ) : unit}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">3. Labour cost incurred (Rs.)</div>
                  </div>
                </div>
                <div className="card-body">
                  <div className="entry-bar" style={{ flexWrap: "wrap" }}>
                    {laborFieldsFor(tender.siteId, reference?.sites, form.labor).map((f) => (
                      <div className="entry-field" key={f.key}>
                        <span className="entry-step">{f.label}</span>
                        <input type="number" min="0" step="any" placeholder="0" value={form.labor[f.key] ?? ""} onChange={(e) => setItem("labor", f.key, e.target.value)} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">4. Petty cash expenses incurred (Rs.)</div>
                    <div className="card-desc">One total for all petty cash spent at site during this tender. Budget: Rs. 200,000 per tender.</div>
                  </div>
                </div>
                <div className="card-body">
                  <div className="entry-bar">
                    <div className="entry-field">
                      <span className="entry-step">Total petty cash</span>
                      <input type="number" min="0" step="any" placeholder="0" value={form.pettyCash.total ?? ""} onChange={(e) => setItem("pettyCash", "total", e.target.value)} />
                    </div>
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save actual results"}</button>
                    <span className="entry-hint" style={{ marginLeft: 10 }}>Saving replaces what was entered before for this tender, so you can come back and correct any figure.</span>
                  </div>
                </div>
              </div>
            </form>

            {s.status !== "Awaiting actuals" && (
              <div className="card">
                <div className="card-header"><div><div className="card-title">Material — budget vs actual consumption</div></div></div>
                <div className="card-body no-pad">
                  <MaterialVarianceTable tender={tender} materials={reference?.materials} conversions={conversions} concreteVol={concreteVol} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Kpi({ label, value, note, tone }) {
  return (
    <div className="kpi-tile">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={tone ? { color: `var(--${tone})` } : undefined}>{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
