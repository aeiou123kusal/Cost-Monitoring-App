// Tender Progress: daily site logs, testing / delivery facts of each tender, analytics.
const express = require("express");
const db = require("../db");
const pg = require("../lib/progress");
const bedLib = require("../lib/beds");
const auth = require("../lib/auth");
const presence = require("../lib/presence");
const te = require("../lib/tenderEngine");

const router = express.Router();

// Where every pole is: in a bed, in the pole stack (released = finished stock), delivered, or kept as test pole.
function whereabouts(state, yard) {
  const inBed = new Map();
  for (const b of yard.beds) for (const l of b.lines) for (const p of l.poles) if (p.tenderId) inBed.set(`${p.tenderId}:${p.serial}`, { loc: "bed", text: `${b.ref} Line ${l.ref} slot ${p.slot}`, approved: !!l.approval });
  const out = new Map(), stack = [];
  for (const r of state.bedReleases || []) {
    if (r.reset) continue; // a yard reset is not a release
    for (const p of r.poles) {
      if (p.gone) continue;
      const t = p.tenderId ? state.tenders.find((x) => x.id === p.tenderId) : null;
      const isTest = !!t && t.progress?.testPoleSerial === p.serial;
      const info = { releasedOn: r.date, approvedBy: r.approvedBy, releasedBy: r.releasedBy || r.approvedBy, override: !!r.override, from: `${r.bedRef} Line ${r.line}` };
      if (t) out.set(`${t.id}:${p.serial}`, info);
      if (t?.progress?.delivery && !isTest) continue; // gone to the client
      if ((t?.progress?.loads || []).some((l) => l.serials.includes(p.serial))) continue; // already on a vehicle
      stack.push({ ...info, releaseId: r.id, siteId: r.siteId, tenderId: p.tenderId, tenderNumber: p.tenderNumber, serial: p.serial, castDate: p.castDate, isTest });
    }
  }
  const places = (s) => Object.fromEntries(s.castSerials.map((sr) => {
    const k = `${s.id}:${sr}`, rel = out.get(k);
    if (s.progress.testPoleSerial === sr) return [sr, { loc: "test", ...(inBed.get(k) || rel || {}) }];
    if (inBed.has(k)) return [sr, inBed.get(k)];
    if (s.progress.rejected.some((x) => x.serial === sr)) return [sr, { loc: "rejected", ...(rel || {}) }];
    if (s.progress.delivery) return [sr, { loc: "delivered", ...(rel || {}) }];
    const load = (s.progress.loads || []).find((l) => l.serials.includes(sr));
    if (load) return [sr, { loc: "dispatched", ...(rel || {}), text: `Load ${load.no} on ${load.vehicleNo}` }];
    return [sr, rel ? { loc: "stack", ...rel } : { loc: "unplaced" }];
  }));
  return { places, stack };
}

// Everything the Tender Progress screen needs, limited to the sites the user may see. No cost figures.
function payload(state, user) {
  const today = pg.todayStr();
  const may = (id) => auth.canSite(user, id);
  const tenders = state.tenders.filter((t) => may(t.siteId)).map((t) => ({ ...pg.summarize(state, t, today), curve: pg.curve(state, t) }));
  const released = bedLib.releasedSet(state);
  const logs = (state.dailyLogs || []).filter((l) => may(l.siteId)).sort((a, b) => (b.date + String(b.id).padStart(8, "0")).localeCompare(a.date + String(a.id).padStart(8, "0")))
    .map((l) => ({ ...l, releasedSerials: (l.serials || []).filter((s) => released.has(bedLib.rkey(l.id, s))) }));
  const sites = state.sites.filter((s) => may(s.id));
  const yard = bedLib.yard(state, today);
  const { places, stack } = whereabouts(state, yard);
  for (const t of tenders) { t.places = places(t); const raw = state.tenders.find((x) => x.id === t.id) || {}; t.siteCost = raw.siteCost || null; t.siteProgress = raw.siteProgress || null; t.siteProgressLog = raw.siteProgressLog || []; t.siteSign = { supervisor: raw.siteSupervisor || "", manager: raw.siteManager || "", admin: raw.siteAdmin || "" }; t.deliveryLocation = raw.deliveryLocation || ""; }
  // names and units only (no prices) for the site cost form
  const costRef = { materials: state.materials.map(({ id, name, uom, concreteMix }) => ({ id, name, uom, concreteMix })), sites: state.sites.map(({ id, suppliedFrom }) => ({ id, suppliedFrom })), products: state.products.map(({ id, volumeM3 }) => ({ id, volumeM3 })), conversions: state.materialUomConversions || {} };
  return {
    costRef,
    stack: stack.filter((p) => may(p.siteId)),
    files: (state.testFiles || []).filter((x) => may(x.siteId)),
    today, reasons: pg.REASONS, maturityDays: pg.MATURITY_DAYS, cube: (pg.useCriteria(state), pg.CUBE),
    criteriaBy: state.cubeCriteria ? { by: state.cubeCriteria.by, date: state.cubeCriteria.date } : null,
    vehicles: state.vehicles || [],
    missing: Object.fromEntries(sites.map((x) => [x.id, pg.siteMissing(state, x.id, today)])),
    sites: sites.map((s) => ({ id: s.id, name: s.name })),
    tenders, logs: logs.slice(0, 600), analytics: { sites: pg.analytics(state, today).sites.filter((s) => may(s.siteId)) },
    yard: { ...yard, beds: yard.beds.filter((b) => may(b.siteId)), releases: yard.releases.filter((r) => may(r.siteId)) },
  };
}
const adminOnly = auth.requireRole("admin");
const approver = auth.requireRole("level2", "admin"); // Engineer or Admin give release authority
const noSite = (res) => res.status(403).json({ error: "You can only work on your own site" });
function writeBackup(name, data) {
  const fs = require("fs"), path = require("path");
  const dir = require("../lib/paths").backups;
  fs.mkdirSync(dir, { recursive: true });
  const file = `${name}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`;
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data, null, 2));
  return `server/backups/${file}`;
}

