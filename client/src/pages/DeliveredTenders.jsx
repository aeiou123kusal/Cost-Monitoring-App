import { useState } from "react";
import { api } from "../api";
import { saveBackup } from "../utils/saveBackup";
import { LoadList } from "../components/Dispatch";

export default function DeliveredTenders(props) {
  const { data, setData, showToast, confirmAction, user } = props;
  const isAdmin = user.role === "admin";
  const [showArchived, setShowArchived] = useState(false);
  const [open, setOpen] = useState(null);
  const [shown, setShown] = useState(null);
  const [rej, setRej] = useState({ serial: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const done = data.tenders.filter((t) => t.progress.delivery).sort((a, b) => b.progress.delivery.date.localeCompare(a.progress.delivery.date));
  const list = done.filter((t) => !!t.progress.archivedAt === showArchived);
  const archivedCount = done.filter((t) => t.progress.archivedAt).length;
  const run = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) showToast(msg); return true; } catch (e) { showToast(e.message, "error"); return false; } finally { setBusy(false); } };
  const backup = (t) => run(async () => { if (await saveBackup(t, data.today)) showToast("Backup saved"); });
  async function archive(t) {
    if (!(await confirmAction({ title: "Back up and archive?", message: `First you save the backup of ${t.tenderNumber}. Then it is hidden from the daily screens. Nothing is deleted.`, confirmLabel: "Back up & archive", danger: false }))) return;
    await run(async () => { if (!(await saveBackup(t, data.today))) return; setData(await api.archiveTender(t.id, true)); showToast("Backed up and archived"); });
  }
  const save = (t, body) => run(async () => setData(await api.saveTenderProgress(t.id, body)), "Saved");
  return (
    <>
      {(archivedCount > 0 || showArchived) && <button className="btn" style={{ marginBottom: 8 }} onClick={() => setShowArchived(!showArchived)}>{showArchived ? "← Back to completed" : `Show archived (${archivedCount})`}</button>}
      <div className="table-wrap"><table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Tender</th><th>Site</th><th>Pole</th><th>Delivered on</th><th>Poles delivered</th><th>External test</th><th>Dispatch note(s)</th><th>Vehicle loads</th><th></th></tr></thead>
        <tbody>
          {list.map((t) => { const pr = t.progress; return [
            <tr key={t.id}><td style={{ textAlign: "left", fontWeight: 700 }}>{t.tenderNumber}</td><td>{t.siteName}</td><td>{t.productName}</td><td>{pr.delivery.date}</td><td>{t.deliverable}</td><td>pole {pr.externalTest?.serial} · {pr.externalTest?.date}</td><td>{pr.delivery.note || "-"}</td><td>{(pr.loads || []).length ? <button className="btn btn-sm" onClick={() => setShown(shown === t.id ? null : t.id)}>{pr.loads.length} load(s) {shown === t.id ? "▲" : "▼"}</button> : "not recorded"}</td>
              <td style={{ whiteSpace: "nowrap" }}><button className="btn btn-primary" disabled={busy} onClick={() => backup(t)}>Save backup</button>{" "}
                {isAdmin && (showArchived ? <button className="btn" disabled={busy} onClick={() => run(async () => setData(await api.archiveTender(t.id, false)), "Restored")}>Restore</button> : <button className="btn" disabled={busy} onClick={() => archive(t)}>Archive</button>)}{" "}
                {isAdmin && <button className="btn" onClick={() => setOpen(open === t.id ? null : t.id)}>More</button>}</td></tr>,
            shown === t.id && <tr key={t.id + "l"}><td colSpan={9} style={{ textAlign: "left" }}><LoadList {...props} t={t} /></td></tr>,
            open === t.id && isAdmin && <tr key={t.id + "m"}><td colSpan={9} style={{ textAlign: "left", fontSize: 12 }}>
              <strong>Rejected after delivery:</strong> {pr.rejected.length ? pr.rejected.map((r) => <span key={r.serial} style={{ marginRight: 8 }}>{r.serial} ({r.reason || "-"}) <button className="btn btn-sm" onClick={() => save(t, { rejected: pr.rejected.filter((x) => x.serial !== r.serial) })}>✕</button></span>) : "none"} · accepted for invoice: <strong>{t.accepted}</strong>
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <select className="cell-input" value={rej.serial} onChange={(e) => setRej({ ...rej, serial: e.target.value })}><option value="">Serial…</option>{t.castSerials.filter((s) => s !== pr.testPoleSerial && !pr.rejected.some((r) => r.serial === s)).map((s) => <option key={s} value={s}>{s}</option>)}</select>
                <input className="cell-input" placeholder="Reason" value={rej.reason} onChange={(e) => setRej({ ...rej, reason: e.target.value })} />
                <button className="btn" disabled={!rej.serial || busy} onClick={async () => { if (await save(t, { rejected: [...pr.rejected, { ...rej, date: data.today }] })) setRej({ serial: "", reason: "" }); }}>Add</button>
                <button className="btn" style={{ marginLeft: "auto" }} disabled={busy} onClick={async () => { if (await confirmAction({ title: "Undo delivery?", message: "All vehicle loads of this tender are removed and the poles go back to the Pole Stack.", confirmLabel: "Undo" })) save(t, { delivery: null }); }}>Undo delivery</button>
              </div>
            </td></tr>,
          ]; })}
          {!list.length && <tr><td colSpan={9} style={{ textAlign: "left" }}>{showArchived ? "Nothing archived." : "No delivered tender yet."}</td></tr>}
        </tbody>
      </table></div>
      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 6 }}>A backup is a ZIP file: casting logs, poles, all test results and releases (open in Excel), plus the uploaded PDF reports.</div>
    </>
  );
}
