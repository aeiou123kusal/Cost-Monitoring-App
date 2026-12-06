// Top view of a pre-stressing bed: anchor blocks at both ends, HT wires pulled between them,
// steel moulds and the (tapered) concrete poles. Used by the Daily Log and the Bed Yard.

export const AGE_BANDS = [
  { max: 7, color: "#6FA3C7", text: "Day 1 - Day 7", ink: "#0B1E2B" },
  { max: 14, color: "#8FA3AE", text: "Day 7 - Day 14", ink: "#10202A" },
  { max: 28, color: "#A8A294", text: "Day 14 - Day 28", ink: "#1B1F1E" },
  { max: Infinity, color: "#5F5B54", text: "After 28 days", ink: "#ffffff" },
];
export const bandOf = (age) => AGE_BANDS.find((b) => age < b.max);
const PASS = "#0f9d46", FAIL = "#d32f2f";

export const prodLabel = (yard, p) => yard.productNames?.[p] || String(p || "").replace("m_", "M-").replace("kg", "KG").toUpperCase();
export const poleName = (p) => (p.serial < 0 ? "OLD" : p.serial);

// Front elevation of each pole from the CEB drawings (Drawings.pdf). len in m; top / butt width in mm.
const SHAPES = {
  "9m_500kg": { len: 9, top: 150, butt: 430, estimated: true },
  "10m_225kg": { len: 10, top: 140, butt: 350, estimated: true },
  "11m_350kg": { len: 11, top: 165, butt: 450 },
  "11m_500kg": { len: 11, top: 165, butt: 500 },
  "11m_850kg": { len: 11, top: 165, butt: 670 },
  "13m_500kg": { len: 13, top: 175, butt: 550 },
  "13m_850kg": { len: 13, top: 175, butt: 700 },
};
export const shapeOf = (pid) => SHAPES[pid] || { len: parseFloat(pid) || 11, top: 160, butt: 500, estimated: true };
// recessed panels [from, to] in metres measured from the top; the last one is the long web panel above the solid butt
const panelsOf = (L) => (L >= 13 ? [[5.85, 6.75], [6.9, 7.75], [7.9, 8.75], [8.9, 9.75], [9.9, 10.7], [11.0, 12.65]]
  : L >= 11 ? [[4.85, 5.85], [5.98, 6.95], [7.08, 8.05], [8.18, 9.1], [9.35, 10.65]]
    : L >= 10 ? [[4.4, 5.4], [5.55, 6.55], [6.7, 7.9], [8.2, 9.65]] : [[3.9, 4.9], [5.05, 6.05], [6.2, 7.1], [7.4, 8.65]]);

const Tag = ({ x, fill, ink, line, text }) => <g><rect x={x - 15} y={10} width={30} height={14} rx={7} fill={fill} stroke={line} strokeWidth={0.8} /><text x={x} y={21} fontSize={11} textAnchor="middle" fill={ink} fontWeight="700">{text}</text></g>;

// The pole between x and x+w (its full length), centred on cy. k = height units per metre of pole width.
const FLOOR = "#FBF7EC"; // light bed floor, so the poles and their openings stand out
export function PoleShape({ pid, x, w, cy, k, buttLeft = true, fill, stroke = "#2A2A26", sw = 0.9, shadow, hole = FLOOR }) {
  const s = shapeOf(pid), L = s.len;
  const X = (u) => (buttLeft ? x + w * (1 - u / L) : x + (w * u) / L); // u = metres from the top
  const half = (u) => ((s.top + ((s.butt - s.top) * u) / L) / 2000) * k;
  const outline = `M${X(0)},${cy - half(0)} L${X(L)},${cy - half(L)} L${X(L)},${cy + half(L)} L${X(0)},${cy + half(0)} Z`;
  const panel = ([a, b]) => {
    const c = 0.13, f = 0.62, pt = (u, side, g = f) => `${X(u)},${cy + side * half(u) * g}`;
    return `M${pt(a, -1, f * 0.6)} L${pt(a + c, -1)} L${pt(b - c, -1)} L${pt(b, -1, f * 0.6)} L${pt(b, 1, f * 0.6)} L${pt(b - c, 1)} L${pt(a + c, 1)} L${pt(a, 1, f * 0.6)} Z`;
  };
  const holes = []; for (let u = 0.1; u <= L * 0.4; u += u < 1.7 ? 0.225 : 0.265) holes.push(u);
  return (
    <g>
      {shadow && <path d={outline} fill="#000" opacity={0.2} transform={`translate(${sw * 1.6},${sw * 2.2})`} />}
      <path d={outline} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
      {/* all openings are empty (see-through) except the one next to the butt end, which is a solid recessed web */}
      {panelsOf(L).map((p, i, all) => (i === all.length - 1
        ? <path key={i} d={panel(p)} fill="#000" fillOpacity={0.2} stroke="#000" strokeOpacity={0.45} strokeWidth={sw * 0.8} />
        : <path key={i} d={panel(p)} fill={hole} stroke={stroke} strokeWidth={sw * 0.9} />))}
      {holes.map((u) => <circle key={u} cx={X(u)} cy={cy} r={Math.min(half(u) * 0.34, sw * 1.5)} fill={hole} stroke={stroke} strokeWidth={sw * 0.35} />)}
      <path d={`M${X(0.05)},${cy - half(0.05) * 0.8} L${X(L - 0.05)},${cy - half(L - 0.05) * 0.86}`} stroke="#fff" strokeWidth={sw * 1.6} opacity={0.4} />
    </g>
  );
}