router.use(require("./progressFiles")((state, user) => payload(state, user)));

router.get("/", (req, res) => res.json(payload(db.load(), req.user)));

// Dashboard figures (Admin): poles on their journey, capacity vs actual, curves, cubes, tender periods.
router.get("/dashboard", adminOnly, (req, res) => {
  const state = db.load(), today = pg.todayStr();
  const { places } = whereabouts(state, bedLib.yard(state, today));
  res.json(require("../lib/dashboard").build(state, today, places));
});

// "I am here" call from every open screen; only the Engineer and the Admin get the list of live users.
router.get("/ping", (req, res) => res.json({ online: req.user.role === "level1" ? null : presence.online() }));

// Cube strength criteria: editable by Level-2 and Admin. All results are judged again with the new values.
router.put("/criteria", approver, (req, res) => {
  const state = db.load();
  pg.useCriteria(state);
  const bad = (m) => res.status(400).json({ error: m });
  let bands;
  if (req.body?.reset) bands = null;
  else {
    bands = [];
    for (const cur of pg.CUBE.bands) {
      const x = (req.body?.bands || []).find((b) => Number(b.from) === cur.from);
      if (!x) return bad("All three age groups are needed");
      const v = {};
      for (const k of ["devMin", "devMax", "min", "max"]) { v[k] = Number(x[k]); if (x[k] === "" || !(v[k] > 0 && v[k] <= 200)) return bad(`${cur.text}: type a number in every box`); }
      if (v.devMin > v.devMax || v.min > v.max) return bad(`${cur.text}: the "from" value cannot be higher than the "to" value`);
      if (v.devMax > 100) return bad(`${cur.text}: strength development cannot be over 100%`);
      bands.push({ from: cur.from, ...v });
    }
    if (!(bands[0].min >= bands[1].min && bands[1].min >= bands[2].min)) return bad("Older poles cannot have a lower pass mark than younger poles");
  }
  const entry = { bands, by: req.user.username, date: pg.todayStr() };
  state.cubeCriteriaLog = [...(state.cubeCriteriaLog || []), entry];
  state.cubeCriteria = bands ? entry : null;
  db.save();
  res.json(payload(state, req.user));
});

// ---- transport vehicles (list kept by Level-2 / Admin; only the Admin removes) ----
const regNo = (v) => String(v || "").trim().toUpperCase().replace(/\s+/g, " ").slice(0, 20);
router.post("/vehicles", approver, (req, res) => {
  const state = db.load();
  const number = regNo(req.body?.number);
  if (!number) return res.status(400).json({ error: "Type the vehicle number" });
  state.vehicles = state.vehicles || [];
  if (state.vehicles.some((v) => v.number.replace(/[^A-Z0-9]/g, "") === number.replace(/[^A-Z0-9]/g, ""))) return res.status(400).json({ error: "That vehicle is already in the list" });
  state.vehicles.push({ id: db.nextId(state.vehicles), number, note: String(req.body?.note || "").trim().slice(0, 80), active: true });
  db.save();
  res.json(payload(state, req.user));
});
router.put("/vehicles/:id", approver, (req, res) => {
  const state = db.load();
  const v = (state.vehicles || []).find((x) => x.id === Number(req.params.id));
  if (!v) return res.status(404).json({ error: "Vehicle not found" });
  v.active = !!req.body?.active;
  db.save();
  res.json(payload(state, req.user));
});
router.delete("/vehicles/:id", adminOnly, (req, res) => {
  const state = db.load();
  state.vehicles = (state.vehicles || []).filter((x) => x.id !== Number(req.params.id)); // loads keep the number
  db.save();
  res.json(payload(state, req.user));
});

// ---- dispatch: the whole tender goes out in vehicle loads; the last load completes the tender ----
router.post("/tenders/:id/loads", (req, res) => {
  if (req.user.role === "level2") return res.status(403).json({ error: "Loads are recorded by the site user (or Admin)" });
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  if (!auth.canSite(req.user, t.siteId)) return noSite(res);
  const bad = (m) => res.status(400).json({ error: m });
  const b = req.body || {}, cur = { ...pg.emptyProgress(), ...(t.progress || {}) }, sum = pg.summarize(state, t), today = pg.todayStr();
  if (cur.delivery) return bad("This tender is already fully delivered");
  const x = cur.externalTest;
  if (!x || x.result !== "pass" || !x.serial) return bad("Loading needs a passed external test marked by the Engineer");
  if (!sum.castingDone) return bad("Loading starts after the full tender quantity is cast and released");
  const need = sum.castSerials.filter((s) => s !== x.serial);
  const held = bedLib.standing(state).filter((p) => p.tenderId === t.id && p.serial !== x.serial);
  if (held.length) return bad(`Loading starts after the full quantity is released: ${held.length} pole(s) are still in the beds`);
  const out = new Set((state.bedReleases || []).filter((r) => !r.reset).flatMap((r) => r.poles.filter((p) => p.tenderId === t.id).map((p) => p.serial)));
  const lost = need.filter((s) => !out.has(s));
  if (lost.length) return bad(`${lost.length} pole(s) have no release recorded. Ask the Admin to correct the Bed Yard.`);
  const v = (state.vehicles || []).find((y) => y.id === Number(b.vehicleId) && y.active);
  if (!v) return bad("Select the vehicle");
  const loads = cur.loads || [], used = new Set(loads.flatMap((l) => l.serials));
  const serials = [...new Set((b.serials || []).map(Number))].sort((p, q) => p - q);
  if (!serials.length) return bad("Tick the poles loaded on this vehicle");
  if (serials.some((s) => !need.includes(s) || used.has(s))) return bad("A selected pole is not available for loading");
  const first = [x.date, ...loads.map((l) => l.date)].sort().slice(-1)[0];
  if (!pg.isDate(b.date) || b.date > today || b.date < first) return bad(`Pick a loading date from ${first} to today`);
  const load = { id: db.nextId(loads), no: Math.max(0, ...loads.map((l) => l.no)) + 1, date: b.date, vehicleId: v.id, vehicleNo: v.number, serials, dispatchNo: String(b.dispatchNo || "").trim().slice(0, 40), note: String(b.note || "").trim().slice(0, 200), inspectors: (Array.isArray(b.inspectors) ? b.inspectors : []).slice(0, 6).map((x) => ({ role: String(x?.role || "").trim().slice(0, 50), name: String(x?.name || "").trim().slice(0, 60) })).filter((x) => x.role || x.name), by: req.user.username };
  cur.loads = [...loads, load];
  if (need.every((s) => used.has(s) || serials.includes(s))) {
    cur.delivery = { date: b.date, note: cur.loads.map((l) => l.dispatchNo).filter(Boolean).join(", "), by: req.user.username };
    cur.finishedAt = new Date().toISOString();
  }
  t.progress = cur;
  db.save();
  res.json(payload(state, req.user));
});
router.delete("/tenders/:id/loads/:load", adminOnly, (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t?.progress?.loads?.some((l) => l.id === Number(req.params.load))) return res.status(404).json({ error: "Load not found" });
  t.progress.loads = t.progress.loads.filter((l) => l.id !== Number(req.params.load));
  if (t.progress.delivery) { t.progress.delivery = null; t.progress.finishedAt = null; } // no longer fully delivered
  db.save();
  res.json(payload(state, req.user));
});

