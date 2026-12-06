import { api } from "../api";

// Uploaded PDF test reports of one tender and type. One report can cover several poles.
export function FileList({ data, setData, showToast, confirmAction, user, tender, kind, serial }) {
  const list = data.files.filter((f) => f.tenderId === tender.id && f.tenderNumber === tender.tenderNumber && f.kind === kind && (serial == null || f.serials.includes(serial)));
  if (!list.length) return <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>No PDF uploaded.</span>;
  const mayDelete = user.role === "admin" || (user.role === "level2" && kind !== "cube");
  async function remove(f) {
    if (!(await confirmAction({ title: "Remove this report?", message: f.name, confirmLabel: "Remove" }))) return;
    try { setData(await api.deleteTestFile(f.id)); showToast("Removed"); } catch (e) { showToast(e.message, "error"); }
  }
  return <div style={{ fontSize: 12 }}>{list.map((f) => <div key={f.id}><a href={`/api/progress/files/${f.id}`} target="_blank" rel="noreferrer">📄 {f.name}</a> · poles {f.serials.join(", ")} · {f.date} by {f.uploadedBy} {mayDelete && <button className="btn btn-sm" onClick={() => remove(f)}>✕</button>}</div>)}</div>;
}

export async function uploadPdf(tender, kind, serials, file) {
  if (file.size > 15 * 1024 * 1024) throw new Error("The PDF is larger than 15 MB");
  return api.uploadTestFile({ tenderId: tender.id, kind, serials: serials.join(","), name: file.name }, new Blob([file], { type: "application/pdf" }));
}
