import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";

const TABS = [
  { key: "labor", label: "Std Labor Rates", desc: "Fixed standard direct-labor cost per pole (Rs.) — same at every site." },
  { key: "machine", label: "Std Machine Rates", desc: "Fixed standard machine cost per pole (Rs.) — same at every site." },
  { key: "incentive", label: "Incentive Rates", desc: "Quality-based incentive paid per pole produced, by pole type — one standing rate for every site. Tenders already budgeted keep their own figures." },
];

export default function StdCostSettings() {
  const { reference: rawReference, showToast } = useApp();
  const [tab, setTab] = useState("labor");
  // Discontinued products aren't rated going forward.
  const reference = rawReference ? { ...rawReference, products: rawReference.products.filter((p) => !p.discontinued) } : rawReference;

  return (
    <>
      <TopBar title="Standard Cost Rates" subtitle="Catalog rates used by Std Cost Computation — not tied to a specific month" />
      <div className="content">
        <div className="card">
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t.key} className={"tab-btn" + (tab === t.key ? " active" : "")} onClick={() => setTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="card-body">
            <div className="card-desc" style={{ marginBottom: 14 }}>{TABS.find((t) => t.key === tab).desc}</div>
            {tab === "labor" && <LaborRates reference={reference} showToast={showToast} />}
            {tab === "machine" && <MachineRates reference={reference} showToast={showToast} />}
            {tab === "incentive" && <IncentiveRates reference={reference} showToast={showToast} />}
          </div>
        </div>
      </div>
    </>
  );
}

function LaborRates({ reference, showToast }) {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const products = reference?.products || [];

  useEffect(() => {
    api.stdCostReference()
      .then((ref) => {
        const map = {};
        for (const r of ref.laborRates) map[r.productId] = r;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, []);

  function set(productId, field, val) {
    setValues((prev) => ({ ...prev, [productId]: { ...prev[productId], [field]: val } }));
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    try {
      const rows = products.map((p) => ({
        productId: p.id,
        bending: Number(values[p.id]?.bending) || 0,
        binding: Number(values[p.id]?.binding) || 0,
        concreting: Number(values[p.id]?.concreting) || 0,
        mixing: Number(values[p.id]?.mixing) || 0,
      }));
      await api.saveStdLaborRates(rows);
      setDirty(false);
      showToast("Std labor rates saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading-block">Loading…</div>;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Product</th><th>Bending</th><th>Binding</th><th>Concreting</th><th>Mixing</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td className="row-label">{p.name}</td>
                {["bending", "binding", "concreting", "mixing"].map((f) => (
                  <td key={f}>
                    <input type="number" min="0" className="cell-input" value={values[p.id]?.[f] ?? ""} onChange={(e) => set(p.id, f, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 14 }}>
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save Labor Rates"}</button>
      </div>
    </>
  );
}

function MachineRates({ reference, showToast }) {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const products = reference?.products || [];

  useEffect(() => {
    api.stdCostReference()
      .then((ref) => {
        const map = {};
        for (const r of ref.machineRates) map[r.productId] = r;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, []);

  function set(productId, field, val) {
    setValues((prev) => ({ ...prev, [productId]: { ...prev[productId], [field]: val } }));
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    try {
      const rows = products.map((p) => ({
        productId: p.id,
        lineReleasing: Number(values[p.id]?.lineReleasing) || 0,
        loading: Number(values[p.id]?.loading) || 0,
        unloading: Number(values[p.id]?.unloading) || 0,
      }));
      await api.saveStdMachineRates(rows);
      setDirty(false);
      showToast("Std machine rates saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading-block">Loading…</div>;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Product</th><th>Line Releasing</th><th>Loading</th><th>Unloading</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td className="row-label">{p.name}</td>
                {["lineReleasing", "loading", "unloading"].map((f) => (
                  <td key={f}>
                    <input type="number" min="0" className="cell-input" value={values[p.id]?.[f] ?? ""} onChange={(e) => set(p.id, f, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 14 }}>
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save Machine Rates"}</button>
      </div>
    </>
  );
}

function IncentiveRates({ reference, showToast }) {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const products = reference?.products || [];

  useEffect(() => {
    api.incentives(-1)
      .then((rows) => {
        const map = {};
        for (const r of rows) map[r.productId] = r.rate;
        setValues(map);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    try {
      await api.saveIncentives(-1, products.map((p) => ({ productId: p.id, rate: Number(values[p.id]) || 0 })));
      setDirty(false);
      showToast("Incentive rates saved");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading-block">Loading…</div>;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Product</th><th>Incentive per Pole (Rs.)</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td className="row-label">{p.name}</td>
                <td><input type="number" min="0" step="any" className="cell-input" value={values[p.id] ?? ""} onChange={(e) => { setValues((v) => ({ ...v, [p.id]: e.target.value })); setDirty(true); }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 14 }}>
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save Incentive Rates"}</button>
      </div>
    </>
  );
}
