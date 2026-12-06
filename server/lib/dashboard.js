// Dashboard figures (2026-12-06): where every pole is on its journey, and the analysis of each site.
// Read-only: nothing here changes a cost or a log.
const pg = require("./progress");

const STAGES = ["casting", "curing", "maturing", "ready", "delivered"];
const isOpen = (t) => !(t.progress && (t.progress.delivery || t.progress.finishedAt)) && !t.completedAt && !(t.progress && t.progress.archivedAt);
const dow = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const blank = () => ({ casting: 0, curing: 0, maturing: 0, ready: 0, delivered: 0, test: 0, rejected: 0 });

// the stage of ONE pole
function stageOf(place, row, today) {
  const loc = place && place.loc;
  if (loc === "test") return "test";
  if (loc === "rejected") return "rejected";
  if (loc === "delivered" || loc === "dispatched") return "delivered";
  if (loc === "stack") return row.age >= pg.MATURITY_DAYS || row.strength === "achieved" ? "ready" : "maturing";
  return row.castDate === today ? "casting" : "curing"; // in a bed (or placed nowhere yet)
}

function capacityOf(state, siteId, productId) { return Number(state.siteCapacity?.[siteId]?.[productId]) || null; }

// Mon-Sat days (and any Sunday the site produced) from a to b: the days a tender can be charged for
function siteDay(logsByDate, d) {
  const logs = logsByDate.get(d) || [];
  const produced = logs.some((l) => l.status === "production" && (l.serials || []).length);
  const holiday = !produced && logs.some((l) => l.status === "none" && l.reason === "holiday");
  return { logs, produced, holiday, sunday: dow(d) === 0 && !produced };
}

