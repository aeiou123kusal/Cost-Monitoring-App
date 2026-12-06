// Tender progress (2026-12-02): daily site logs, casting progress, curing / testing / delivery stages and
// the site analytics built from them. Daily logs live in state.dailyLogs; the testing / delivery facts of a
// tender live in tender.progress. Nothing here changes a cost figure except logDates(): once a tender has
// production logs, its casting start / end dates (which decide how many days of indirect + finance cost it
// is charged) are the first and last production days in the log.
const MATURITY_DAYS = 28;
const REASONS = [
  { id: "rain", label: "Due to raining" },
  { id: "labour", label: "Absent of labour" },
  { id: "material", label: "Material shortage" },
  { id: "supervisor", label: "Absent of supervisor" },
  { id: "plant", label: "Plant break-down" },
  { id: "machine", label: "Machine break-down" },
  { id: "line", label: "Line releasing work" },
  { id: "lineclear", label: "Line clearing" },
  { id: "loading", label: "Pole loading work" },
  { id: "stacking", label: "Pole stacking" },
  { id: "testing", label: "Testing work" },
  { id: "bedrenov", label: "Bed renovation" },
  { id: "bedclean", label: "Bed cleaning" },
  { id: "holiday", label: "Holiday" },
  { id: "notender", label: "No tender" },
  { id: "other", label: "Any other reason (type it)" },
];
// Cube strength (N/mm2 = MPa), by the pole's age on the TEST date (2026-12-04). 50 is the reference (28 days).
// A result under 7 days old is recorded but not judged.
// The values are editable (Admin / Level-2, 2026-12-05) and kept in state.cubeCriteria; the age bands are fixed.
const CRITERIA_DEFAULT = [
  { from: 28, text: "28 days or above", devMin: 100, devMax: 100, min: 50, max: 50 },
  { from: 14, text: "14-28 days", devMin: 85, devMax: 90, min: 42.5, max: 45 },
  { from: 7, text: "7-14 days", devMin: 65, devMax: 75, min: 32.5, max: 37.5 },
];
const CUBE = { target: 50, bands: CRITERIA_DEFAULT.map((b) => ({ ...b })) };
function useCriteria(state) {
  const saved = state.cubeCriteria?.bands || [];
  CUBE.bands = CRITERIA_DEFAULT.map((d) => ({ ...d, ...(saved.find((x) => x.from === d.from) || {}) }));
  CUBE.target = CUBE.bands[0].min;
}
const requiredAt = (age) => CUBE.bands.find((b) => age >= b.from)?.min ?? null;
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const todayStr = () => new Date().toISOString().slice(0, 10);
const addDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
// Mon-Sat days from a to b inclusive (the days a tender is charged indirect cost for)
function workDays(a, b) {
  if (!isDate(a) || !isDate(b) || b < a) return 0;
  let n = 0;
  for (let d = a, i = 0; d <= b && i < 4000; d = addDays(d, 1), i++) if (new Date(d + "T00:00:00Z").getUTCDay() !== 0) n++;
  return n;
}

// All serial numbers of the tender, in order (serialFrom..serialTo). Falls back to 1..qty.
function serialRange(t) {
  const from = parseInt(t.serialFrom, 10), to = parseInt(t.serialTo, 10);
  if (Number.isFinite(from) && Number.isFinite(to) && to >= from && to - from < 5000) {
    const out = []; for (let n = from; n <= to; n++) out.push(n); return out;
  }
  const out = []; for (let n = 1; n <= (Number(t.qty) || 0); n++) out.push(n); return out;
}

const logsOf = (state, tenderId) => (state.dailyLogs || []).filter((l) => l.tenderId === tenderId);
const prodLogs = (state, tenderId) => logsOf(state, tenderId).filter((l) => l.status === "production" && l.serials && l.serials.length);
// production entered through the Daily Log (not marked by hand as the opening position)
const dayLogs = (state, tenderId) => prodLogs(state, tenderId).filter((l) => !l.opening);
// first / last casting day of all poles, including the opening position (progress, curing)
function castDatesOf(state, t) {
  const d = prodLogs(state, t.id).map((l) => l.date).sort();
  return d.length ? { first: d[0], last: d[d.length - 1] } : null;
}

function castSerials(state, t) {
  const range = new Set(serialRange(t));
  const set = new Set();
  for (const l of prodLogs(state, t.id)) for (const s of l.serials) if (range.has(s)) set.add(s);
  return set;
}