// ---- site progress record (2026-12-06): the site enters poles produced, material used, labour and petty cash TO DATE at any
// stage of the tender. It is kept apart from costing (tender.siteProgress) and only feeds the % completion report. ----
router.post("/tenders/:id/site-progress", (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  if (!auth.canSite(req.user, t.siteId)) return noSite(res);
  const bad = (m) => res.status(400).json({ error: m });
  const b = req.body || {}, today = pg.todayStr();
  const asAt = pg.isDate(b.asAt) ? b.asAt : today;
  if (asAt > today) return bad("The date cannot be in the future");
  const produced = b.produced === "" || b.produced == null ? 0 : Number(b.produced);
  if (!Number.isInteger(produced) || produced < 0 || produced > t.qty) return bad(`Poles produced must be a whole number from 0 to ${t.qty}`);
  const clean = (values, valid) => {
    const out = {};
    for (const [k, raw] of Object.entries(values || {})) {
      if (raw === "" || raw == null) continue;
      const n = Number(raw);
      if (!valid(k) || !Number.isFinite(n) || n < 0) return null;
      out[k] = n;
    }
    return out;
  };
  const material = clean(b.material, (k) => k === "concrete_m3" || state.materials.some((m) => m.id === k));
  const labor = clean(b.labor, (k) => te.LABOR_KEYS.includes(k));
  const pettyCash = clean(b.pettyCash, (k) => k === "total");
  if (!material || !labor || !pettyCash) return bad("Amounts must be valid numbers (0 or more)");
  t.siteProgress = { asAt, produced, material, labor, pettyCash, note: String(b.note || "").trim().slice(0, 300), savedBy: req.user.username, savedOn: today };
  t.siteProgressLog = [...(t.siteProgressLog || []), { asAt, produced, by: req.user.username, on: new Date().toISOString() }].slice(-60);
  db.save();
  res.json(payload(state, req.user));
});

// The % completion report: the budget for the poles produced so far against what the site recorded (material, labour, petty cash).
router.get("/tenders/:id/site-report", (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  if (!auth.canSite(req.user, t.siteId)) return noSite(res);
  const sp = t.siteProgress;
  if (!sp) return res.status(400).json({ error: "Save the site record first (poles produced, material, labour, petty cash)" });
  if (!(sp.produced > 0)) return res.status(400).json({ error: "Enter the poles produced first" });
  const entries = []; let n = 0;
  const add = (type, obj) => { for (const [key, amount] of Object.entries(obj || {})) if (amount > 0) entries.push({ id: ++n, tenderId: t.id, type, key, amount, date: sp.asAt, note: "", createdAt: sp.asAt }); };
  add("material", sp.material); add("labor", sp.labor); add("pettyCash", sp.pettyCash);
  // a copy of the data: the stored tender and its real results are not touched
  const copy = { ...state, tenders: state.tenders.map((x) => (x.id === t.id ? { ...x, polesProduced: sp.produced, completedAt: undefined } : x)), tenderEntries: state.tenderEntries.filter((e) => e.tenderId !== t.id).concat(entries) };
  const c = te.tendersWithComputed(copy).find((x) => x.id === t.id);
  delete c.allocation;
  // the petty cash budget is one amount per tender: in this report it is taken in proportion to the % completion
  const f = sp.produced / Math.max(1, t.qty);
  for (const sec of c.comparison.sections) if (sec.key === "petty") { if (sec.budget != null) sec.budget *= f; for (const l of sec.lines) if (l.budget != null) l.budget *= f; }
  res.json({
    tender: { ...c, progressInfo: { asAt: sp.asAt, produced: sp.produced, qty: t.qty, pct: (sp.produced / Math.max(1, t.qty)) * 100, by: sp.savedBy, note: sp.note || "" } },
    reference: { sites: state.sites, products: state.products, materials: state.materials },
    conversions: state.materialUomConversions || {},
  });
});