// True to scale: length and width use the same scale.
export function PoleElevation({ pid, fill = "#c9c7c2" }) {
  const s = shapeOf(pid), L = s.len * 1000;
  return (
    <div style={{ margin: "10px 0" }}>
      <svg viewBox={`-60 0 ${L + 120} 820`} style={{ width: "100%", display: "block" }} role="img" aria-label="Pole elevation to scale">
        <PoleShape pid={pid} x={0} w={L} cy={410} k={1000} fill={fill} stroke="#14211F" sw={12} hole="#ffffff" />
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--ink-muted)" }}><span>Butt {s.butt} mm</span><span>Length {s.len} m · drawn to true scale{s.estimated ? " (sizes estimated: no drawing for this type)" : " from the CEB drawing"}</span><span>Top {s.top} mm</span></div>
    </div>
  );
}

const Mark = ({ ok, x, y }) => (
  <g>
    <circle cx={x} cy={y} r={7.5} fill={ok ? PASS : FAIL} stroke="#fff" strokeWidth={1.5} />
    <path d={ok ? `M${x - 3.8},${y} l2.6,2.8 l4.8,-5.4` : `M${x - 3},${y - 3} l6,6 M${x + 3},${y - 3} l-6,6`} stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" />
  </g>
);

export function Legend({ picking }) {
  const sw = (style) => <i style={{ display: "inline-block", width: 18, height: 11, marginRight: 4, verticalAlign: "middle", ...style }} />;
  const dot = (c, t) => <i style={{ display: "inline-block", width: 13, height: 13, borderRadius: 7, background: c, color: "#fff", fontStyle: "normal", fontSize: 9, textAlign: "center", lineHeight: "13px", marginRight: 4 }}>{t}</i>;
  return (
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, marginBottom: 8, alignItems: "center" }}>
      {AGE_BANDS.map((b) => <span key={b.text}>{sw({ background: b.color, border: "1px solid #555" })}{b.text}</span>)}
      <span>{dot(PASS, "✓")}Cube strength achieved</span>
      <span>{dot(FAIL, "✕")}Cube strength failed</span>
      <span>No mark = test pending</span>
      <span>Wide end = butt, narrow end = top</span>
      <span style={{ color: "var(--ink-muted)" }}>Pole lengths are to bed scale; widths are enlarged so they can be seen</span>
      <span>{sw({ border: "1px dashed #7A8580", background: FLOOR })}Free slot</span>
      {picking && <span>{sw({ border: "2px solid #1d4ed8", background: "#fff" })}Being cast now</span>}
    </div>
  );
}

export function BedFrame({ bed, note, actions, children }) {
  return (
    <div style={{ border: "1px solid #14211F", borderRadius: 14, marginBottom: 14, overflow: "hidden", background: "#fff", boxShadow: "0 8px 22px rgba(22,59,55,.25)" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "6px 10px", background: "#163B37", color: "#fff" }}>
        <strong>{bed.ref}</strong><span style={{ fontSize: 12, opacity: 0.85 }}>Stressing bed · {bed.length} m · {bed.lines.length} lines{note ? ` · ${note}` : ""}</span>
        <span style={{ marginLeft: "auto" }}>{actions}</span>
      </div>
      <div style={{ background: "#EFE9D8", padding: "6px 8px", overflowX: "auto" }}>{children}</div>
      {!bed.lines.length && <div style={{ fontSize: 12, color: "#c0392b", padding: 8 }}>No lines set for this bed yet (Admin: Bed Yard &gt; Bed set-up).</div>}
    </div>
  );
}