// First / last production day from the logs (null when the tender has no production logs).
// A tender recorded complete on Tender Records (typed poles + dates) whose daily log is still being back-filled.
const typedComplete = (t) => (Number(t.qty) || 0) > 0 && Number(t.polesProduced) >= Number(t.qty) && isDate(t.castStart) && isDate(t.castEnd);
// Back-fill of completed tenders switched OFF (2026-12-02): every tender will be logged from the start.
const isBackfill = () => false;

// Casting dates used for COSTING. "Opening position" entries (poles marked by hand in the Bed Yard) are
// left out, so marking the yard never changes a cost figure.
function logDates(state, t) {
  const logs = dayLogs(state, t.id);
  if (!logs.length) return null;
  if (isBackfill(state, t)) return null; // keep the typed dates until the log covers every pole
  const dates = logs.map((l) => l.date).sort();
  return { first: dates[0], last: dates[dates.length - 1] };
}

const emptyProgress = () => ({ loads: [], cubeTests: [], cubes: [], internalTests: [], externalTest: null, delivery: null, rejected: [], finishedAt: null, testPoleSerial: null });

// ---- cube tests (each cast pole) ----
function poleCastDates(state, t) {
  const m = new Map();
  for (const l of prodLogs(state, t.id)) for (const sr of l.serials) m.set(sr, l.date);
  return m;
}
// strength: achieved = 50 reached at any age; failed = latest test at 28+ days is below 50; otherwise pending.
function cubeStrength(tests) {
  const final = tests.filter((x) => x.ageAtTest >= 28).slice(-1)[0];
  if (final) return final.mpa >= CUBE.target ? "achieved" : "failed";
  return tests.some((x) => x.mpa >= CUBE.target) ? "achieved" : "pending";
}
function cubeStatus(r) {
  if (r.strength === "achieved") { const x = r.tests.filter((y) => y.mpa >= CUBE.target).slice(-1)[0]; return { code: "pass", label: `Achieved ${x.mpa} N/mm2 at ${x.ageAtTest} days`, alert: false }; }
  if (r.strength === "failed") { const x = r.tests.filter((y) => y.ageAtTest >= 28).slice(-1)[0]; return { code: "fail", label: `FAILED - ${x.mpa} N/mm2 at ${x.ageAtTest} days (below ${CUBE.target})`, alert: true }; }
  const x = r.tests.filter((y) => y.required != null).slice(-1)[0];
  if (r.age >= 28) return { code: "overdue28", label: "28-day result pending", alert: true };
  if (x) return x.met ? { code: "ontrack", label: `On track - ${x.mpa} N/mm2 at ${x.ageAtTest} days (${CUBE.target} not yet reached)`, alert: false } : { code: "low", label: `LOW - ${x.mpa} N/mm2 at ${x.ageAtTest} days (expected ${x.required})`, alert: true };
  if (r.age >= 7) return { code: "due", label: "Test result due", alert: false };
  return { code: "notdue", label: "Not due yet", alert: false };
}
function poleRows(state, t, today) {
  useCriteria(state);
  const cds = poleCastDates(state, t);
  const byDate = (t.progress && t.progress.cubeTests) || [];
  const single = (t.progress && t.progress.cubes) || []; // results entered pole by pole before 2026-12-04
  const rejected = new Set(((t.progress && t.progress.rejected) || []).map((r) => r.serial));
  const internal = ((t.progress && t.progress.internalTests) || []);
  return [...cds.keys()].sort((a, b) => a - b).map((serial) => {
    const castDate = cds.get(serial);
    const age = Math.max(0, diffDays(castDate, today));
    const tests = [
      ...single.filter((c) => c.serial === serial).map((c) => ({ id: `p:${c.serial}:${c.age}`, date: c.date, mpa: c.mpa })),
      ...byDate.filter((c) => c.castDate === castDate).map((c) => ({ id: `d:${c.id}`, date: c.date, mpa: c.mpa, by: c.by })),
    ].map((c) => { const ageAtTest = diffDays(castDate, c.date), required = requiredAt(ageAtTest); return { ...c, ageAtTest, required, met: required == null ? null : c.mpa >= required }; })
      .sort((a, b) => a.date.localeCompare(b.date));
    const r = { serial, castDate, age, due7: addDays(castDate, 7), due28: addDays(castDate, 28), tests, latest: tests.slice(-1)[0] || null, strength: cubeStrength(tests), rejected: rejected.has(serial), internalTests: internal.filter((x) => x.serial === serial), isTestPole: (t.progress && t.progress.testPoleSerial) === serial };
    r.status = cubeStatus(r);
    return r;
  });
}
function cubeSummary(rows) {
  const c = { poles: rows.length, passed: 0, failed: 0, low: 0, overdue: 0, due: 0, alerts: 0 };
  const key = { pass: "passed", fail: "failed", low: "low", overdue28: "overdue", due: "due" };
  for (const r of rows) { if (key[r.status.code]) c[key[r.status.code]]++; if (r.status.alert) c.alerts++; }
  return c;
}