// Data for the three PDF reports.
//   daily      : status of every site at the end of ?date= (production, ongoing tenders, completed-undelivered stock)
//   evaluation : tender-wise progress evaluation at ?date=
//   comparison : site-wise comparison for ?from= .. ?to=
router.get("/report", adminOnly, (req, res) => {
  const state = db.load();
  const today = pg.todayStr();
  const date = pg.isDate(req.query.date) ? req.query.date : today;
  const from = pg.isDate(req.query.from) ? req.query.from : null;
  const to = pg.isDate(req.query.to) ? req.query.to : today;
  const st = pg.stateAt(state, date);
  const dow = new Date(date + "T00:00:00Z").getUTCDay();
  const reasonName = (l) => (l.reason === "other" ? `Other: ${l.reasonNote}` : (pg.REASONS.find((r) => r.id === l.reason) || {}).label || "");
  // the day a tender is considered to have started: its site assign date / typed casting start, else the day it was entered
  const startOf = (t) => [t.siteAssignDate, t.castStart, (t.createdAt || "").slice(0, 10)].filter(pg.isDate).sort()[0] || date;
  const allSum = st.tenders.map((t) => ({ t, s: pg.summarize(st, t, date) }));
  const daily = state.sites.map((site) => {
    const logs = (st.dailyLogs || []).filter((l) => !l.opening && l.siteId === site.id && l.date === date);
    const prodToday = logs.some((l) => l.status === "production");
    const miss = pg.siteMissing(st, site.id, date);
    return {
      siteId: site.id, siteName: site.name,
      sunday: dow === 0, nonWorking: dow === 0 && !prodToday, logged: logs.length > 0,
      logs: logs.map((l) => { const t = st.tenders.find((x) => x.id === l.tenderId); return { tenderNumber: t ? t.tenderNumber : "-", status: l.status, poles: (l.serials || []).length, serials: l.serials || [], reason: l.status === "none" ? reasonName(l) : "" }; }),
      polesToday: logs.reduce((a, l) => a + (l.serials || []).length, 0),
      missingLogs: miss.dates.length, missingDates: miss.dates.slice(-10),
      ongoing: allSum.filter(({ t, s }) => t.siteId === site.id && s.ongoing && startOf(t) <= date).map(({ s }) => s),
      stock: allSum.filter(({ t, s }) => t.siteId === site.id && s.castingDone && !s.progress.delivery).map(({ s }) => s),
    };
  });
  const evaluation = allSum.map(({ t, s }) => {
    const logs = (st.dailyLogs || []).filter((l) => !l.opening && l.tenderId === t.id);
    const none = logs.filter((l) => l.status === "none");
    const reasons = {}; for (const l of none) reasons[l.reason] = (reasons[l.reason] || 0) + 1;
    return { ...s, noProductionDays: none.length, reasons, reasonNames: Object.fromEntries(Object.keys(reasons).map((k) => [k, (pg.REASONS.find((r) => r.id === k) || {}).label || k])) };
  });
  res.json({ date, from, to, daily, evaluation, comparison: pg.analytics(state, today, from, to).sites, reasons: pg.REASONS, cube: pg.CUBE });
});

// Add or replace the log of one tender (or "no tender") on one day at one site.
router.post("/logs", (req, res) => {
  const state = db.load();
  state.dailyLogs = state.dailyLogs || [];
  const b = req.body || {};
  const site = state.sites.find((s) => s.id === b.siteId);
  if (!site) return res.status(400).json({ error: "Select the site" });
  if (!auth.canSite(req.user, site.id)) return noSite(res);
  if (!pg.isDate(b.date)) return res.status(400).json({ error: "Pick a valid date" });
  if (b.date > pg.todayStr()) return res.status(400).json({ error: "The date cannot be in the future" });
  if (b.status !== "production" && b.status !== "none") return res.status(400).json({ error: "Select the production status" });
  const tenderId = b.tenderId ? Number(b.tenderId) : null;
  const tender = tenderId ? state.tenders.find((t) => t.id === tenderId) : null;
  if (tenderId && (!tender || tender.siteId !== site.id)) return res.status(400).json({ error: "That tender is not at this site" });
  const log = { siteId: site.id, date: b.date, tenderId: tender ? tender.id : null, status: b.status, reason: null, reasonNote: "", serials: [] };
  if (b.status === "production") {
    if (!tender) return res.status(400).json({ error: "Select the tender being cast" });
    const range = new Set(pg.serialRange(tender));
    const serials = [...new Set((b.serials || []).map(Number))].sort((a, c) => a - c);
    if (!serials.length) return res.status(400).json({ error: "Select the serial numbers of the poles planned to be cast" });
    if (serials.some((s) => !range.has(s))) return res.status(400).json({ error: "A serial number is outside the tender's range" });
    // a serial can be cast only once
    const other = new Set();
    for (const l of pg.prodLogs(state, tender.id)) if (!(!l.opening && l.siteId === site.id && l.date === b.date && l.tenderId === tender.id)) for (const s of l.serials) other.add(s);
    const dup = serials.filter((s) => other.has(s));
    if (dup.length) return res.status(400).json({ error: `Serial ${dup.slice(0, 5).join(", ")} is already logged as cast on another day` });
    log.serials = serials;
    const bad = bedLib.checkPlacements(state, tender, serials, b.placements, { siteId: site.id, date: b.date, tenderId: tender.id });
    if (bad) return res.status(400).json({ error: bad });
    if ((state.beds || []).some((x) => x.siteId === site.id && x.lines.length)) {
      const m = new Map((b.placements || []).map((p) => [Number(p.serial), p]));
      log.placements = serials.map((sr) => { const p = m.get(sr); return { serial: sr, bedId: Number(p.bedId), line: String(p.line), slot: Number(p.slot) }; });
    }
  } else {
    if (!pg.REASONS.some((r) => r.id === b.reason)) return res.status(400).json({ error: "Select the reason for no production" });
    log.reason = b.reason;
    if (b.reason === "other") {
      log.reasonNote = String(b.reasonNote || "").trim();
      if (!log.reasonNote) return res.status(400).json({ error: "Type the reason" });
    }
  }
  // one log per site + day + tender: saving again replaces it. A day with production cannot also be a "no production" day for the same tender.
  const isSame = (l) => !l.opening && l.siteId === log.siteId && l.date === log.date && l.tenderId === log.tenderId;
  const old = state.dailyLogs.find(isSame);
  if (old && req.user.role !== "admin") return res.status(403).json({ error: "This day is already saved. Ask the Admin to remove it, then enter it again." });
  log.id = old ? old.id : db.nextId(state.dailyLogs);
  log.createdAt = new Date().toISOString();
  log.enteredBy = req.user.username;
  state.dailyLogs = state.dailyLogs.filter((l) => !isSame(l));
  state.dailyLogs.push(log);
  bedLib.pruneReleases(state);
  db.save();
  res.json(payload(state, req.user));
});

