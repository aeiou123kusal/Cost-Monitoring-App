import { useState } from "react";
import { api } from "../api";
import { AGE_BANDS, BedFrame, BedLine, Legend, Modal, PoleDetails, prodLabel } from "../components/BedDrawing";

// Bed Yard: stressing beds drawn from above, release guideline for approvers, and (Admin) setting the actual position.

// Release status of a filled line.
function guide(l, today, approver, target) {
  const list = (f) => l.poles.filter(f).map((p) => (p.serial < 0 ? `slot ${p.slot}` : p.serial)).join(", ");
  const failed = list((p) => p.strength === "failed"), pending = list((p) => p.strength === "pending");
  const a = l.approval;
  if (a) return { rank: 0, code: "approved", color: "#4F6B7A", bg: "#E3ECF1", title: "➜ APPROVED - RELEASE NOW", text: `Approved by ${a.approvedBy} on ${a.date}${a.override ? ` on judgement (${a.missing})` : ""}${a.comment ? `: ${a.comment}` : ""}. Mark released after the poles are physically moved.` };
  const low = list((p) => !p.matured && p.strength !== "achieved");
  if (l.status === "ready" && failed) return { rank: 2, code: "stop", color: "#d32f2f", bg: "#fdecea", title: "✕ CAN RELEASE - HAS FAILED POLES", text: `28 days completed. FAILED 28-day strength: ${failed}.${pending ? ` Result pending: ${pending}.` : ""}` };
  if (l.status === "ready") return { rank: 1, code: "go", color: "#0f7a3d", bg: "#e3f7ea", title: approver ? "✓ OK TO APPROVE" : "✓ READY - AWAITING APPROVAL", text: pending ? `Every pole is 28 days old or has ${target} N/mm2. Result pending: ${pending}.` : `All ${l.poles.length} poles have achieved ${target} N/mm2.` };
  return { rank: 4, code: "wait", color: "#5b6472", bg: "#f1f3f6", title: "WAIT - CURING", text: `Under 28 days and ${target} N/mm2 not yet reached: ${low} (28 days complete on ${l.readyOn}).` };
}