function build(state, today, placesFn, days = 90) {
  pg.useCriteria(state);
  const tenders = state.tenders.filter((t) => !(t.progress && t.progress.archivedAt));
  const sums = tenders.map((t) => ({ t, s: pg.summarize(state, t, today) }));
  const an = pg.analytics(state, today).sites;
  const allLogs = (state.dailyLogs || []).filter((l) => !l.opening);
  const week = pg.addDays(today, -6);

  const sites = state.sites.map((site) => {
    const mine = sums.filter(({ t }) => t.siteId === site.id);
    const logs = allLogs.filter((l) => l.siteId === site.id);
    const byDate = new Map();
    for (const l of logs) { if (!byDate.has(l.date)) byDate.set(l.date, []); byDate.get(l.date).push(l); }
    const refTender = [...mine].reverse().find(({ t }) => capacityOf(state, site.id, t.productId));
    const defCap = refTender ? capacityOf(state, site.id, refTender.t.productId) : null;

    // ---- journey: every cast pole of every open tender of the site ----
    const flow = [0, 0, 0, 0];
    const stages = Object.fromEntries(STAGES.map((k) => [k, []]));
    const other = { test: 0, rejected: 0 };
    const tenderRows = [];
    for (const { t, s } of mine) {
      const places = placesFn(s);
      const rowOf = new Map(s.poles.map((r) => [r.serial, r]));
      const c = blank();
      for (const serial of s.castSerials) {
        const r = rowOf.get(serial); if (!r) continue;
        const pl = places[serial], st = stageOf(pl, r, today);
        c[st]++;
        if (r.castDate >= week) flow[0]++;
        if (pl && pl.releasedOn && pl.releasedOn >= week) flow[1]++;
        if ((st === "ready" || st === "delivered") && r.due28 > pg.addDays(today, -7) && r.due28 <= today) flow[2]++;
      }
      for (const l of (t.progress && t.progress.loads) || []) if (l.date >= week) flow[3] += l.serials.length;
      const open = isOpen(t);
      if (open) {
        for (const k of STAGES) if (c[k]) stages[k].push({ tenderId: t.id, tenderNumber: t.tenderNumber, n: c[k] });
        other.test += c.test; other.rejected += c.rejected;
        const logsOf = pg.prodLogs(state, t.id).filter((l) => !l.opening);
        const todayN = logsOf.filter((l) => l.date === today).reduce((a, l) => a + l.serials.length, 0);
        const lastMat = s.maturityDate;
        tenderRows.push({
          id: t.id, tenderNumber: t.tenderNumber, productName: t.productName, qty: s.qty, cast: s.cast, remaining: s.remaining,
          castingDone: s.castingDone, stage: s.stage, counts: c, castToday: todayN, capacity: s.capacity,
          plannedDays: s.plannedDays, elapsedDays: s.elapsedDays, firstCast: s.firstCast, lastCast: s.lastCast, maturityDate: lastMat,
          daysToMaturity: s.daysToMaturity, fromLogs: s.fromLogs, legacy: s.legacy, missingLogs: s.missingLogs,
        });
      }
    }
    const total = (k) => stages[k].reduce((a, x) => a + x.n, 0);
    const castCap = refTender ? defCap : null;

    // ---- daily capacity vs actual (Sundays without production and holidays are left out) ----
    const firstLog = logs.length ? logs.map((l) => l.date).sort()[0] : null;
    const start = firstLog && firstLog > pg.addDays(today, -(days - 1)) ? firstLog : pg.addDays(today, -(days - 1));
    const daily = []; let holidays = 0, sundays = 0;
    if (firstLog) for (let d = start; d <= today; d = pg.addDays(d, 1)) {
      const x = siteDay(byDate, d);
      if (x.holiday) { holidays++; continue; }
      if (x.sunday) { sundays++; continue; }
      const prod = x.logs.filter((l) => l.status === "production");
      const actual = prod.reduce((a, l) => a + (l.serials || []).length, 0);
      const caps = x.logs.map((l) => { const t = l.tenderId ? state.tenders.find((y) => y.id === l.tenderId) : null; return t ? capacityOf(state, site.id, t.productId) : null; }).filter(Boolean);
      const cap = caps.length ? Math.max(...caps) : defCap;
      if (!x.logs.length) { if (d < today) daily.push({ date: d, actual: 0, cap, kind: "missing" }); continue; }
      daily.push({ date: d, actual, cap, kind: actual ? "work" : "lost", reason: actual ? null : (x.logs.find((l) => l.status === "none") || {}).reason || null });
    }
    const counted = daily.filter((x) => x.kind !== "missing" && x.cap);
    const capSum = counted.reduce((a, x) => a + x.cap, 0), actSum = counted.reduce((a, x) => a + x.actual, 0);

    // ---- tender curves: cumulative poles cast vs full capacity ----
    const curves = [];
    for (const { t, s } of mine.filter(({ t: x }) => isOpen(x))) {
      const lg = pg.prodLogs(state, t.id).filter((l) => !l.opening);
      if (!lg.length) continue;
      const cap = s.capacity;
      const per = {}; for (const l of lg) per[l.date] = (per[l.date] || 0) + l.serials.length;
      const d0 = Object.keys(per).sort()[0], dEnd = s.castingDone ? s.lastCast : today;
      const pts = []; let cum = 0, cc = 0, i = 0;
      for (let d = d0; i < 160; d = pg.addDays(d, 1)) {
        const x = siteDay(byDate, d);
        const past = d <= dEnd;
        if (!(x.holiday || x.sunday)) {
          i++; cc += cap || 0;
          if (past) cum += per[d] || 0;
          pts.push({ i, date: d, actual: past ? cum : null, cap: cap ? cc : null });
        } else if (x.produced && past) { // a Sunday that was worked
          i++; cc += cap || 0; cum += per[d] || 0; pts.push({ i, date: d, actual: cum, cap: cap ? cc : null });
        }
        if (d >= dEnd && (!cap || cc >= s.qty)) break;
      }
      curves.push({ tenderId: t.id, tenderNumber: t.tenderNumber, qty: s.qty, capacity: cap, plannedDays: s.plannedDays, cast: s.cast, points: pts });
    }

    // ---- cube test summary ----
    const cube = { poles: 0, achieved: 0, failed: 0, low: 0, overdue: 0, due: 0, waiting: 0, results: 0, avg28: null, min28: null, max28: null, byTender: [] };
    let m28 = [];
    for (const { t, s } of mine.filter(({ t: x }) => !(x.progress && x.progress.delivery))) {
      const row = { tenderNumber: t.tenderNumber, poles: 0, achieved: 0, failed: 0, attention: 0, avg28: null }; const tm = [];
      for (const p of s.poles) {
        row.poles++; cube.poles++;
        const code = p.status.code;
        if (code === "pass") { row.achieved++; cube.achieved++; }
        else if (code === "fail") { row.failed++; cube.failed++; }
        else if (code === "low") { cube.low++; row.attention++; }
        else if (code === "overdue28") { cube.overdue++; row.attention++; }
        else if (code === "due") cube.due++;
        else cube.waiting++;
        for (const x of p.tests) { cube.results++; if (x.ageAtTest >= 28) tm.push(x.mpa); }
      }
      if (tm.length) row.avg28 = tm.reduce((a, b) => a + b, 0) / tm.length;
      m28 = m28.concat(tm);
      if (row.poles) cube.byTender.push(row);
    }
    if (m28.length) { cube.avg28 = m28.reduce((a, b) => a + b, 0) / m28.length; cube.min28 = Math.min(...m28); cube.max28 = Math.max(...m28); }

    // ---- tender period against the assigned days ----
    const period = [];
    for (const { t, s } of mine.filter(({ t: x }) => isOpen(x))) {
      const w = s.firstCast; if (!w) continue;
      const end = s.castingDone ? s.lastCast : today;
      const own = new Set(pg.prodLogs(state, t.id).filter((l) => !l.opening).map((l) => l.date));
      const reasons = {}; let production = 0, otherTender = 0, notLogged = 0, sundaysSkipped = 0;
      for (let d = w; d <= end; d = pg.addDays(d, 1)) {
        const x = siteDay(byDate, d);
        if (own.has(d)) { production++; continue; }
        if (x.sunday) { sundaysSkipped++; continue; }
        if (x.produced) { otherTender++; continue; }
        const none = x.logs.find((l) => l.status === "none");
        if (none) { const k = none.reason || "other"; reasons[k] = (reasons[k] || 0) + 1; continue; }
        if (d < today) notLogged++;
      }
      const nonProd = Object.values(reasons).reduce((a, b) => a + b, 0);
      const elapsed = production + nonProd + otherTender + notLogged;
      period.push({ tenderId: t.id, tenderNumber: t.tenderNumber, planned: s.plannedDays, production, reasons, otherTender, notLogged, nonProd, elapsed, over: s.plannedDays > 0 && elapsed > s.plannedDays, castingDone: s.castingDone, first: w, last: end, sundaysSkipped });
    }

    // ---- maturity forecast: poles still to reach 28 days, next 14 days ----
    const forecast = Array.from({ length: 14 }, (_, i) => ({ date: pg.addDays(today, i), n: 0 }));
    let readyNow = 0;
    for (const { t, s } of mine.filter(({ t: x }) => isOpen(x))) {
      const places = placesFn(s), rowOf = new Map(s.poles.map((r) => [r.serial, r]));
      for (const serial of s.castSerials) {
        const r = rowOf.get(serial), st = r ? stageOf(places[serial], r, today) : null;
        if (!st || st === "delivered" || st === "test" || st === "rejected") continue;
        if (st === "ready") { readyNow++; continue; }
        const k = pg.diffDays(today, r.due28);
        if (k >= 0 && k < 14) forecast[k].n++; else if (k < 0) readyNow++;
      }
    }

    const a = an.find((x) => x.siteId === site.id) || {};
    return {
      id: site.id, name: site.name, today,
      journey: { stages, totals: Object.fromEntries(STAGES.map((k) => [k, total(k)])), flow, other, capacity: castCap },
      tenders: tenderRows, daily, holidays, sundays, capSum, actSum, utilisation: capSum ? (actSum / capSum) * 100 : null,
      curves, cube, period, forecast, readyNow,
      stats: { poles: a.poles || 0, productionDays: a.productionDays || 0, noProductionDays: a.noProductionDays || 0, missingLogs: a.missingLogs || 0, reasons: a.reasons || {}, avgPerProductionDay: a.avgPerProductionDay ?? null, last30: (a.daily || []).reduce((x, d) => x + d.poles, 0), castToday: ((a.daily || []).slice(-1)[0] || {}).poles || 0 },
    };
  });
  return { today, stages: STAGES, reasons: pg.REASONS, sites };
}

module.exports = { build, STAGES };