router.delete("/logs/:id", (req, res) => {
  const state = db.load();
  const log = (state.dailyLogs || []).find((l) => l.id === Number(req.params.id));
  if (!log) return res.status(404).json({ error: "Log not found" });
  if (!auth.canSite(req.user, log.siteId)) return noSite(res);
  if (req.user.role !== "admin") return res.status(403).json({ error: "Only the Admin can remove a saved log" });
  state.dailyLogs = state.dailyLogs.filter((l) => l.id !== log.id);
  bedLib.pruneReleases(state);
  db.save();
  res.json(payload(state, req.user));
});

// ---- beds ----
// Change a bed's inner length, number of lines (A, B, C ...) and slots per pole type.
router.put("/beds/:id", adminOnly, (req, res) => {
  const state = db.load();
  const bed = (state.beds || []).find((x) => x.id === Number(req.params.id));
  if (!bed) return res.status(404).json({ error: "Bed not found" });
  const b = req.body || {};
  if (b.length !== undefined) { const v = Number(b.length); if (!(v > 0)) return res.status(400).json({ error: "Enter the bed's inner length in metres" }); bed.length = v; }
  if (b.lineCount !== undefined) {
    const n = Math.round(Number(b.lineCount));
    if (!(n >= 0 && n <= 26)) return res.status(400).json({ error: "Number of lines must be between 0 and 26" });
    const stand = bedLib.standing(state).filter((p) => p.bedId === bed.id);
    const lines = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    if (stand.some((p) => !lines.includes(p.line))) return res.status(400).json({ error: "A line that still holds poles cannot be removed. Release it first." });
    bed.lines = lines;
  }
  if (b.slots) {
    for (const p of bedLib.ORDER) if (p in b.slots) {
      const v = b.slots[p] === "" || b.slots[p] == null ? null : Math.round(Number(b.slots[p]));
      if (v != null && !(v >= 1 && v <= 30)) return res.status(400).json({ error: "Slots must be between 1 and 30 (leave empty if the pole type cannot be cast on this bed)" });
      bed.slots[p] = v;
    }
  }
  db.save();
  res.json(payload(state, req.user));
});
// ---- line release: 1) the Level-2 Engineer approves, 2) the site marks the line physically released ----
const lineOf = (state, bedId, line) => {
  const bed = bedLib.yard(state, pg.todayStr()).beds.find((x) => x.id === Number(bedId));
  const l = bed?.lines.find((x) => x.ref === line);
  return l ? { bed, l } : null;
};
router.post("/beds/approve", approver, (req, res) => {
  const state = db.load();
  const b = req.body || {};
  const f = lineOf(state, b.bedId, b.line);
  if (!f || !f.l.poles.length) return res.status(400).json({ error: "This line has no poles to approve" });
  const { bed, l } = f;
  const ready = l.status === "ready";
  const comment = String(b.comment || "").trim();
  if (!ready && !comment) return res.status(400).json({ error: "This line does not meet the requirement. Type your comment to approve it on your judgement." });
  const names = (list) => list.map((p) => (p.serial < 0 ? `slot ${p.slot}` : p.serial)).join(", ");
  const young = l.poles.filter((p) => !p.matured && p.strength !== "achieved"), failed = l.poles.filter((p) => p.strength === "failed"), pending = l.poles.filter((p) => p.matured && p.strength === "pending");
  const missing = [young.length && `under 28 days: ${names(young)}`, failed.length && `strength failed: ${names(failed)}`, pending.length && `test pending: ${names(pending)}`].filter(Boolean).join("; ");
  state.lineApprovals = (state.lineApprovals || []).filter((a) => !(a.bedId === bed.id && a.line === l.ref));
  state.lineApprovals.push({ id: db.nextId(state.lineApprovals), siteId: bed.siteId, bedId: bed.id, bedRef: bed.ref, line: l.ref, approvedBy: req.user.username, date: pg.todayStr(), comment, override: !ready, missing: ready ? "" : missing, keys: l.poles.map(bedLib.akey), failed: failed.map(bedLib.akey) });
  db.save();
  res.json(payload(state, req.user));
});
router.delete("/beds/approve/:id", approver, (req, res) => {
  const state = db.load();
  state.lineApprovals = (state.lineApprovals || []).filter((a) => a.id !== Number(req.params.id));
  db.save();
  res.json(payload(state, req.user));
});
router.post("/beds/release", (req, res) => {
  if (req.user.role === "level2") return res.status(403).json({ error: "The Engineer only approves. The site user marks the line released." });
  const state = db.load();
  const b = req.body || {};
  const f = lineOf(state, b.bedId, b.line);
  if (!f) return res.status(400).json({ error: "Choose a bed and line" });
  const { bed, l } = f;
  if (!auth.canSite(req.user, bed.siteId)) return noSite(res);
  const a = l.approval;
  if (!a) return res.status(400).json({ error: "This line cannot be released: it has no release authority from the Engineer or Admin" });
  if (!pg.isDate(b.date) || b.date > pg.todayStr()) return res.status(400).json({ error: "Pick the release date (not in the future)" });
  if (b.date < a.date) return res.status(400).json({ error: `The release date cannot be before the approval date (${a.date})` });
  state.bedReleases = state.bedReleases || [];
  state.bedReleases.push({ id: db.nextId(state.bedReleases), siteId: bed.siteId, bedId: bed.id, bedRef: bed.ref, line: l.ref, date: b.date, approvedBy: a.approvedBy, approvedOn: a.date, releasedBy: req.user.username, override: a.override, warning: a.override ? `Approved on judgement (${a.missing}): ${a.comment}` : "", note: [a.override ? "" : a.comment, String(b.note || "")].filter(Boolean).join(" · "), poles: l.poles.map((p) => ({ logId: p.logId, tenderId: p.tenderId, tenderNumber: p.tenderNumber, serial: p.serial, slot: p.slot, castDate: p.castDate })), createdAt: new Date().toISOString() });
  state.lineApprovals = state.lineApprovals.filter((x) => x.id !== a.id);
  db.save();
  res.json(payload(state, req.user));
});
// Undo a release (only while the line is still empty).
router.delete("/beds/releases/:id", adminOnly, (req, res) => {
  const state = db.load();
  const r = (state.bedReleases || []).find((x) => x.id === Number(req.params.id));
  if (!r) return res.status(404).json({ error: "Release not found" });
  if (r.reset && req.user.role !== "admin") return res.status(403).json({ error: "Only the Admin can undo a yard reset" });
  if (r.poles.some((p) => { const pr = state.tenders.find((t) => t.id === p.tenderId)?.progress; return pr?.delivery || (pr?.loads || []).length; })) return res.status(400).json({ error: "Poles of this tender are already loaded or delivered, so the release cannot be undone." });
  if (bedLib.standing(state).some((p) => p.bedId === r.bedId && p.line === r.line)) return res.status(400).json({ error: "The line has been used again, so this release cannot be undone." });
  state.bedReleases = state.bedReleases.filter((x) => x.id !== r.id);
  db.save();
  res.json(payload(state, req.user));
});
// Take a pole that is not linked to any tender out of the pole stack (Admin).
router.post("/stack/remove", adminOnly, (req, res) => {
  const state = db.load();
  const r = (state.bedReleases || []).find((x) => x.id === Number(req.body?.releaseId));
  const p = r?.poles.find((x) => x.serial === Number(req.body?.serial) && !x.tenderId);
  if (!p) return res.status(404).json({ error: "Pole not found" });
  p.gone = true;
  db.save();
  res.json(payload(state, req.user));
});