export default function BedYard({ data, setData, showToast, confirmAction, user, onTest }) {
  const y = data.yard;
  const isAdmin = user.role === "admin", approver = user.role !== "level1", canUndo = isAdmin, canRelease = user.role !== "level2";
  const [siteId, setSiteId] = useState(data.sites[0].id);
  const [prod, setProd] = useState("");
  const [open, setOpen] = useState(null); // { bedId, line, logId, serial }
  const [rel, setRel] = useState(null); // { bedId, line }
  const [relF, setRelF] = useState({ date: data.today, note: "" });
  const [appr, setAppr] = useState(null); // { bedId, line }
  const [comment, setComment] = useState("");
  const [setMode, setSetMode] = useState(false);
  const [mark, setMark] = useState(null); // { bedId, line, slot }
  const [clearLogs, setClearLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const beds = y.beds.filter((b) => b.siteId === siteId);
  const siteTenders = data.tenders.filter((t) => t.siteId === siteId);
  const shownProd = prod || siteTenders.find((t) => t.ongoing)?.productId || siteTenders[0]?.productId || "9m_500kg";
  const maxLen = Math.max(1, ...beds.map((b) => b.length));
  const filled = beds.flatMap((b) => b.lines.filter((l) => l.poles.length).map((l) => ({ b, l, g: guide(l, data.today, approver, data.cube.target) }))).sort((a, c) => a.g.rank - c.g.rank);
  const count = (c) => filled.filter((f) => f.g.code === c).length;
  const vacant = beds.reduce((a, b) => a + b.lines.filter((l) => !l.poles.length).length, 0);

  const run = async (fn, msg) => { setBusy(true); try { const d = await fn(); setData(d); if (msg) showToast(msg); return d; } catch (e) { showToast(e.message, "error"); return null; } finally { setBusy(false); } };
  const startRelease = (b, l) => { setRel({ bedId: b.id, line: l.ref }); setRelF({ date: data.today, note: "" }); };
  const startApprove = (b, l) => { setAppr({ bedId: b.id, line: l.ref }); setComment(""); };
  const apBed = appr && beds.find((b) => b.id === appr.bedId), apLine = apBed?.lines.find((l) => l.ref === appr.line);
  const relBed = rel && beds.find((b) => b.id === rel.bedId), relLine = relBed?.lines.find((l) => l.ref === rel.line);
  const openBed = open && beds.find((b) => b.id === open.bedId), openLine = openBed?.lines.find((l) => l.ref === open.line);
  const openPole = openLine?.poles.find((p) => p.logId === open.logId && p.serial === open.serial);
  async function reset(body, what) {
    const wipe = body.clearLogs;
    const hit = beds.filter((b) => !body.bedId || b.id === body.bedId).flatMap((b) => b.lines.filter((l) => !body.line || l.ref === body.line).flatMap((l) => l.poles));
    const logs = data.logs.filter((l) => !l.opening && hit.some((p) => p.logId === l.id)).sort((a, c) => a.date.localeCompare(c.date));
    const list = logs.map((l) => `${l.date} (${l.serials.length} poles)`).join(", ");
    const message = wipe ? "All poles leave the beds AND this site's daily logs, release history and cube results are deleted. A backup file is saved first."
      : logs.length ? `These daily logs are REMOVED so the site can enter them again: ${list}. All poles of those days are cleared, even any in other lines. A backup file is saved first.` : "The blocked poles are removed.";
    if (!(await confirmAction({ title: `Reset ${what}?`, message, confirmLabel: "Reset", danger: true }))) return;
    const d = await run(() => api.resetBeds({ siteId, ...body }), `${what} reset`);
    if (d?.backupFile) showToast(`Reset done. Backup: ${d.backupFile}`);
  }
  async function removeLog(p) {
    const l = data.logs.find((x) => x.id === p.logId);
    if (!l) return;
    if (!(await confirmAction({ title: `Remove the log of ${l.date}?`, message: `All ${l.serials.length} pole(s) of that log are cleared (serials ${l.serials.join(", ")})${l.releasedSerials?.length ? `, including ${l.releasedSerials.length} already in the Pole Stack` : ""}. The site user can then enter the day again.`, confirmLabel: "Remove log", danger: true }))) return;
    if (await run(() => api.deleteProgressLog(l.id), "Log removed")) setOpen(null);
  }
  async function undo(r) {
    if (await confirmAction({ title: r.reset ? "Undo this reset?" : "Undo this release?", message: `${r.bedRef} Line ${r.line} will show as filled again.`, confirmLabel: "Undo" })) run(() => api.undoRelease(r.id), "Undone");
  }

  return (
    <>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
        <label style={{ fontSize: 12 }}>Site<br /><select className="cell-input" value={siteId} disabled={data.sites.length < 2} onChange={(e) => { setSiteId(e.target.value); setProd(""); setRel(null); }}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label style={{ fontSize: 12 }}>Draw empty lines for<br /><select className="cell-input" value={shownProd} onChange={(e) => setProd(e.target.value)}>{Object.keys(y.poleLengths).map((p) => <option key={p} value={p}>{prodLabel(y, p)}</option>)}</select></label>
        <div style={{ fontSize: 13 }}><strong style={{ color: "#4F6B7A" }}>{count("approved")} approved to release</strong> · <strong style={{ color: "#0f7a3d" }}>{count("go")} ready for approval</strong> · <strong style={{ color: "#d32f2f" }}>{count("stop")} releasable with failed poles</strong> · {count("wait")} curing · {vacant} vacant line(s)</div>
        {isAdmin && <button className={"btn" + (setMode ? " btn-primary" : "")} style={{ marginLeft: "auto" }} onClick={() => setSetMode(!setMode)}>{setMode ? "Finish editing slots" : "Edit slots (block / remove / reset)"}</button>}
      </div>

      {setMode && (
        <div style={{ border: "2px solid #4F6B7A", borderRadius: 8, padding: 10, marginBottom: 10, background: "#EEF3F6", fontSize: 13 }}>
          <strong>Editing slots.</strong> Click a free slot (<strong>+</strong>) to block it with a pole that is really there (for example from an old, unrecorded tender). Click a pole to remove it. Blocked slots never change cost figures.
          <div style={{ marginTop: 6, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn btn-danger" disabled={busy} onClick={() => reset({ clearLogs }, "whole site")}>Reset whole site</button>
            <label><input type="checkbox" checked={clearLogs} onChange={(e) => setClearLogs(e.target.checked)} /> also delete this site's old daily logs (for a fresh start)</label>
          </div>
        </div>
      )}

      <Legend />
      <div style={{ border: "1px solid #c3c9d3", borderRadius: 8, marginBottom: 12, overflow: "hidden" }}>
        <div style={{ padding: "6px 10px", fontWeight: 700, background: "#f7f8fa" }}>Line release status <span style={{ fontWeight: 400, fontSize: 12, color: "var(--ink-muted)" }}>— 1) Engineer or Admin gives release authority → 2) site releases the poles and marks “released” → poles go to the Pole Stack.</span></div>
        {!filled.length && <div style={{ padding: 10, fontSize: 12, color: "var(--ink-muted)" }}>No filled line at this site.</div>}
        {filled.length > 0 && <div style={{ maxHeight: 250, overflow: "auto" }}><table className="data-table guide-table" style={{ fontSize: 12 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Bed / Line</th><th>Poles</th><th>✓ / ✕ / pending</th><th style={{ textAlign: "left" }}>Status</th><th></th></tr></thead>
          <tbody>{filled.map(({ b, l, g }) => (
            <tr key={b.id + l.ref} style={{ background: g.bg }}>
              <td style={{ textAlign: "left", fontWeight: 700 }}>{b.ref} · Line {l.ref}</td><td>{l.poles.length}</td>
              <td>{["achieved", "failed", "pending"].map((s) => l.poles.filter((p) => p.strength === s).length).join(" / ")}</td>
              <td style={{ textAlign: "left" }}><strong style={{ color: g.color }}>{g.title}</strong><br />{g.text}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                {l.approval && canRelease && <button className="btn btn-primary" onClick={() => startRelease(b, l)}>Mark released</button>}
                {l.approval && !canRelease && <span style={{ color: "var(--ink-muted)" }}>waiting for site to release</span>}
                {l.approval && approver && <button className="btn" style={{ marginLeft: 4 }} onClick={() => run(() => api.cancelApproval(l.approval.id), "Approval cancelled")}>Cancel approval</button>}
                {!l.approval && (approver ? <button className={"btn" + (g.code === "go" ? " btn-primary" : "")} style={g.code === "go" ? undefined : { color: g.color }} onClick={() => startApprove(b, l)}>{l.status === "ready" ? "Approve release" : "Approve on my judgement…"}</button> : <span style={{ color: "var(--ink-muted)" }}>needs release authority</span>)}
              </td>
            </tr>
          ))}</tbody>
        </table></div>}
      </div>

      {beds.map((b) => (
        <BedFrame key={b.id} bed={b} note={`${b.free} vacant, ${b.filled} filled`} actions={setMode && b.filled > 0 ? <button className="btn btn-sm" onClick={() => reset({ bedId: b.id }, b.ref)}>Reset bed</button> : null}>
          {b.lines.map((l) => {
            const g = l.poles.length ? guide(l, data.today, approver, data.cube.target) : null;
            return (
              <div key={l.ref} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <BedLine bed={b} line={l} productId={shownProd} poleLengths={y.poleLengths} maxLen={maxLen}
                    onPole={(p) => setOpen({ bedId: b.id, line: l.ref, logId: p.logId, serial: p.serial })}
                    onFree={setMode && isAdmin ? (slot) => setMark({ bedId: b.id, line: l.ref, slot }) : null} />
                </div>
                <div style={{ width: 128, fontSize: 11, flex: "none" }}>
                  <div style={{ background: g ? g.bg : "#ffffffaa", color: g ? g.color : "#3d454d", borderRadius: 4, padding: "2px 6px", fontWeight: 700 }}>{g ? g.title : "Vacant"}</div>
                  {setMode && l.poles.length > 0 && <button className="btn btn-sm" onClick={() => reset({ bedId: b.id, line: l.ref }, `${b.ref} Line ${l.ref}`)}>Reset line</button>}
                </div>
              </div>
            );
          })}
        </BedFrame>
      ))}

      {openPole && (
        <PoleDetails data={data} bed={openBed} line={openLine} pole={openPole} onClose={() => setOpen(null)} onTest={() => onTest({ siteId, tid: String(openPole.tenderId), pole: String(openPole.serial) })}>
          {isAdmin && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {!openPole.tenderId && <label style={{ fontSize: 12 }}>Strength <select className="cell-input" value={openPole.strength} onChange={(e) => run(() => api.bedPole({ logId: openPole.logId, serial: openPole.serial, action: "strength", strength: e.target.value }), "Saved")}><option value="pending">Test pending</option><option value="achieved">Achieved</option><option value="failed">Failed</option></select></label>}
              {!openPole.opening && <button className="btn btn-danger" disabled={busy} onClick={() => removeLog(openPole)}>Remove this day's log (site can enter it again)</button>}
              {openPole.opening && <button className="btn" disabled={busy} onClick={async () => { if (await confirmAction({ title: "Remove this blocked pole?", message: "The blocked pole is removed.", confirmLabel: "Remove" })) { if (await run(() => api.bedPole({ logId: openPole.logId, serial: openPole.serial, action: "remove" }), "Slot cleared")) setOpen(null); } }}>Remove this blocked pole</button>}
            </div>
          )}
        </PoleDetails>
      )}

      {mark && <MarkDialog data={data} bed={beds.find((b) => b.id === mark.bedId)} mark={mark} defaultProd={shownProd} tenders={siteTenders} busy={busy} onClose={() => setMark(null)}
        onSave={async (body) => { if (await run(() => api.markBed(body), "Marked")) setMark(null); }} />}

      {apLine && (
        <Modal title={`Approve release · ${apBed.ref} · Line ${apLine.ref}`} onClose={() => setAppr(null)}>
          {(() => { const g = guide(apLine, data.today, true, data.cube.target); return <div style={{ background: g.bg, borderRadius: 6, padding: 8, margin: "8px 0", fontSize: 12 }}><strong style={{ color: g.color }}>{g.title}</strong><br />{g.text}</div>; })()}
          <div style={{ fontSize: 13, marginBottom: 8 }}>{apLine.poles.length} pole(s). Approving: <strong>{user.name}</strong></div>
          <label style={{ fontSize: 12, display: "block" }}>Comment {apLine.status === "ready" ? "(optional)" : "(required - why you approve without meeting the requirement)"}<textarea className="cell-input" rows={3} style={{ width: "100%", textAlign: "left" }} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <div className="modal-actions"><button className="btn btn-primary" disabled={busy || (apLine.status !== "ready" && !comment.trim())} onClick={async () => { if (await run(() => api.approveLine({ bedId: apBed.id, line: apLine.ref, comment }), "Approved - the site can now release the line")) setAppr(null); }}>Approve</button></div>
        </Modal>
      )}
      {relLine?.approval && (
        <Modal title={`Mark released · ${relBed.ref} · Line ${relLine.ref}`} onClose={() => setRel(null)}>
          <div style={{ fontSize: 13, margin: "8px 0" }}>Confirm that the {relLine.poles.length} pole(s) are physically out of the line. The line becomes vacant and the poles move to the Pole Stack.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12 }}>Release date<br /><input type="date" className="cell-input" min={relLine.approval.date} max={data.today} value={relF.date} onChange={(e) => setRelF({ ...relF, date: e.target.value })} /></label>
            <label style={{ fontSize: 12, flex: 1 }}>Note (optional)<br /><input className="cell-input" style={{ width: "100%" }} value={relF.note} onChange={(e) => setRelF({ ...relF, note: e.target.value })} /></label>
          </div>
          <div className="modal-actions"><button className="btn btn-primary" disabled={busy} onClick={async () => { if (await run(() => api.releaseLine({ bedId: relBed.id, line: relLine.ref, date: relF.date, note: relF.note }), "Line released - now vacant")) setRel(null); }}>Line released</button></div>
        </Modal>
      )}

      {isAdmin && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>Bed set-up (length, lines, slots per pole type)</summary>
          <div className="table-wrap" style={{ marginTop: 6 }}>
            <table className="data-table" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ textAlign: "left" }}>Bed</th><th>Inner length (m)</th><th>No. of lines</th>{Object.keys(y.poleLengths).map((p) => <th key={p}>{prodLabel(y, p)}</th>)}<th></th></tr></thead>
              <tbody>{beds.map((b) => <BedSetupRow key={b.id + ":" + JSON.stringify(b.slots) + b.lines.length + b.length} b={b} pids={Object.keys(y.poleLengths)} busy={busy} onSave={(body) => run(() => api.saveBed(b.id, body), `${b.ref} saved`)} />)}</tbody>
            </table>
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Leave a slot box empty when that pole type cannot be cast on the bed. Lines are lettered A, B, C... in order.</div>
        </details>
      )}

      <div style={{ marginTop: 16 }}><strong>Release history</strong></div>
      <div className="table-wrap" style={{ maxHeight: 240, overflow: "auto", marginTop: 4 }}>
        <table className="data-table" style={{ fontSize: 12 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Date</th><th>Bed / Line</th><th>Poles</th><th style={{ textAlign: "left" }}>Approved / released by</th><th style={{ textAlign: "left" }}>Note</th><th></th></tr></thead>
          <tbody>
            {y.releases.filter((r) => r.siteId === siteId).map((r) => (
              <tr key={r.id}><td style={{ textAlign: "left" }}>{r.date}</td><td>{r.bedRef} / {r.line}</td><td>{r.poles.length} ({r.poles[0].tenderNumber}: {r.poles.map((p) => (p.serial < 0 ? "?" : p.serial)).join(", ")})</td><td style={{ textAlign: "left" }}>{r.approvedBy}{r.releasedBy ? ` / ${r.releasedBy}` : ""}</td><td style={{ textAlign: "left" }}>{r.warning ? <span style={{ color: "#A8502F" }}>⚠ {r.warning} </span> : null}{r.note}</td><td>{canUndo && (!r.reset || isAdmin) && <button className="btn" onClick={() => undo(r)}>Undo</button>}</td></tr>
            ))}
            {!y.releases.some((r) => r.siteId === siteId) && <tr><td colSpan={6} style={{ color: "var(--ink-muted)" }}>No line has been released at this site yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MarkDialog({ data, bed, mark, defaultProd, tenders, busy, onClose, onSave }) {
  const line = bed.lines.find((l) => l.ref === mark.line);
  const fits = tenders.filter((t) => bed.slots[t.productId] != null && (!line.productId || line.productId === t.productId));
  const types = Object.keys(data.yard.poleLengths).filter((p) => bed.slots[p] != null && (!line.productId || line.productId === p));
  const [tid, setTid] = useState("none");
  const [serial, setSerial] = useState("");
  const [productId, setProductId] = useState(types.includes(defaultProd) ? defaultProd : types[0] || "");
  const [label, setLabel] = useState("");
  const [strength, setStrength] = useState("pending");
  const [castDate, setCastDate] = useState("");
  const [count, setCount] = useState("1");
  const t = tid === "none" ? null : fits.find((x) => String(x.id) === tid);
  const standingNow = new Set(data.yard.beds.flatMap((b) => b.lines.flatMap((l) => l.poles.filter((p) => p.tenderId === t?.id).map((p) => p.serial))));
  const serials = t ? Array.from({ length: t.serialTo - t.serialFrom + 1 }, (_, i) => t.serialFrom + i).filter((s) => !standingNow.has(s)) : [];
  const sv = serial || String(serials.find((s) => !t.castSerials.includes(s)) ?? serials[0] ?? "");
  const already = t && t.castSerials.includes(Number(sv));
  const f = { display: "block", fontSize: 12, marginTop: 8 }, w = { width: "100%", marginTop: 2 };
  return (
    <Modal title={`Block slot · ${bed.ref} · Line ${mark.line} · Slot ${mark.slot}`} onClose={onClose}>
      <label style={f}>Which tender?<select className="cell-input" style={w} value={tid} onChange={(e) => { setTid(e.target.value); setSerial(""); }}>{fits.map((x) => <option key={x.id} value={x.id}>{x.tenderNumber} ({x.productName})</option>)}<option value="none">Unrecorded / old tender (not in the system)</option></select></label>
      {t ? <label style={f}>First serial number<select className="cell-input" style={w} value={sv} onChange={(e) => setSerial(e.target.value)}>{serials.map((s) => <option key={s} value={s}>{s}{t.castSerials.includes(s) ? " (already logged as cast)" : ""}</option>)}</select></label> : (
        <>
          <label style={f}>Pole type<select className="cell-input" style={w} value={productId} onChange={(e) => setProductId(e.target.value)}>{types.map((p) => <option key={p} value={p}>{prodLabel(data.yard, p)}</option>)}</select></label>
          <label style={f}>Reference (tender number, optional)<input className="cell-input" style={w} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
          <label style={f}>Cube strength<select className="cell-input" style={w} value={strength} onChange={(e) => setStrength(e.target.value)}><option value="pending">Test pending</option><option value="achieved">Achieved</option><option value="failed">Failed</option></select></label>
        </>
      )}
      {!already && <label style={f}>Casting date (approximate is fine for old poles)<input type="date" max={data.today} className="cell-input" style={w} value={castDate} onChange={(e) => setCastDate(e.target.value)} /></label>}
      <label style={f}>How many poles like this? (fills the next free slots{t ? ", serials in order" : ""})<input type="number" min="1" className="cell-input" style={w} value={count} onChange={(e) => setCount(e.target.value)} /></label>
      <div className="modal-actions"><button className="btn btn-primary" disabled={busy || (!already && !castDate) || (t ? !sv : !productId)} onClick={() => onSave({ bedId: bed.id, line: mark.line, slot: mark.slot, count, castDate, tenderId: t ? t.id : null, serial: sv, productId, label, strength })}>Mark</button></div>
    </Modal>
  );
}

function BedSetupRow({ b, pids, busy, onSave }) {
  const [len, setLen] = useState(String(b.length));
  const [n, setN] = useState(String(b.lines.length));
  const [sl, setSl] = useState(Object.fromEntries(pids.map((p) => [p, b.slots[p] == null ? "" : String(b.slots[p])])));
  const w = { width: 56, textAlign: "right" };
  return (
    <tr>
      <td style={{ textAlign: "left", fontWeight: 700 }}>{b.ref}</td>
      <td><input type="number" step="any" className="cell-input" style={w} value={len} onChange={(e) => setLen(e.target.value)} /></td>
      <td><input type="number" min="0" max="26" className="cell-input" style={w} value={n} onChange={(e) => setN(e.target.value)} /></td>
      {pids.map((p) => <td key={p}><input type="number" min="1" className="cell-input" style={w} value={sl[p]} onChange={(e) => setSl({ ...sl, [p]: e.target.value })} /></td>)}
      <td><button className="btn btn-primary" disabled={busy} onClick={() => onSave({ length: len, lineCount: n, slots: sl })}>Save</button></td>
    </tr>
  );
}