// The state as it was at the end of `date` (for the daily status report at any date).
function stateAt(state, date) {
  const upto = (arr) => (arr || []).filter((x) => x.date <= date);
  // a tender still being back-filled is estimated from its typed dates, so its partial log is left out
  const estimated = new Set(state.tenders.filter((t) => isBackfill(state, t) && date < t.castEnd).map((t) => t.id));
  return {
    ...state,
    dailyLogs: (state.dailyLogs || []).filter((l) => l.date <= date && !estimated.has(l.tenderId)),
    tenders: state.tenders.map((t) => {
      let out = t;
      if (t.progress) {
        const p = t.progress;
        out = { ...t, progress: { ...p, internalTests: upto(p.internalTests), cubes: upto(p.cubes), cubeTests: upto(p.cubeTests), loads: upto(p.loads), rejected: upto(p.rejected),
          externalTest: p.externalTest && p.externalTest.date <= date ? p.externalTest : null,
          delivery: p.delivery && p.delivery.date <= date ? p.delivery : null,
          finishedAt: p.finishedAt && p.finishedAt.slice(0, 10) <= date ? p.finishedAt : null } };
      }
      // back-fill / typed-only tender: estimate the poles cast by `date` from its typed dates
      if (estimated.has(t.id)) {
        const tot = workDays(out.castStart, out.castEnd), part = date < out.castStart ? 0 : workDays(out.castStart, date);
        out = { ...out, polesProduced: Math.floor((Number(out.polesProduced) * part) / Math.max(1, tot)), castEnd: date < out.castStart ? out.castStart : date };
      }
      return out;
    }),
  };
}

// Incomplete daily logs of ONE tender (2026-12-02): every day from the day its FIRST pole was cast to the day
// its LAST pole was cast (to today while it is still casting), leaving out Sundays - unless the site produced
// that Sunday - on which the site has no log. A tender being back-filled uses its typed casting dates.
function tenderWindow(state, t, today) {
  const qty = Number(t.qty) || 0;
  if (isBackfill(state, t)) return { first: t.castStart, last: t.castEnd };
  const logs = dayLogs(state, t.id);
  if (logs.length) {
    const ds = logs.map((l) => l.date).sort();
    return { first: ds[0], last: castSerials(state, t).size >= qty ? ds[ds.length - 1] : today };
  }
  if (!prodLogs(state, t.id).length && !typedComplete(t) && isDate(t.castStart) && Number(t.polesProduced) > 0) return { first: t.castStart, last: isDate(t.castEnd) ? t.castEnd : today };
  return null; // not started: nothing to log yet
}
function tenderMissing(state, t, today, from = null, to = null) {
  const w = tenderWindow(state, t, today);
  if (!w || !isDate(w.first)) return { first: null, last: null, dates: [] };
  const end = [w.last, today, to].filter(Boolean).sort()[0];
  const logs = (state.dailyLogs || []).filter((l) => l.siteId === t.siteId && !l.opening);
  const prodDates = new Set(logs.filter((l) => l.status === "production").map((l) => l.date));
  const logged = new Set(logs.map((l) => l.date));
  const dates = [];
  for (let d = w.first; d <= end && dates.length < 800; d = addDays(d, 1)) {
    if (from && d < from) continue;
    if (new Date(d + "T00:00:00Z").getUTCDay() === 0 && !prodDates.has(d)) continue;
    if (!logged.has(d)) dates.push(d);
  }
  return { first: w.first, last: w.last, dates };
}
// Site view = all the tender windows of the site together.
function siteMissing(state, siteId, today, from = null, to = null) {
  const set = new Set(); let start = null;
  for (const t of state.tenders.filter((x) => x.siteId === siteId)) {
    const m = tenderMissing(state, t, today, from, to);
    if (m.first && (!start || m.first < start)) start = m.first;
    for (const d of m.dates) set.add(d);
  }
  return { start, dates: [...set].sort() };
}