// One line of a bed. picks = { slot: serial } being cast now. onPole(pole) / onFree(slot) / onPick(slot) make it clickable.
export function BedLine({ bed, line, productId, poleLengths, maxLen, picks = {}, onPole, onFree, onPick, disabled }) {
  const W = 900, END = 26, H = 34;
  const pid = line.productId || productId;
  const n = bed.slots[pid];
  const pl = poleLengths[pid] || 9;
  const sc = (W - 2 * END) / maxLen;
  const bw = bed.length * sc;
  const total = bw + 2 * END;
  const sp = n ? bed.length / n : 0;
  const click = (fn) => (fn ? { onClick: fn, style: { cursor: "pointer" }, role: "button", tabIndex: 0, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } } } : {});
  return (
    <svg viewBox={`0 0 ${total + 14} ${H}`} style={{ display: "block", width: `${((total + 14) / (W + 14)) * 100}%`, minWidth: 560 * ((total + 14) / (W + 14)), opacity: disabled ? 0.55 : 1 }}>
      {/* concrete floor of the line and the two mould rails */}
      <rect x={END} y={2} width={bw} height={H - 4} fill={FLOOR} />
      <rect x={END} y={3} width={bw} height={2.5} fill="#5d6670" />
      <rect x={END} y={H - 5.5} width={bw} height={2.5} fill="#5d6670" />
      {/* high tensile wires, anchored in both blocks */}
      {[11, 15, 19, 23].map((y) => <line key={y} x1={8} x2={total - 8} y1={y} y2={y} stroke="#D9D0B8" strokeWidth={0.6} />)}
      {/* anchor block (dead end) and stressing end with jack */}
      {[0, END + bw].map((x) => (
        <g key={x}>
          <rect x={x} y={1} width={END} height={H - 2} rx={2} fill="#4a525a" stroke="#2b3137" />
          <rect x={x + END / 2 - 3} y={5} width={6} height={H - 10} fill="#8b949d" />
          {[11, 15, 19, 23].map((y) => <circle key={y} cx={x + END / 2} cy={y} r={1.7} fill="#e0b341" />)}
        </g>
      ))}
      <rect x={total} y={12} width={7} height={10} rx={1} fill="#e0a100" stroke="#7a5800" /><rect x={total + 7} y={14.5} width={6} height={5} fill="#9aa3ab" />
      <text x={END / 2} y={H - 3} fontSize={9} textAnchor="middle" fill="#fff" fontWeight="700">{line.ref}</text>
      {n == null && <text x={END + 8} y={21} fontSize={11} fill="#3d454d">This pole type cannot be cast on this bed</text>}
      {n != null && Array.from({ length: n }, (_, i) => {
        const slot = i + 1;
        const p = line.poles.find((q) => q.slot === slot);
        const x = END + i * sp * sc + 2, w = Math.max(8, Math.min(pl, sp) * sc - 4);
        // poles are laid in pairs: slot 1 butt-left, slot 2 butt-right, ... so tops face tops and butts face butts
        const buttLeft = slot % 2 === 1;
        const shape = { pid, x, w, cy: 17, k: 37, buttLeft };
        const tagX = buttLeft ? x + w * 0.7 : x + w * 0.3; // on the solid part above the openings
        if (p) {
          const b = bandOf(p.age);
          return (
            <g key={slot} {...click(onPole && (() => onPole(p)))}>
              <title>{`Slot ${slot}: pole ${poleName(p)} · ${p.age} days · ${p.testStatus}${onPole ? " (click for details)" : ""}`}</title>
              <PoleShape {...shape} fill={b.color} shadow />
              <Tag x={tagX} fill={b.color} ink={b.ink} line="#3f3b36" text={poleName(p)} />
              {p.strength !== "pending" && <Mark ok={p.strength === "achieved"} x={buttLeft ? x + 8 : x + w - 8} y={8} />}
            </g>
          );
        }
        const serial = picks[slot];
        if (serial != null) {
          return (
            <g key={slot} {...click(onPick && (() => onPick(slot)))}>
              <title>{`Slot ${slot}: serial ${serial} - being cast now (click to change or remove)`}</title>
              <PoleShape {...shape} fill="#fff" stroke="#1d4ed8" sw={1.8} />
              <Tag x={tagX} fill="#fff" ink="#1d4ed8" line="#1d4ed8" text={serial} />
            </g>
          );
        }
        return (
          <g key={slot} {...click(onFree && !disabled && (() => onFree(slot)))}>
            <title>{`Slot ${slot} - free`}</title>
            <rect x={x} y={7} width={w} height={20} rx={2} fill={onFree && !disabled ? "#ffffff55" : "transparent"} stroke="#7A8580" strokeDasharray="4 3" />
            <text x={x + w / 2} y={21} fontSize={10} textAnchor="middle" fill="#3d454d">{onFree && !disabled ? `+ ${slot}` : slot}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function Modal({ title, onClose, children, width = 460 }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-dialog" style={{ maxWidth: width, maxHeight: "90vh", overflow: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><div className="modal-title">{title}</div><button className="btn" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>
  );
}

export function PoleDetails({ data, bed, line, pole, onClose, onTest, children }) {
  const t = data.tenders.find((x) => x.id === pole.tenderId);
  const b = bandOf(pole.age);
  const row = (k, v) => <tr key={k}><td style={{ textAlign: "left", color: "var(--ink-muted)", width: 130 }}>{k}</td><td style={{ textAlign: "left" }}>{v}</td></tr>;
  return (
    <Modal title={pole.serial < 0 ? "Pole of an unrecorded tender" : `Pole ${pole.serial}`} onClose={onClose} width={680}>
      <PoleElevation pid={pole.productId} fill={b.color} />
      <table className="data-table" style={{ fontSize: 13, marginTop: 8 }}><tbody>
        {row("Place", `${bed.ref} · Line ${line.ref} · Slot ${pole.slot}`)}
        {row("Tender", pole.tenderNumber)}
        {row("Pole type", prodLabel(data.yard, pole.productId))}
        {row("Casting date", pole.castDate + (pole.opening ? " (marked as opening position)" : ""))}
        {row("Age to date", <strong>{pole.age} days</strong>)}
        {row("Colour stage", <span><i style={{ display: "inline-block", width: 16, height: 11, background: b.color, border: "1px solid #555", marginRight: 5 }} />{b.text}</span>)}
        {row("28 days on", pole.matured ? `${pole.matureOn} (completed)` : pole.matureOn)}
        {pole.tenderId ? row("Cube results", pole.tests.length ? pole.tests.map((x) => <div key={x.id} style={{ color: x.required == null ? undefined : x.met ? PASS : FAIL, fontWeight: 700 }}>{x.required == null ? "" : x.met ? "✓ " : "✕ "}{x.mpa} N/mm2 at {x.ageAtTest} days ({x.date}){x.required ? ` · expected ${x.required}` : ""}</div>) : <span style={{ color: "var(--ink-muted)" }}>No result yet</span>) : null}
        {row("Status", <strong style={{ color: pole.strength === "achieved" ? PASS : pole.strength === "failed" ? FAIL : "#b45309" }}>{pole.testStatus}</strong>)}
        {line.approval ? row("Line release", <strong style={{ color: PASS }}>Approved by {line.approval.approvedBy} on {line.approval.date}{line.approval.comment ? `: ${line.approval.comment}` : ""}</strong>) : row("Line release", "Not approved yet")}
        {t ? (t.progress.internalTests.filter((x) => x.serial === pole.serial).map((x, i) => row(`Internal test ${i + 1}`, `${x.result === "pass" ? "Passed" : "FAILED"} ${x.date}${x.strength ? ` · ${x.strength}` : ""} · ${x.note}`))) : null}
        {t ? row("Tender stage", t.stage === "Finished" ? "Completed" : t.stage) : null}
      </tbody></table>
      {onTest && pole.tenderId && <div style={{ marginTop: 10 }}><button className="btn btn-primary" onClick={onTest}>Enter / change test result</button></div>}
      {children}
    </Modal>
  );
}