// ---- setting the yard to the actual position (Admin) ----
// Empty a line, a bed or a whole site. The daily logs of the poles cleared are removed. With clearLogs
// for a whole site, that site's logs, releases and cube results are deleted after a backup.
router.post("/beds/reset", adminOnly, (req, res) => {
  const state = db.load();
  const b = req.body || {};
  if (!state.sites.some((s) => s.id === b.siteId)) return res.status(400).json({ error: "Select the site" });
  const bedId = b.bedId ? Number(b.bedId) : null;
  let backupFile = null;
  if (b.clearLogs && !bedId) {
    const tenders = state.tenders.filter((t) => t.siteId === b.siteId);
    backupFile = writeBackup(`yard-${b.siteId}`, { dailyLogs: (state.dailyLogs || []).filter((l) => l.siteId === b.siteId), bedReleases: (state.bedReleases || []).filter((r) => r.siteId === b.siteId), cubes: tenders.map((t) => ({ tenderId: t.id, cubes: t.progress?.cubes || [], cubeTests: t.progress?.cubeTests || [] })) });
    state.dailyLogs = (state.dailyLogs || []).filter((l) => l.siteId !== b.siteId);
    state.bedReleases = (state.bedReleases || []).filter((r) => r.siteId !== b.siteId);
    state.lineApprovals = (state.lineApprovals || []).filter((a) => a.siteId !== b.siteId);
    for (const t of tenders) if (t.progress) { t.progress.cubes = []; t.progress.cubeTests = []; }
  } else {
    const hit = bedLib.standing(state).filter((p) => { const bed = state.beds.find((x) => x.id === p.bedId); return bed && bed.siteId === b.siteId && (!bedId || p.bedId === bedId) && (!b.line || p.line === b.line); });
    if (!hit.length) return res.status(400).json({ error: "There are no poles to clear there" });
    // Clearing is how a wrong entry is corrected: blocked (opening) poles are removed, and the whole daily log
    // of every logged pole is removed so the site can enter that day again. A backup is written first.
    for (const p of hit.filter((x) => x.opening)) removeFromLog(state, p.logId, p.serial);
    const ids = new Set(hit.filter((x) => !x.opening).map((p) => p.logId));
    if (ids.size) {
      backupFile = writeBackup(`yard-${b.siteId}`, { dailyLogs: state.dailyLogs.filter((l) => ids.has(l.id)), bedReleases: (state.bedReleases || []).filter((r) => r.poles.some((p) => ids.has(p.logId))) });
      state.dailyLogs = state.dailyLogs.filter((l) => !ids.has(l.id));
    }
    bedLib.pruneReleases(state);
  }
  db.save();
  res.json({ ...payload(state, req.user), backupFile });
});
function removeFromLog(state, logId, serial) {
  const l = state.dailyLogs.find((x) => x.id === logId);
  if (!l) return;
  l.serials = l.serials.filter((s) => s !== serial);
  l.placements = (l.placements || []).filter((p) => p.serial !== serial);
  if (!l.serials.length) state.dailyLogs = state.dailyLogs.filter((x) => x.id !== logId);
}
// Mark poles that are physically in a line: { bedId, line, slot, count, castDate, tenderId, serial }
// or, for a pole whose tender is not in the system: { ..., productId, label, strength }.
router.post("/beds/mark", adminOnly, (req, res) => {
  const state = db.load();
  const b = req.body || {};
  const bed = (state.beds || []).find((x) => x.id === Number(b.bedId));
  if (!bed || !bed.lines.includes(b.line)) return res.status(400).json({ error: "Choose a bed and line" });
  const tender = b.tenderId ? state.tenders.find((t) => t.id === Number(b.tenderId)) : null;
  if (b.tenderId && (!tender || tender.siteId !== bed.siteId)) return res.status(400).json({ error: "That tender is not at this site" });
  const productId = tender ? tender.productId : b.productId;
  const n = bed.slots[productId];
  if (n == null) return res.status(400).json({ error: "This pole type cannot be cast on this bed" });
  const count = Math.max(1, Math.round(Number(b.count) || 1));
  const before = JSON.stringify([state.dailyLogs || [], state.bedReleases || []]);
  const fail = (m) => { [state.dailyLogs, state.bedReleases] = JSON.parse(before); return res.status(400).json({ error: m }); };
  state.dailyLogs = state.dailyLogs || [];
  let slot = Number(b.slot), serial = Number(b.serial);
  for (let i = 0; i < count; i++, slot++, serial++) {
    const here = bedLib.standing(state).filter((p) => p.bedId === bed.id && p.line === b.line);
    while (here.some((p) => p.slot === slot)) slot++;
    if (!Number.isInteger(slot) || slot < 1 || slot > n) return fail(`Line ${b.line} has only ${n} slots for this pole type - not enough free slots`);
    if (here.some((p) => p.productId !== productId)) return fail("This line holds another pole type");
    if (bedLib.approvedLine(state, bed.id, b.line)) return fail("This line is approved for release - release it or ask the Engineer to cancel the approval");
    const place = { bedId: bed.id, line: b.line, slot };
    let sr, existing = null;
    if (tender) {
      sr = serial;
      if (!pg.serialRange(tender).includes(sr)) return fail(`Serial ${sr} is outside the tender's range`);
      const at = bedLib.standing(state).find((p) => p.tenderId === tender.id && p.serial === sr);
      if (at) return fail(`Serial ${sr} is already standing in a bed`);
      existing = pg.prodLogs(state, tender.id).find((l) => l.serials.includes(sr)) || null;
    } else {
      sr = Math.min(0, ...state.dailyLogs.flatMap((l) => l.serials || [])) - 1;
    }
    if (existing) { // already logged as cast: just say where it stands now
      existing.placements = [...(existing.placements || []).filter((p) => p.serial !== sr), { serial: sr, ...place }];
      state.bedReleases = (state.bedReleases || []).map((r) => ({ ...r, poles: r.poles.filter((p) => !(p.logId === existing.id && p.serial === sr)) })).filter((r) => r.poles.length);
      continue;
    }
    if (!pg.isDate(b.castDate) || b.castDate > pg.todayStr()) return fail("Enter the casting date (not in the future)");
    const label = String(b.label || "").trim(), strength = ["achieved", "failed"].includes(b.strength) ? b.strength : "pending";
    let log = tender && state.dailyLogs.find((l) => l.opening && l.tenderId === tender.id && l.date === b.castDate);
    if (!log) {
      log = { id: db.nextId(state.dailyLogs), opening: true, siteId: bed.siteId, date: b.castDate, tenderId: tender ? tender.id : null, status: "production", reason: null, reasonNote: "", serials: [], placements: [], enteredBy: req.user.username, createdAt: new Date().toISOString(), ...(tender ? {} : { productId, label: label || "Not in system", strength }) };
      state.dailyLogs.push(log);
    }
    log.serials = [...log.serials, sr].sort((x, y) => x - y);
    log.placements.push({ serial: sr, ...place });
  }
  db.save();
  res.json(payload(state, req.user));
});
// Correct one pole in the yard: remove it, or (pole not in the system) set its strength.
router.post("/beds/pole", adminOnly, (req, res) => {
  const state = db.load();
  const b = req.body || {};
  const p = bedLib.standing(state).find((x) => x.logId === Number(b.logId) && x.serial === Number(b.serial));
  if (!p) return res.status(404).json({ error: "Pole not found in the yard" });
  const log = state.dailyLogs.find((l) => l.id === p.logId);
  if (b.action === "strength") {
    if (p.tenderId) return res.status(400).json({ error: "Enter cube results for this pole in Test Results" });
    log.strength = ["achieved", "failed"].includes(b.strength) ? b.strength : "pending";
  } else if (p.opening) removeFromLog(state, p.logId, p.serial);
  else log.placements = log.placements.filter((x) => x.serial !== p.serial); // keep the production record, clear its place
  db.save();
  res.json(payload(state, req.user));
});