// Everything the Tender Progress screen shows about one tender.
function summarize(state, t, today = todayStr()) {
  const pr = { ...emptyProgress(), ...(t.progress || {}) };
  const qty = Number(t.qty) || 0;
  const logs = prodLogs(state, t.id);
  const hasLogs = logs.length > 0;
  const serials = [...castSerials(state, t)].sort((a, b) => a - b);
  // Tenders recorded before the daily log existed: use the poles / dates typed on the tender.
  const backfill = isBackfill(state, t);
  const legacy = !hasLogs && Number(t.polesProduced) > 0;
  const cast = backfill ? qty : hasLogs ? serials.length : legacy ? Math.min(qty, Number(t.polesProduced)) : 0;
  const typedDates = isDate(t.castStart) && isDate(t.castEnd) ? { first: t.castStart, last: t.castEnd } : null;
  const dates = backfill ? typedDates : hasLogs ? castDatesOf(state, t) : legacy ? typedDates : null;
  const castingDone = qty > 0 && cast >= qty;
  const daily = logs.filter((l) => !l.opening);
  const prodDays = hasLogs && !backfill ? new Set(daily.map((l) => l.date)).size : (legacy || backfill) && dates ? workDays(dates.first, dates.last) : 0;
  const planned = Number(t.daysToComplete) || 0;
  const endRef = castingDone ? dates.last : today;
  const elapsed = dates ? workDays(dates.first, endRef < dates.first ? dates.first : endRef) : 0;
  const remainingDays = castingDone ? 0 : Math.max(0, planned - elapsed);
  const remaining = Math.max(0, qty - cast);
  const capacity = Number(state.siteCapacity?.[t.siteId]?.[t.productId]) || null;
  const avgPerDay = prodDays > 0 ? (hasLogs && !backfill ? daily.reduce((a, l) => a + l.serials.length, 0) : cast) / prodDays : null;
  const maturityDate = castingDone && dates ? addDays(dates.last, MATURITY_DAYS) : null;
  const ext = pr.externalTest, del = pr.delivery;
  let stage;
  if (cast === 0) stage = "Not started";
  else if (!castingDone) stage = "Casting";
  else if (pr.finishedAt) stage = "Finished";
  else if (del) stage = "Delivered";
  else if (ext && ext.result === "pass") stage = "Ready to deliver";
  else if (ext && ext.result === "fail") stage = "External test failed";
  else if (today >= maturityDate) stage = "Ready for external test";
  else stage = "Curing";
  const deliverable = Math.max(0, qty - 1); // one pole of every tender is the test pole
  const rejected = (pr.rejected || []).length;
  return {
    id: t.id, tenderNumber: t.tenderNumber, siteId: t.siteId, siteName: t.siteName, productId: t.productId, productName: t.productName,
    qty, deliverable, serialFrom: serialRange(t)[0] ?? null, serialTo: serialRange(t).slice(-1)[0] ?? null,
    cast, remaining, castingDone, firstCast: dates ? dates.first : null, lastCast: dates ? dates.last : null,
    prodDays, plannedDays: planned, elapsedDays: elapsed, remainingDays, requiredPerDay: remainingDays > 0 ? remaining / remainingDays : null,
    overdue: !castingDone && planned > 0 && elapsed > planned,
    avgPerDay, capacity, projectedDays: !castingDone && remaining > 0 ? (avgPerDay || (capacity ? capacity - 1 : null) ? Math.ceil(remaining / (avgPerDay || capacity - 1)) : null) : 0,
    castSerials: serials, fromLogs: hasLogs, legacy, backfill, loggedCount: serials.length, loggable: !castingDone || backfill,
    ...(() => { const m = tenderMissing(state, t, today); return { missingLogs: m.dates.length, missingDates: m.dates, logWindow: m.first ? { first: m.first, last: m.last } : null }; })(),
    poles: poleRows(state, t, today), cubeSummary: cubeSummary(poleRows(state, t, today)),
    maturityDate, daysToMaturity: maturityDate ? diffDays(today, maturityDate) : null,
    stage, ongoing: !castingDone,
    stageDates: {
      castDone: castingDone && dates ? dates.last : null,
      internalTest: (pr.internalTests || []).length ? (pr.internalTests || []).map((r) => r.date).sort().slice(-1)[0] : null,
      internalTests: (pr.internalTests || []).length,
      maturity: maturityDate,
      externalTest: ext ? ext.date : null, externalResult: ext ? ext.result : null,
      delivered: del ? del.date : null,
      finished: pr.finishedAt ? pr.finishedAt.slice(0, 10) : null,
    },
    progress: pr, rejectedCount: rejected,
    accepted: del ? Math.max(0, deliverable - rejected) : null,
    costCompleted: !!t.completedAt,
  };
}

