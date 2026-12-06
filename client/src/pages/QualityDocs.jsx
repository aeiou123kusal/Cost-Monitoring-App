import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context/AppContext";

export default function QualityDocs() {
  const { showToast, confirmAction } = useApp();
  const [data, setData] = useState({ categories: [], docs: [] });
  const [f, setF] = useState({ category: "Material test reports", custom: "", title: "", validTo: "", note: "" });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.qualityDocs().then(setData).catch((e) => showToast(e.message, "error"));
  useEffect(() => { load(); }, []);
  const cat = f.category === "__new" ? f.custom.trim() : f.category;

  const upload = async () => {
    if (!file) return showToast("Choose a file first", "error");
    setBusy(true);
    try {
      const q = new URLSearchParams({ category: cat, title: f.title, validTo: f.validTo, note: f.note, name: file.name });
      const res = await fetch(`/api/quality-docs?${q}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error || "Upload failed");
      showToast("Document saved"); setFile(null); setF({ ...f, title: "", validTo: "", note: "" }); load();
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  };
  const act = async (p, ok) => { try { await p; if (ok) showToast(ok); load(); } catch (e) { showToast(e.message, "error"); } };
  const today = new Date().toISOString().slice(0, 10);
  const current = data.docs.filter((d) => d.current);
  const old = data.docs.filter((d) => !d.current);

  return (
    <div>
      <div className="card">
        <div className="card-header"><div><div className="card-title">Quality documents</div>
          <div className="card-desc">Keep these once. They are used only when a tender backup is taken, and every current document marked "In backup" is added to that backup automatically. To update a document, upload a new file with the same name - the old one is kept as history.</div></div></div>
        <div className="card-body" style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", alignItems: "end" }}>
          <label>Category
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} style={{ width: "100%" }}>
              {data.categories.map((c) => <option key={c}>{c}</option>)}
              <option value="__new">+ New category...</option>
            </select>
          </label>
          {f.category === "__new" && <label>New category name<input value={f.custom} onChange={(e) => setF({ ...f, custom: e.target.value })} style={{ width: "100%" }} /></label>}
          <label>Document name<input value={f.title} placeholder="e.g. Cement test report - Q4" onChange={(e) => setF({ ...f, title: e.target.value })} style={{ width: "100%" }} /></label>
          <label>Valid until (optional)<input type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} style={{ width: "100%" }} /></label>
          <label>Note (optional)<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} style={{ width: "100%" }} /></label>
          <label>File (PDF, PNG or JPG)<input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files[0] || null)} /></label>
          <button className="btn btn-primary" disabled={busy} onClick={upload}>{busy ? "Saving..." : "Save document"}</button>
        </div>
      </div>

      {data.categories.map((c) => {
        const rows = current.filter((d) => d.category === c);
        if (!rows.length) return null;
        return (
          <div className="card" key={c}>
            <div className="card-header"><div className="card-title">{c}</div></div>
            <div className="card-body no-pad table-wrap">
              <table className="data-table">
                <thead><tr><th>Document</th><th>Version</th><th>Valid until</th><th>Uploaded</th><th>In backup</th><th></th></tr></thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id}>
                      <td><a href={`/api/quality-docs/${d.id}/file`} target="_blank" rel="noreferrer">{d.title}</a>{d.note ? <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{d.note}</div> : null}</td>
                      <td>v{d.version}</td>
                      <td style={{ color: d.validTo && d.validTo < today ? "var(--red)" : undefined, fontWeight: d.validTo && d.validTo < today ? 700 : 400 }}>{d.validTo ? d.validTo + (d.validTo < today ? " (expired)" : "") : "-"}</td>
                      <td>{d.uploadedOn}</td>
                      <td><input type="checkbox" checked={d.includeInBackup} onChange={(e) => act(api.setQualityDoc(d.id, { includeInBackup: e.target.checked }))} /></td>
                      <td><button className="btn btn-sm btn-danger" onClick={async () => { if (await confirmAction({ title: "Remove document", message: `Remove "${d.title}" from the list?`, confirmLabel: "Remove", danger: true })) act(api.removeQualityDoc(d.id), "Removed"); }}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {!current.length && <div className="card"><div className="card-body" style={{ color: "var(--ink-muted)" }}>No documents saved yet.</div></div>}
      {old.length > 0 && <div className="card"><div className="card-header"><div className="card-title">Earlier versions ({old.length})</div></div><div className="card-body" style={{ fontSize: 12 }}>
        {old.map((d) => <div key={d.id}><a href={`/api/quality-docs/${d.id}/file`} target="_blank" rel="noreferrer">{d.category} - {d.title} v{d.version}</a> (uploaded {d.uploadedOn})</div>)}</div></div>}
    </div>
  );
}
