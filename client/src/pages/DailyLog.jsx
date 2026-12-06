import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { play, setSoundOn, soundOn } from "../utils/sound";
import { BedFrame, BedLine, Legend, Modal, PoleDetails } from "../components/BedDrawing";

// Daily Log, step by step: site -> date -> tender -> production status -> click free slots in the bed yard.
const Step = ({ n, title, children }) => (
  <div style={{ marginBottom: 14 }}>
    <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 5 }}><span style={{ display: "inline-block", width: 20, height: 20, borderRadius: 10, background: "var(--accent)", color: "#fff", textAlign: "center", lineHeight: "20px", fontSize: 11, marginRight: 6 }}>{n}</span>{title}</div>
    <div style={{ marginLeft: 26 }}>{children}</div>
  </div>
);

export default function DailyLog({ data, setData, prefill, showToast, confirmAction, user }) {
  const today = data.today;
  const [siteId, setSiteId] = useState(prefill?.siteId || data.sites[0].id);
  const [date, setDate] = useState(prefill?.date || today);
  const [tenderId, setTenderId] = useState(prefill?.tenderId ? String(prefill.tenderId) : "");
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [picks, setPicks] = useState({}); // serial -> { bedId, line, slot }
  const [nextSerial, setNextSerial] = useState("");
  const [edit, setEdit] = useState(null); // serial being changed
  const [info, setInfo] = useState(null); // { bed, line, pole }
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(soundOn);

  const siteTenders = data.tenders.filter((t) => t.siteId === siteId && (t.loggable || String(t.id) === tenderId)).sort((a, b) => (b.ongoing ? 1 : 0) - (a.ongoing ? 1 : 0));
  const tender = siteTenders.find((t) => String(t.id) === tenderId) || null;
  const dayLog = (tid) => data.logs.find((l) => !l.opening && l.siteId === siteId && l.date === date && String(l.tenderId || "") === (tid === "none" ? "" : tid));
  const existing = dayLog(tenderId);
  useEffect(() => { if (!tender && siteTenders[0] && tenderId === "") setTenderId(String(siteTenders[0].id)); }, [siteId, data, tenderId]);
  useEffect(() => { // open an existing log of that day for editing
    if (existing) { setStatus(existing.status); setReason(existing.reason || ""); setNote(existing.reasonNote || ""); setPicks(Object.fromEntries((existing.placements || []).map((p) => [p.serial, { bedId: p.bedId, line: p.line, slot: p.slot }]))); }
    else { setStatus(""); setReason(""); setNote(""); setPicks({}); }
    setNextSerial("");
  }, [existing?.id, existing?.createdAt, date, tenderId, siteId]);

  const released = new Set(existing?.releasedSerials || []);
  const locked = !!existing && user.role !== "admin";
  const castElsewhere = new Set((tender?.castSerials || []).filter((s) => !(existing?.serials || []).includes(s)));
  const range = tender ? Array.from({ length: tender.serialTo - tender.serialFrom + 1 }, (_, i) => tender.serialFrom + i) : [];
  const free = range.filter((s) => !castElsewhere.has(s) && !picks[s]);
  const next = free.includes(Number(nextSerial)) ? Number(nextSerial) : free[0];
  const chosen = Object.keys(picks).map(Number).sort((a, b) => a - b);

  const beds = data.yard.beds.filter((b) => b.siteId === siteId && b.lines.length);
  const maxLen = Math.max(1, ...beds.map((b) => b.length));
  // the yard without the poles of the log being edited (those show as "being cast now")
  const view = useMemo(() => beds.map((b) => ({ ...b, lines: b.lines.map((l) => { const poles = l.poles.filter((p) => !existing || p.logId !== existing.id); return { ...l, poles, productId: poles.length ? poles[0].productId : null }; }) })), [data, siteId, existing?.id]);
  const picksIn = (bedId, ref) => Object.fromEntries(Object.entries(picks).filter(([s, p]) => !released.has(Number(s)) && p.bedId === bedId && p.line === ref).map(([s, p]) => [p.slot, Number(s)]));
  const lineOk = (b, l) => tender && !l.approval && b.slots[tender.productId] != null && (!l.productId || l.productId === tender.productId);
  const freeSlots = (b, l) => { const mine = picksIn(b.id, l.ref); return Array.from({ length: (tender && b.slots[tender.productId]) || 0 }, (_, i) => i + 1).filter((n) => !mine[n] && !l.poles.some((p) => p.slot === n)); };
  const place = (b, l, slot) => {
    if (next == null) return showToast("All serial numbers of this tender are used", "error");
    setPicks((c) => ({ ...c, [next]: { bedId: b.id, line: l.ref, slot } })); setNextSerial(""); play("place");
  };
  const fillLine = (b, l) => {
    const slots = freeSlots(b, l), from = free.filter((s) => s >= (next || 0));
    setPicks((c) => { const n = { ...c }; slots.forEach((slot, i) => { if (from[i] != null) n[from[i]] = { bedId: b.id, line: l.ref, slot }; }); return n; });
    setNextSerial(""); if (slots.length) play("fill");
  };
  const remove = (s) => play("remove") || setPicks((c) => { const n = { ...c }; delete n[s]; return n; });
  const change = (from, to) => { setPicks((c) => { const n = { ...c, [to]: c[from] }; delete n[from]; return n; }); setEdit(null); };

  async function save() {
    setBusy(true);
    try {
      const d = await api.saveProgressLog({ siteId, date, tenderId: tender ? tender.id : null, status, reason: status === "none" ? reason : null, reasonNote: note, serials: status === "production" ? chosen : [], placements: status === "production" ? chosen.map((s) => ({ serial: s, ...picks[s] })) : undefined });
      setData(d); showToast(`Saved: ${date}`); if (status === "production") play("saved");
    } catch (e) { showToast(e.message, "error"); } finally { setBusy(false); }
  }
  async function del(l) {
    if (!(await confirmAction({ title: "Delete this log?", message: `${l.date} - ${data.sites.find((s) => s.id === l.siteId)?.name}. Poles in it become uncast again.`, confirmLabel: "Delete", danger: true }))) return;
    try { setData(await api.deleteProgressLog(l.id)); showToast("Deleted"); } catch (e) { showToast(e.message, "error"); }
  }

  const noTenderAllowed = status === "none";
  const canSave = !locked && (status === "production" ? !!tender && chosen.length > 0 : status === "none" && !!reason && (reason !== "other" || note.trim()));
  const missing = data.missing[siteId]?.dates || [];
  const rName = (l) => (l.reason === "other" ? `Other: ${l.reasonNote}` : data.reasons.find((r) => r.id === l.reason)?.label || "");
  const placeText = (l) => (l.placements || []).length ? " · " + [...new Set(l.placements.map((p) => `${data.yard.beds.find((b) => b.id === p.bedId)?.ref} Line ${p.line}`))].join(", ") : "";
  const w = { minWidth: 260 };

  return (
    <>
      <Step n={1} title="Site">
        <select className="cell-input" style={w} value={siteId} disabled={data.sites.length < 2} onChange={(e) => { setSiteId(e.target.value); setTenderId(""); }}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </Step>
      <Step n={2} title="Date">
        <input type="date" max={today} className="cell-input" style={w} value={date} onChange={(e) => setDate(e.target.value || today)} />
        {new Date(date + "T00:00:00Z").getUTCDay() === 0 && <span style={{ fontSize: 12, color: "#A8502F", marginLeft: 8 }}>Sunday</span>}
        {missing.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6, maxHeight: 52, overflow: "auto", fontSize: 12 }}><span style={{ color: "#c0392b" }}>{missing.length} pending log(s) - click a date:</span>{missing.map((d) => <button key={d} className="btn" style={{ padding: "0 6px", fontSize: 11 }} onClick={() => setDate(d)}>{d.slice(5)}</button>)}</div>}
      </Step>
      <Step n={3} title="Tender">
        <select className="cell-input" style={w} value={tenderId || (noTenderAllowed ? "none" : "")} onChange={(e) => setTenderId(e.target.value === "none" ? "none" : e.target.value)}>
          {siteTenders.map((t) => <option key={t.id} value={t.id}>{t.tenderNumber} ({t.productName})</option>)}
          <option value="none">— No tender —</option>
        </select>
        {tender && <span style={{ fontSize: 12, color: "var(--ink-muted)", marginLeft: 8 }}>{tender.cast} of {tender.qty} cast · serials {tender.serialFrom}–{tender.serialTo}</span>}
      </Step>
      <Step n={4} title="Production status">
        {[["production", "Production"], ["none", "No production"]].map(([k, l]) => <button key={k} className={"btn" + (status === k ? " btn-primary" : "")} style={{ marginRight: 8, padding: "7px 18px" }} disabled={locked} onClick={() => setStatus(k)}>{l}</button>)}
        {existing && <div style={{ fontSize: 12, color: "#A8502F", marginTop: 4 }}>{locked ? "This day is already saved. To correct a mistake, ask the Admin to remove it; then enter it again." : "This day is already logged - saving replaces it."}</div>}
      </Step>

      {status === "none" && (
        <Step n={5} title="Reason for no production">
          <select className="cell-input" style={w} disabled={locked} value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Select a reason…</option>{data.reasons.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          {reason === "other" && <input className="cell-input" style={{ ...w, marginLeft: 8 }} placeholder="Type the reason" value={note} onChange={(e) => setNote(e.target.value)} />}
        </Step>
      )}
      {status === "production" && !tender && <Step n={5} title="Bed yard"><div style={{ color: "#c0392b", fontSize: 13 }}>Choose a tender in step 3. If there is none, ask the Admin to assign it, or choose “No production” with the reason “No tender”.</div></Step>}
      {status === "production" && tender && (
        <Step n={5} title="Click the free slots where poles are cast">
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8, fontSize: 13 }}>
            <label>Next serial number <select className="cell-input" value={next ?? ""} onChange={(e) => setNextSerial(e.target.value)}>{free.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <strong style={{ color: "#4F6B7A" }}>{chosen.length} pole(s) selected</strong>
            <label><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); setSoundOn(e.target.checked); if (e.target.checked) play("place"); }} /> 🔊 Sound</label>
            {chosen.length > 0 && !locked && <button className="btn" onClick={() => setPicks({})}>Clear all</button>}
            <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>Click a blue pole to change its serial or remove it.</span>
          </div>
          {locked && <div style={{ color: "#c0392b", fontSize: 12, marginBottom: 6 }}>This day is already saved. If something is wrong, ask the Admin to remove it; then enter it again.</div>}
          <Legend picking />
          {view.map((b) => (
            <BedFrame key={b.id} bed={b} note={b.slots[tender.productId] != null ? `${b.slots[tender.productId]} slots per line` : `${tender.productName} cannot be cast here`}>
              {b.slots[tender.productId] != null && b.lines.map((l) => {
                const ok = lineOk(b, l), fr = ok ? freeSlots(b, l).length : 0;
                return (
                  <div key={l.ref} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <BedLine bed={b} line={l} productId={tender.productId} poleLengths={data.yard.poleLengths} maxLen={maxLen} picks={picksIn(b.id, l.ref)} disabled={!ok}
                        onFree={ok && !locked ? (slot) => place(b, l, slot) : null} onPick={locked ? null : (slot) => setEdit(picksIn(b.id, l.ref)[slot])} onPole={(p) => setInfo({ bed: b, line: l, pole: p })} />
                    </div>
                    <div style={{ width: 112, flex: "none", fontSize: 11 }}>{l.approval ? "Approved to release" : !ok ? "Other pole type" : fr === 0 ? "Full" : locked ? `${fr} free` : <button className="btn btn-sm" onClick={() => fillLine(b, l)}>Fill {fr} free</button>}</div>
                  </div>
                );
              })}
            </BedFrame>
          ))}
          {chosen.length > 0 && <div style={{ fontSize: 12 }}><strong>Serials:</strong> {chosen.map((s) => `${s} (${data.yard.beds.find((b) => b.id === picks[s].bedId)?.ref} ${picks[s].line}${picks[s].slot}${released.has(s) ? ", released" : ""})`).join(", ")}</div>}
        </Step>
      )}

      {status && !locked && <div style={{ position: "sticky", bottom: 0, background: "#fff", padding: "10px 0", borderTop: "1px solid var(--border)", marginLeft: 26 }}>
        <button className="btn btn-primary" style={{ padding: "8px 24px" }} disabled={!canSave || busy} onClick={save}>{existing ? "Update log" : "Save log"}{status === "production" && chosen.length ? ` (${chosen.length} poles)` : ""}</button>
      </div>}

      <details style={{ marginTop: 16 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Recent logs of this site</summary>
        <div className="table-wrap" style={{ marginTop: 6, maxHeight: 320, overflow: "auto" }}>
          <table className="data-table">
            <thead><tr><th style={{ textAlign: "left" }}>Date</th><th>Tender</th><th style={{ textAlign: "left" }}>Poles / reason</th><th>Entered by</th><th></th></tr></thead>
            <tbody>
              {data.logs.filter((l) => l.siteId === siteId).slice(0, 120).map((l) => (
                <tr key={l.id}>
                  <td style={{ textAlign: "left" }}>{l.date}</td><td>{data.tenders.find((t) => t.id === l.tenderId)?.tenderNumber || l.label || "-"}</td>
                  <td style={{ textAlign: "left" }}>{l.opening ? "Opening position: " : ""}{l.status === "production" ? `${l.serials.length} pole(s)${l.tenderId ? ` (serial ${l.serials.join(", ")})` : ""}${placeText(l)}` : rName(l)}</td>
                  <td>{l.enteredBy || "-"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{!l.opening && <button className="btn" onClick={() => { setDate(l.date); setTenderId(l.tenderId ? String(l.tenderId) : "none"); window.scrollTo({ top: 0 }); }}>{user.role === "admin" ? "Edit" : "View"}</button>} {user.role === "admin" && <button className="btn btn-danger" onClick={() => del(l)}>Delete</button>}</td>
                </tr>
              ))}
              {!data.logs.some((l) => l.siteId === siteId) && <tr><td colSpan={5} style={{ textAlign: "left" }}>No logs yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </details>

      {edit != null && picks[edit] && (
        <Modal title={`Serial ${edit}`} onClose={() => setEdit(null)} width={340}>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>Change serial number to<select className="cell-input" style={{ width: "100%" }} value="" onChange={(e) => change(edit, Number(e.target.value))}><option value="">Select…</option>{free.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          <div className="modal-actions"><button className="btn btn-danger" onClick={() => { remove(edit); setEdit(null); }}>Remove from this slot</button></div>
        </Modal>
      )}
      {info && <PoleDetails data={data} bed={info.bed} line={info.line} pole={info.pole} onClose={() => setInfo(null)} />}
    </>
  );
}
