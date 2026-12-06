import "../styles/pd.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { useApp } from "../context/AppContext";

// Dashboard (2026-12-06): pastel theme. Top: the journey of every pole (casting > curing in beds > stack maturing >
// stack ready > delivered), for all sites or the selected site. Below (one site selected): tenders in progress,
// capacity vs actual, production curves, cube summary, tender period against the assigned days, extras.
const INK = "#3a3d2c";
const TENDER = ["#1F4A45", "#C49A5A", "#8C9A87", "#B5573A", "#2E7D74", "#DDB883", "#5E7266", "#B9A98A"];
const REASON = ["#8C9A87", "#C49A5A", "#B5573A", "#2E7D74", "#B9A98A", "#DDB883", "#1F4A45", "#5E7266", "#CFC6B2", "#6F8F86"];
const TILE = ["#1F4A45", "#C49A5A", "#8C9A87", "#B9A98A", "#2E5E57"];
const META = {
  casting: { label: "Casting today", note: "from today's daily log", edge: TILE[0] },
  curing: { label: "Curing in beds", note: "cast before today", edge: TILE[1] },
  maturing: { label: "Stack · maturing", note: "released, not yet 28 days / strength", edge: TILE[2] },
  ready: { label: "Stack · ready to deliver", note: "28 days or strength achieved", edge: TILE[3] },
  delivered: { label: "Delivered", note: "on a vehicle", edge: TILE[4] },
};
const ORDER = ["casting", "curing", "maturing", "ready", "delivered"];
const still = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function useCount(value, ms = 600) {
  const [v, setV] = useState(still() ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (still()) { setV(value); return undefined; }
    const a = from.current, t0 = performance.now();
    let id;
    const step = (t) => { const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3), x = a + (value - a) * e; from.current = x; setV(x); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return v;
}
const Num = ({ v, d = 0, suffix = "" }) => <>{useCount(v || 0).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d })}{suffix}</>;
const fmt = (n, d = 0) => (n == null ? "-" : Number(n).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
const short = (d) => (d ? d.slice(5) : "");

// ---------------------------------------------------------------- journey
function Pole({ color, title, i, kind }) {
  return <i className="pd-pole" style={{ background: color, animationDelay: `${Math.min(i, 40) * 8}ms` }} title={title} />;
}

function Stage({ k, site, colorOf, compact, forecast }) {
  const m = META[k], list = site.journey.stages[k], total = site.journey.totals[k];
  const max = compact ? 36 : 72, per = Math.max(1, Math.ceil(total / max));
  const poles = [];
  for (const x of list) for (let j = 0; j < Math.ceil(x.n / per); j++) poles.push({ c: colorOf(x.tenderId), t: `${x.tenderNumber} · ${x.n} pole(s)` });
  const cap = site.journey.capacity;
  let sub = m.note;
  if (k === "casting") sub = cap ? `today ${total} of ${cap} (full capacity)` : "from today's daily log";
  if (k === "maturing" && total) { const next = forecast.find((f) => f.n > 0); sub = next ? `next ${next.n} pole(s) ready ${next.date === site.today ? "today" : short(next.date)}` : m.note; }
  return (
    <div className="pd-stage" style={{ borderTopColor: m.edge }}>
      <div className="pd-st-head"><span className="pd-step">{ORDER.indexOf(k) + 1}</span><b>{m.label}</b></div>
      <div className="pd-st-num"><Num v={total} /></div>
      <div className="pd-st-sub">{sub}</div>
      <div className="pd-grid">{poles.length ? poles.map((p, i) => <Pole key={i} i={i} color={p.c} title={p.t} kind={k} />) : <span className="pd-none">none</span>}</div>
      {per > 1 && <div className="pd-st-sub">1 block = {per} poles</div>}
      <div className="pd-legend">{list.map((x) => <div key={x.tenderId}><i style={{ background: colorOf(x.tenderId) }} />{x.tenderNumber}<b>{x.n}</b></div>)}</div>
    </div>
  );
}

// the rail between two stages: sleepers + poles gliding along it, more poles = more moved this week
function Rail({ flow }) {
  return (
    <div className="pd-rail-wrap" title={`${flow} pole(s) moved this week`}>
      <div className={"pd-rail" + (flow > 0 ? " live" : "")} />
      <div className="pd-rail-lab">{flow > 0 ? <><b>{flow}</b> moved in 7 days</> : "no movement"}</div>
    </div>
  );
}

export function Journey({ site, colorOf, compact }) {
  const fc = site.forecast;
  const f = site.journey.flow;
  return (
    <div className="pd-journey">
      {ORDER.flatMap((k, i) => [
        i > 0 && <Rail key={k + "r"} flow={f[i - 1]} />,
        <Stage key={k} k={k} site={site} colorOf={colorOf} compact={compact} forecast={fc} />,
      ])}
    </div>
  );
}


// ---------------------------------------------------------------- valley journey
const VP = [[80, 230], [300, 130], [560, 190], [800, 120], [920, 150]];
const VD = "M80 230 C190 230 200 120 300 130 S470 240 560 190 S730 80 800 120 S880 190 920 150";
function Valley({ totals, flow }) {
  return (
    <div className="pd-valley">
      <svg viewBox="0 0 1000 300" role="img" aria-label="Pole journey from casting to delivered">
        <circle cx="860" cy="58" r="28" fill="#E8D3A8" className="pd-sun" />
        <path d="M0 220 L130 150 L250 200 L400 120 L540 190 L690 130 L840 190 L1000 150 L1000 300 L0 300Z" fill="#B8C0AE" opacity=".6" />
        <path d="M0 260 L150 200 L300 250 L470 190 L640 250 L800 200 L1000 245 L1000 300 L0 300Z" fill="#8C9A87" opacity=".85" />
        <path d="M0 285 Q250 262 500 280 T1000 272 L1000 300 L0 300Z" fill="#1F4A45" />
        <path d={VD} fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round" opacity=".7" />
        <path d={VD} fill="none" stroke="#1F4A45" strokeWidth="3" strokeLinecap="round" className="pd-path" />
        {VP.slice(0, 4).map((p, i) => (flow[i] > 0 ? <text key={"f" + i} x={(p[0] + VP[i + 1][0]) / 2} y={(p[1] + VP[i + 1][1]) / 2 - 30} textAnchor="middle" fontSize="12" fill="#1F4A45"><tspan>{flow[i]} moved in 7 days</tspan></text> : null))}
        {VP.map(([x, y], i) => (
          <g key={i} className="pd-pin" style={{ animationDelay: `${i * 0.18}s` }}>
            <line x1={x} y1={y - 40} x2={x} y2={y} stroke={TILE[i]} strokeWidth="2" />
            <circle cx={x} cy={y} r="7" fill="#fff" stroke={TILE[i]} strokeWidth="3" />
            <rect x={x - 48} y={y - 94} width="96" height="54" rx="16" fill={TILE[i]} />
            <text x={x} y={y - 64} textAnchor="middle" fontFamily="Georgia,serif" fontSize="25" fill="#fff">{Math.round(totals[i]).toLocaleString()}</text>
            <text x={x} y={y - 48} textAnchor="middle" fontSize="10" letterSpacing="1.5" fill="rgba(255,255,255,.85)">{["CASTING", "CURING", "MATURING", "READY", "DELIVERED"][i]}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Tile({ i, v, label, note }) {
  return (
    <div className="pd-tile" style={{ animationDelay: `${i * 0.09}s` }} title={note}>
      <div className="pd-tb" style={{ background: TILE[i] }}><b><Num v={v} /></b></div>
      <i>{label}</i>
    </div>
  );
}

// ---------------------------------------------------------------- charts
function CapChart({ site, range }) {
  const [hover, setHover] = useState(null);
  const days = site.daily.filter((d) => d.date > shiftDate(site.today, -range));
  if (!days.length) return <div className="pd-muted">No production log in this period.</div>;
  const W = 880, H = 230, L = 34, B = 26, T = 10, bw = (W - L - 8) / days.length;
  const my = Math.max(5, ...days.map((d) => Math.max(d.actual, d.cap || 0))) * 1.12;
  const y = (v) => T + (1 - v / my) * (H - T - B);
  const x = (i) => L + i * bw;
  const counted = days.filter((d) => d.kind !== "missing" && d.cap);
  const cs = counted.reduce((a, d) => a + d.cap, 0), as = counted.reduce((a, d) => a + d.actual, 0);
  const lost = days.filter((d) => d.kind === "lost").length, miss = days.filter((d) => d.kind === "missing").length;
  return (
    <div>
      <div className="pd-stats">
        <div><b>{cs ? fmt((as / cs) * 100) + "%" : "-"}</b><span>of full capacity used</span></div>
        <div><b>{fmt(as)} / {fmt(cs)}</b><span>poles cast / capacity</span></div>
        <div><b>{days.length - miss - lost}</b><span>days cast</span></div>
        <div><b>{lost}</b><span>days lost (no production)</span></div>
        <div><b>{miss}</b><span>days not logged</span></div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pd-svg" onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - 4} y1={y(my * f / 1.12)} y2={y(my * f / 1.12)} stroke="#E7E1D2" /><text x={L - 5} y={y(my * f / 1.12) + 4} fontSize="10" fill="#7C877F" textAnchor="end">{Math.round(my * f / 1.12)}</text></g>)}
        {days.map((d, i) => (
          <g key={d.date} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
            <rect x={x(i) + 1} y={d.cap ? y(d.cap) : H - B} width={Math.max(2, bw - 2)} height={d.cap ? H - B - y(d.cap) : 0} fill="#EAE3D3" rx="2" />
            {d.kind === "missing"
              ? <rect x={x(i) + 1} y={H - B - 6} width={Math.max(2, bw - 2)} height="6" fill="#CFC6B2" rx="2" />
              : <rect className="pd-bar" style={{ animationDelay: `${i * 12}ms` }} x={x(i) + Math.max(1, bw * 0.18)} y={y(d.actual)} width={Math.max(2, bw * 0.64)} height={Math.max(d.kind === "lost" ? 3 : 0, H - B - y(d.actual))} fill={d.kind === "lost" ? "#B5573A" : "#1F4A45"} rx="2" />}
            {i % Math.max(1, Math.round(days.length / 9)) === 0 && <text x={x(i) + bw / 2} y={H - 8} fontSize="10" fill="#7C877F" textAnchor="middle">{short(d.date)}</text>}
            {hover === i && <rect x={x(i)} y={T} width={bw} height={H - T - B} fill="#8C9A87" opacity=".12" />}
          </g>
        ))}
      </svg>
      <div className="pd-key"><i style={{ background: "#EAE3D3" }} />Full capacity<i style={{ background: "#1F4A45" }} />Cast<i style={{ background: "#B5573A" }} />No production<i style={{ background: "#CFC6B2" }} />Not logged</div>
      <div className="pd-hint">{hover != null ? (() => { const d = days[hover]; return <b>{d.date}: {d.kind === "missing" ? "log not entered" : `${d.actual} cast`}{d.cap ? ` · capacity ${d.cap}` : ""}</b>; })() : <>Sundays without production ({site.sundays}) and holidays ({site.holidays}) are left out of the 90-day window.</>}</div>
    </div>
  );
}
function shiftDate(d, n) { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

function Curve({ c, color }) {
  const W = 400, H = 220, L = 34, B = 24, T = 12, R = 10;
  const pts = c.points;
  const xmax = Math.max(pts.length, c.plannedDays || 0, 5), ymax = Math.max(c.qty, 5);
  const x = (i) => L + (i / xmax) * (W - L - R), y = (v) => T + (1 - v / ymax) * (H - T - B);
  const cap = pts.filter((p) => p.cap != null), act = pts.filter((p) => p.actual != null);
  const path = (a, k) => a.map((p, j) => `${j ? "L" : "M"}${x(p.i)},${y(Math.min(p[k], ymax))}`).join(" ");
  const done = c.cast >= c.qty;
  const lastAct = act[act.length - 1], behind = lastAct && lastAct.cap != null ? lastAct.cap - lastAct.actual : null;
  return (
    <div className="pd-curve">
      <div className="pd-curve-h"><i style={{ background: color }} /><b>{c.tenderNumber}</b><span>{c.cast} of {c.qty} cast{c.capacity ? ` · capacity ${c.capacity}/day` : ""}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pd-svg">
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(ymax * f)} y2={y(ymax * f)} stroke="#E7E1D2" /><text x={L - 5} y={y(ymax * f) + 4} fontSize="10" fill="#7C877F" textAnchor="end">{Math.round(ymax * f)}</text></g>)}
        <line x1={L} x2={W - R} y1={y(c.qty)} y2={y(c.qty)} stroke="#B5573A" strokeDasharray="2 4" />
        {c.plannedDays > 0 && <g><line x1={x(c.plannedDays)} x2={x(c.plannedDays)} y1={T} y2={H - B} stroke="#B5573A" strokeDasharray="5 4" /><text x={x(c.plannedDays)} y={T + 9} fontSize="10" fill="#9A4A2C" textAnchor={c.plannedDays / xmax > 0.8 ? "end" : "middle"}>{c.plannedDays} d assigned</text></g>}
        {cap.length > 1 && <path d={path(cap, "cap")} fill="none" stroke="#C49A5A" strokeWidth="2" strokeDasharray="6 4" />}
        {act.length > 0 && <path className="pd-line" d={`${path(act, "actual")} L${x(act[act.length - 1].i)},${y(0)} L${x(act[0].i)},${y(0)} Z`} fill="#8C9A87" opacity=".45" />}
        {act.length > 0 && <path className="pd-line" d={path(act, "actual")} fill="none" stroke="#1F4A45" strokeWidth="2.5" strokeLinejoin="round" />}
        {act.length > 0 && <circle cx={x(act[act.length - 1].i)} cy={y(act[act.length - 1].actual)} r="4.5" fill="#1F4A45" />}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => { const i = Math.round(xmax * f); return <text key={f} x={x(i)} y={H - 7} fontSize="10" fill="#7C877F" textAnchor="middle">{i ? `d${i}` : ""}</text>; })}
      </svg>
      <div className="pd-key"><i style={{ background: "#1F4A45" }} />Actual<i style={{ background: "#C49A5A" }} />Full capacity<i style={{ background: "#B5573A" }} />Tender qty</div>
      {behind != null && !done && <div className="pd-hint">{behind > 0 ? `Behind full capacity by ${behind} pole(s) after ${act.length} working day(s).` : `On or ahead of full capacity after ${act.length} working day(s).`}</div>}
    </div>
  );
}

function CubePanel({ cube }) {
  const parts = [["achieved", "Strength achieved", "#8C9A87", cube.achieved], ["waiting", "Not yet due / on track", "#E7E1D2", cube.waiting], ["due", "Result due", "#DDB883", cube.due], ["attention", "Low / 28-day result overdue", "#C49A5A", cube.low + cube.overdue], ["failed", "Failed", "#B5573A", cube.failed]];
  const tot = Math.max(1, cube.poles);
  return (
    <div>
      <div className="pd-stats">
        <div><b>{cube.results}</b><span>results entered</span></div>
        <div><b>{cube.avg28 == null ? "-" : fmt(cube.avg28, 1)}</b><span>average 28-day N/mm2</span></div>
        <div><b>{cube.min28 == null ? "-" : fmt(cube.min28, 1)} to {cube.max28 == null ? "-" : fmt(cube.max28, 1)}</b><span>lowest to highest 28-day</span></div>
        <div style={{ color: cube.failed ? "#9A3F28" : undefined }}><b>{cube.failed}</b><span>failed poles</span></div>
      </div>
      <div className="pd-stack">{parts.map(([k, l, c, n]) => n > 0 && <div key={k} style={{ width: `${(n / tot) * 100}%`, background: c }} title={`${l}: ${n}`}>{n}</div>)}</div>
      <div className="pd-key">{parts.map(([k, l, c, n]) => <span key={k}><i style={{ background: c }} />{l} ({n})</span>)}</div>
      {cube.byTender.length > 0 && <table className="pd-tbl"><thead><tr><th>Tender</th><th>Poles cast</th><th>Achieved</th><th>Failed</th><th>Needs attention</th><th>Avg 28-day</th></tr></thead>
        <tbody>{cube.byTender.map((r) => <tr key={r.tenderNumber}><td>{r.tenderNumber}</td><td>{r.poles}</td><td>{r.achieved}</td><td style={{ color: r.failed ? "#9A3F28" : undefined }}>{r.failed}</td><td>{r.attention}</td><td>{r.avg28 == null ? "-" : fmt(r.avg28, 1)}</td></tr>)}</tbody></table>}
    </div>
  );
}

function PeriodRow({ p, label }) {
  const scale = Math.max(p.planned, p.elapsed, 1), w = (n) => `${(n / scale) * 100}%`;
  const rs = Object.entries(p.reasons).sort((a, b) => b[1] - a[1]);
  const left = Math.max(0, p.planned - p.elapsed);
  return (
    <div className="pd-period">
      <div className="pd-period-h"><b>{p.tenderNumber}</b><span className="pd-muted">{p.first} to {p.last}{p.castingDone ? "" : " (running)"}</span>
        <span className={"pd-chip " + (p.over ? "bad" : "ok")}>{p.planned ? (p.over ? `${p.elapsed - p.planned} day(s) over the ${p.planned} assigned` : `${p.elapsed} of ${p.planned} assigned days${p.castingDone ? "" : ` · ${left} left`}`) : `${p.elapsed} day(s) · no assigned days set`}</span></div>
      <div className="pd-seg">
        {p.production > 0 && <div style={{ width: w(p.production), background: "#1F4A45" }} title={`Production days: ${p.production}`}>{p.production}</div>}
        {rs.map(([k, n], i) => <div key={k} style={{ width: w(n), background: REASON[i % REASON.length] }} title={`${label(k)}: ${n}`}>{n}</div>)}
        {p.otherTender > 0 && <div style={{ width: w(p.otherTender), background: "#C9D0C6" }} title={`Site cast another tender: ${p.otherTender}`}>{p.otherTender}</div>}
        {p.notLogged > 0 && <div style={{ width: w(p.notLogged), background: "#CFC6B2" }} title={`Log not entered: ${p.notLogged}`}>{p.notLogged}</div>}
        {left > 0 && <div style={{ width: w(left), background: "transparent", border: "1.5px dashed #BDB59C", color: "#7C877F" }} title="Assigned days still left">{left}</div>}
        {p.planned > 0 && p.elapsed > p.planned && <i className="pd-mark" style={{ left: w(p.planned) }} title="Assigned days end here" />}
      </div>
      <div className="pd-key"><span><i style={{ background: "#1F4A45" }} />Production {p.production}</span>
        {rs.map(([k, n], i) => <span key={k}><i style={{ background: REASON[i % REASON.length] }} />{label(k)} {n}</span>)}
        {p.otherTender > 0 && <span><i style={{ background: "#C9D0C6" }} />Site cast another tender {p.otherTender}</span>}
        {p.notLogged > 0 && <span><i style={{ background: "#CFC6B2" }} />Not logged {p.notLogged}</span>}</div>
    </div>
  );
}

function TenderCard({ t, color }) {
  const pct = Math.min(100, (t.cast / Math.max(1, t.qty)) * 100);
  const chips = ORDER.map((k) => [k, t.counts[k]]).filter(([, n]) => n > 0);
  return (
    <div className="pd-tcard" style={{ borderLeftColor: color }}>
      <div className="pd-tcard-h"><b>{t.tenderNumber}</b><span className="pd-muted">{t.productName}</span><span className="pd-chip info">{t.stage}</span></div>
      <div className="pd-prog"><div style={{ width: `${pct}%`, background: color }} /></div>
      <div className="pd-muted">{t.cast} of {t.qty} cast{t.remaining ? ` · ${t.remaining} to go` : ""}{t.castToday ? ` · ${t.castToday} today` : ""}{t.firstCast ? ` · started ${t.firstCast}` : ""}{t.maturityDate && t.castingDone ? ` · last pole matures ${t.maturityDate}` : ""}</div>
      <div className="pd-pills">{chips.length ? chips.map(([k, n]) => <span key={k} style={{ borderLeft: `4px solid ${META[k].edge}` }}>{META[k].label.replace("Stack · ", "")} <b>{n}</b></span>) : <span className="pd-muted">No pole cast through the daily log yet{t.legacy ? " (progress typed on the tender record)" : ""}.</span>}
        {t.counts.test > 0 && <span>Test pole <b>{t.counts.test}</b></span>}</div>
    </div>
  );
}

function Forecast({ site }) {
  const mx = Math.max(1, ...site.forecast.map((f) => f.n));
  return (
    <div>
      <div className="pd-muted" style={{ marginBottom: 6 }}><b style={{ color: INK }}>{site.readyNow}</b> pole(s) already ready or past 28 days. Poles reaching 28 days in the next 14 days:</div>
      <div className="pd-fc">{site.forecast.map((f, i) => <div key={f.date} title={`${f.date}: ${f.n}`}><span className="pd-fc-n">{f.n || ""}</span><div className="pd-fc-b" style={{ height: `${(f.n / mx) * 70}px`, animationDelay: `${i * 30}ms` }} /><span className="pd-fc-d">{short(f.date)}</span></div>)}</div>
    </div>
  );
}

// ---------------------------------------------------------------- the page
export function DashboardView({ dash, reload, initial = "" }) {
  const [sel, setSel] = useState(initial);
  const [range, setRange] = useState(30);
  const sites = dash.sites;
  const colorOf = useMemo(() => {
    const ids = sites.flatMap((s) => s.tenders.map((t) => t.id));
    return (id) => TENDER[Math.max(0, ids.indexOf(id)) % TENDER.length];
  }, [sites]);
  const shown = sites.filter((s) => !sel || s.id === sel);
  const label = (id) => dash.reasons.find((r) => r.id === id)?.label || id;
  const sum = (f) => shown.reduce((a, s) => a + f(s), 0);
  const tot = (k) => sum((s) => s.journey.totals[k]);
  const one = sel ? sites.find((s) => s.id === sel) : null;

  const { user } = useApp();
  const hr = new Date().getHours();
  const greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const totals = ORDER.map((k) => tot(k));
  const flow = [0, 1, 2, 3].map((i) => sum((s) => s.journey.flow[i]));
  const [poleView, setPoleView] = useState(false);

  return (
    <div className="pd">
      <div className="pd-hello">
        <h1>{greet}, {user?.name || "there"}.</h1>
        <div className="pd-sub">{sel ? one?.name : "All sites"} · {sum((s) => s.stats.last30).toLocaleString()} poles cast in the last 30 days</div>
        <div className="pd-under" />
      </div>
      <div className="pd-top">
        <div className="pd-chips">{[["", "All sites"], ...sites.map((s) => [s.id, s.name])].map(([id, n]) => <button key={id} className={sel === id ? "on" : ""} onClick={() => setSel(id)}>{n}</button>)}</div>
        <button className="pd-refresh" onClick={reload}>↻ Refresh</button>
      </div>
      <div className="pd-tiles">{ORDER.map((k, i) => <Tile key={k} i={i} v={totals[i]} label={META[k].label.replace("Stack · ", "")} note={META[k].note} />)}</div>

      <section className="pd-panel">
        <h3>The journey <span className="pd-muted">· every cast pole of tenders not yet delivered, from casting to delivery</span></h3>
        <Valley totals={totals} flow={flow} />
        <div className="pd-tag-row">{shown.flatMap((s) => s.tenders.map((t) => <span key={t.id} className="pd-tag"><i style={{ background: colorOf(t.id) }} />{!sel && s.name + " · "}{t.tenderNumber}</span>))}
          <button className="pd-link" onClick={() => setPoleView(!poleView)}>{poleView ? "Hide pole-by-pole view" : "Show pole-by-pole view"}</button></div>
        {poleView && shown.map((s) => (
          <div key={s.id} className="pd-site">
            {!sel && <div className="pd-site-h"><b>{s.name}</b><span className="pd-muted">{s.tenders.length} open tender(s)</span><button onClick={() => setSel(s.id)}>Open site ›</button></div>}
            {s.tenders.length ? <Journey site={s} colorOf={colorOf} compact={!sel} /> : <div className="pd-muted" style={{ padding: "8px 2px" }}>No open tender at this site.</div>}
            {s.journey.other.test > 0 && sel && <div className="pd-muted">Test poles kept back: {s.journey.other.test}.</div>}
          </div>
        ))}
      </section>

      {!one && (
        <section className="pd-panel">
          <h3>Sites at a glance <span className="pd-muted">· click a row to open the site</span></h3>
          <div style={{ overflowX: "auto" }}><table className="pd-tbl hover"><thead><tr><th>Site</th><th>Open tenders</th><th>Cast today</th><th>Last 30 days</th><th>Capacity used (90 d)</th><th>Failed cubes</th><th>Logs missing</th></tr></thead>
            <tbody>{sites.map((s) => <tr key={s.id} onClick={() => setSel(s.id)}><td>{s.name}</td><td>{s.tenders.length}</td><td>{s.stats.castToday}</td><td>{s.stats.last30}</td>
              <td>{s.utilisation == null ? "-" : <div className="pd-meter"><div style={{ width: `${Math.min(100, s.utilisation)}%` }} /><span>{fmt(s.utilisation)}%</span></div>}</td>
              <td style={{ color: s.cube.failed ? "#9A3F28" : undefined }}>{s.cube.failed}</td><td style={{ color: s.stats.missingLogs ? "#9A4A2C" : undefined }}>{s.stats.missingLogs}</td></tr>)}</tbody></table></div>
        </section>
      )}

      {one && (
        <>
          <section className="pd-panel"><h3>1 · Tenders in progress <span className="pd-muted">· not yet delivered or completed</span></h3>
            {one.tenders.length ? <div className="pd-tgrid">{one.tenders.map((t) => <TenderCard key={t.id} t={t} color={colorOf(t.id)} />)}</div> : <div className="pd-muted">No open tender.</div>}</section>

          <section className="pd-panel"><h3>2 · Daily capacity vs actual production <span className="pd-muted">· Sundays and holidays left out</span></h3>
            <div className="pd-seg-btn">{[30, 60, 90].map((n) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>Last {n} days</button>)}</div>
            <CapChart site={one} range={range} /></section>

          <section className="pd-panel"><h3>3 · Production line · full capacity vs actual <span className="pd-muted">· tender wise</span></h3>
            {one.curves.length ? <div className="pd-cgrid">{one.curves.map((c) => <Curve key={c.tenderId} c={c} color={colorOf(c.tenderId)} />)}</div> : <div className="pd-muted">No casting logged yet for the open tenders.</div>}</section>

          <div className="pd-two">
            <section className="pd-panel"><h3>4 · Cube test summary</h3><CubePanel cube={one.cube} /></section>
            <section className="pd-panel"><h3>Maturity outlook <span className="pd-muted">· next 14 days</span></h3><Forecast site={one} />
              <h3 style={{ marginTop: 16 }}>Why production stopped</h3>
              {Object.keys(one.stats.reasons).length ? <div>{Object.entries(one.stats.reasons).sort((a, b) => b[1] - a[1]).map(([k, n], i, a) => <div key={k} className="pd-hbar"><span>{label(k)}</span><div><i style={{ width: `${(n / a[0][1]) * 100}%`, background: REASON[i % REASON.length] }} /></div><b>{n}</b></div>)}</div> : <div className="pd-muted">No day lost so far.</div>}</section>
          </div>

          <section className="pd-panel"><h3>5 · Tender period vs assigned days <span className="pd-muted">· production days and the different non-production days (Sundays not counted)</span></h3>
            {one.period.length ? one.period.map((p) => <PeriodRow key={p.tenderId} p={p} label={label} />) : <div className="pd-muted">No tender has started casting yet.</div>}</section>

          <section className="pd-panel"><h3>Attention <span className="pd-muted">· things to follow up</span></h3>
            <ul className="pd-alerts">
              {one.stats.missingLogs > 0 && <li>{one.stats.missingLogs} day(s) without a daily log.</li>}
              {one.cube.failed > 0 && <li>{one.cube.failed} pole(s) failed the cube strength test.</li>}
              {one.cube.overdue + one.cube.low > 0 && <li>{one.cube.overdue} pole(s) with the 28-day result overdue, {one.cube.low} with a low result.</li>}
              {one.period.filter((p) => p.over).map((p) => <li key={p.tenderId}>{p.tenderNumber} has used {p.elapsed} days against {p.planned} assigned.</li>)}
              {!(one.stats.missingLogs || one.cube.failed || one.cube.overdue + one.cube.low || one.period.some((p) => p.over)) && <li>Nothing needs attention.</li>}
            </ul></section>
        </>
      )}
    </div>
  );
}

export default function SiteDashboard() {
  const [dash, setDash] = useState(null);
  const [err, setErr] = useState("");
  const load = () => api.progressDashboard().then((d) => { setDash(d); setErr(""); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  if (err && !dash) return <div className="pd-muted">Could not load the dashboard: {err}. Restart the server after the update.</div>;
  if (!dash) return <div className="loading-block">Loading…</div>;
  return <DashboardView dash={dash} reload={load} />;
}