// Full backup of one tender (everything stored about it) - used before removing a finished tender.
function backupOf(state, t) {
  let computed = null;
  try { computed = require("../lib/tenderEngine").tendersWithComputed(state).find((x) => x.id === t.id) || null; } catch (e) { computed = null; }
  return {
    backupOf: "tender", createdAt: new Date().toISOString(), tender: t, computed,
    tenderEntries: (state.tenderEntries || []).filter((e) => e.tenderId === t.id),
    dailyLogs: (state.dailyLogs || []).filter((l) => l.tenderId === t.id),
    progressSummary: pg.summarize(state, t),
  };
}
router.get("/tenders/:id/backup", adminOnly, (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  res.json(backupOf(state, t));
});
// Remove a FINISHED tender from the system. A backup file is always written first (server/backups/).
router.post("/tenders/:id/remove", adminOnly, (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  if (!(t.progress && t.progress.finishedAt)) return res.status(400).json({ error: "Only a finished tender can be removed. Mark it finished first." });
  const fs = require("fs"), path = require("path");
  const dir = require("../lib/paths").backups;
  fs.mkdirSync(dir, { recursive: true });
  const name = `tender-${String(t.tenderNumber).replace(/[^A-Za-z0-9_-]+/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`;
  fs.writeFileSync(path.join(dir, name), JSON.stringify(backupOf(state, t), null, 2));
  state.tenders = state.tenders.filter((x) => x.id !== t.id);
  state.tenderEntries = (state.tenderEntries || []).filter((e) => e.tenderId !== t.id);
  state.dailyLogs = (state.dailyLogs || []).filter((l) => l.tenderId !== t.id);
  state.testFiles = (state.testFiles || []).filter((x) => x.tenderId !== t.id);
  bedLib.pruneReleases(state);
  db.save();
  res.json({ ...payload(state, req.user), backupFile: `server/backups/${name}` });
});