// Site comparison / capacity evaluation from the daily logs.
function analytics(state, today = todayStr(), from = null, to = null) {
  const logs = (state.dailyLogs || []).filter((l) => !l.opening && (!from || l.date >= from) && (!to || l.date <= to));
  const tenders = state.tenders;
  const byId = new Map(tenders.map((t) => [t.id, t]));
  const sites = state.sites.map((s) => {
    const mine = logs.filter((l) => l.siteId === s.id);
    const miss = siteMissing(state, s.id, today, from, to);
    const prod = mine.filter((l) => l.status === "production");
    const prodDates = new Set(prod.map((l) => l.date));
    // a day counts as "no production" only when nothing was cast at the site that day
    const noDates = new Set(mine.filter((l) => l.status === "none" && !prodDates.has(l.date)).map((l) => l.date));
    const reasons = {};
    for (const l of mine.filter((x) => x.status === "none" && noDates.has(x.date))) reasons[l.reason || "other"] = (reasons[l.reason || "other"] || 0) + 1;
    let poles = 0, capSum = 0, capPoles = 0;
    const byMonth = {};
    for (const l of prod) {
      const n = (l.serials || []).length; poles += n;
      const t = byId.get(l.tenderId);
      const cap = Number(state.siteCapacity?.[s.id]?.[t ? t.productId : ""]) || null;
      if (cap) { capSum += cap; capPoles += n; }
      const m = l.date.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + n;
    }
    const days = prodDates.size + noDates.size;
    // poles per day for the last 30 days (for the daily chart)
    const daily = [];
    for (let i = 29; i >= 0; i--) { const d = addDays(today, -i); daily.push({ date: d, poles: prod.filter((l) => l.date === d).reduce((a, l) => a + (l.serials || []).length, 0), logged: mine.some((l) => l.date === d) }); }
    const siteTenders = tenders.filter((t) => t.siteId === s.id).map((t) => summarize(state, t, today));
    return {
      siteId: s.id, siteName: s.name,
      loggedDays: days, productionDays: prodDates.size, noProductionDays: noDates.size,
      noProductionPct: days ? (noDates.size / days) * 100 : null,
      poles, avgPerProductionDay: prodDates.size ? poles / prodDates.size : null,
      avgCapacity: capPoles ? capSum / prod.filter((l) => state.siteCapacity?.[s.id]?.[byId.get(l.tenderId)?.productId]).length : null,
      utilisation: capSum > 0 ? (capPoles / capSum) * 100 : null,
      reasons, byMonth, daily, missingLogs: miss.dates.length,
      ongoing: siteTenders.filter((x) => x.ongoing).length,
      inCuring: siteTenders.filter((x) => x.castingDone && !["Delivered", "Finished"].includes(x.stage)).length,
      delivered: siteTenders.filter((x) => ["Delivered", "Finished"].includes(x.stage)).length,
    };
  });
  return { sites };
}

// Cumulative poles cast per day for one tender (for the plan vs actual chart)
function curve(state, t) {
  const by = {};
  for (const l of prodLogs(state, t.id)) by[l.date] = (by[l.date] || 0) + l.serials.length;
  const dates = Object.keys(by).sort();
  let run = 0;
  return dates.map((d) => ({ date: d, poles: by[d], cumulative: (run += by[d]) }));
}

module.exports = { useCriteria, diffDays, siteMissing, stateAt, poleRows, cubeSummary, typedComplete, isBackfill, CUBE, requiredAt, MATURITY_DAYS, REASONS, isDate, todayStr, addDays, serialRange, castSerials, logDates, logsOf, prodLogs, summarize, analytics, curve, emptyProgress };