// Testing / delivery facts of a tender.
router.put("/tenders/:id", (req, res) => {
  const state = db.load();
  const t = state.tenders.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: "Tender not found" });
  const b = req.body || {};
  if (!auth.canSite(req.user, t.siteId)) return noSite(res);
  const role = req.user.role, deny = (m) => res.status(403).json({ error: m });
  if ((b.internalTests !== undefined || b.externalTest !== undefined) && role !== "level2") return deny("Only the Engineer (Level-2) records internal and external tests");
  if (b.delivery && role === "level2") return deny("Delivery is marked by the site user (or Admin)");
  if ((b.rejected !== undefined || b.finish !== undefined || b.testPoleSerial !== undefined) && role !== "admin") return deny("Only the Admin can record rejections");
  if (b.delivery === null && role !== "admin") return deny("Only the Admin can undo a delivery");
  const cur = { cubes: [], ...pg.emptyProgress(), ...(t.progress || {}) };
  const sum = pg.summarize(state, t);
  const range = new Set(pg.serialRange(t));
  const res400 = (m) => res.status(400).json({ error: m });
  const castOn = new Map();
  for (const l of pg.prodLogs(state, t.id)) for (const sr of l.serials) castOn.set(sr, l.date);
  const today = pg.todayStr();
  if (b.internalTests !== undefined) {
    const rows = [];
    for (const r of b.internalTests || []) {
      const serial = Number(r.serial);
      const was = (cur.internalTests || []).find((x) => x.serial === serial && x.date === r.date);
      if (!castOn.has(serial) && was) { rows.push(was); continue; } // its log was removed for correction - keep the test
      if (!castOn.has(serial)) return res400("Select the pole that was tested (it must be cast)");
      if (!pg.isDate(r.date) || r.date > today || r.date < castOn.get(serial)) return res400("Pick a test date between the casting date and today");
      const note = String(r.note || "").trim();
      if (!note) return res400("Type your comment for the internal test");
      rows.push({ date: r.date, serial, result: r.result === "fail" ? "fail" : "pass", strength: String(r.strength || "").trim(), note, by: r.by || req.user.username });
    }
    cur.internalTests = rows;
  }
  if (b.externalTest !== undefined) {
    if (cur.delivery) return res400("The tender is already delivered");
    if (b.externalTest === null) { cur.externalTest = null; cur.testPoleSerial = null; }
    else {
      const x = b.externalTest, serial = Number(x.serial);
      if (!sum.castingDone) return res400("External test is possible only after all poles are cast");
      if (today < sum.maturityDate) return res400(`External test is possible from ${sum.maturityDate}, when the last pole is 28 days old`);
      if (!pg.isDate(x.date) || x.date > today || x.date < sum.maturityDate) return res400(`Pick a test date from ${sum.maturityDate} to today`);
      if (!castOn.has(serial)) return res400("Select the pole chosen by the client");
      const held = bedLib.standing(state).filter((p) => p.tenderId === t.id);
      if (held.length) return res400(`External test opens when every line is released: ${held.length} pole(s) are still in the beds`);
      const out = new Set((state.bedReleases || []).filter((r) => !r.reset).flatMap((r) => r.poles.filter((p) => p.tenderId === t.id).map((p) => p.serial)));
      const lost = [...castOn.keys()].filter((s) => !out.has(s));
      if (lost.length) return res400(`${lost.length} cast pole(s) are not in the Pole Stack (no release recorded). Ask the Admin to mark their place in the Bed Yard and release them.`);
      cur.externalTest = { date: x.date, serial, result: x.result === "fail" ? "fail" : "pass", strength: String(x.strength || "").trim(), client: String(x.client || "").trim(), note: String(x.note || "").trim(), by: req.user.username };
      cur.testPoleSerial = serial; // the tested pole is not delivered
    }
  }
  if (b.delivery !== undefined) {
    if (b.delivery !== null) return res400("Delivery is recorded vehicle by vehicle (Pole Stack > Load vehicles)");
    cur.delivery = null; cur.finishedAt = null; cur.loads = [];
  }
  if (b.rejected !== undefined) {
    if (!cur.delivery && (b.rejected || []).length) return res400("Rejected poles can be recorded only after delivery");
    const rows = [];
    for (const r of b.rejected || []) {
      if (!range.has(Number(r.serial))) return res400("Rejected serial is outside the tender's range");
      rows.push({ serial: Number(r.serial), date: pg.isDate(r.date) ? r.date : pg.todayStr(), reason: String(r.reason || "") });
    }
    if (new Set(rows.map((r) => r.serial)).size !== rows.length) return res400("A serial is listed twice");
    cur.rejected = rows;
  }
  // One cube result = one casting date: it applies to every pole of this tender cast that day.
  if (b.addCubeTest) {
    const x = b.addCubeTest, mpa = Number(x.mpa);
    if (![...castOn.values()].includes(x.castDate)) return res400("Select a casting date that has poles");
    if (x.mpa === "" || x.mpa == null || !(mpa > 0 && mpa < 200)) return res400("Type the strength in N/mm2");
    if (!pg.isDate(x.date) || x.date > today || x.date < x.castDate) return res400("Pick a test date between the casting date and today");
    const list = cur.cubeTests || [];
    cur.cubeTests = [...list, { id: db.nextId(list), castDate: x.castDate, date: x.date, mpa, by: req.user.username }];
  }
  if (Array.isArray(b.removeCubeTests)) {
    const gone = new Set(b.removeCubeTests.map(String));
    cur.cubeTests = (cur.cubeTests || []).filter((c) => !gone.has(`d:${c.id}`));
    cur.cubes = (cur.cubes || []).filter((c) => !gone.has(`p:${c.serial}:${c.age}`));
  }
  if (b.finish === true) { if (!cur.delivery) return res400("Deliver the poles before marking the tender finished"); cur.finishedAt = new Date().toISOString(); }
  if (b.finish === false) cur.finishedAt = null;
  if (b.testPoleSerial !== undefined) cur.testPoleSerial = b.testPoleSerial === "" || b.testPoleSerial == null ? null : (range.has(Number(b.testPoleSerial)) ? Number(b.testPoleSerial) : cur.testPoleSerial);
  t.progress = cur;
  db.save();
  res.json(payload(state, req.user));
});

module.exports = router;
