// Beds, lines and slots (2026-12-02). A bed has lettered lines; a line holds a number of poles in a row
// (slots) that depends on the pole type. Poles are placed as Bed - Line - Slot when production is logged.
// A line stays "filled" until it is released (all its poles 28 days old + approver name and date).
const pg = require("./progress");

const ORDER = ["9m_500kg", "11m_350kg", "11m_500kg", "11m_850kg", "13m_500kg", "13m_850kg"];
const letters = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
// [site, bed, inner length (m), lines, slots per pole type in ORDER (null = not castable)]
const SEED_ROWS = [
  ["godagama", "Bed-1", 47.25, 7, [5, 4, 4, 4, null, null]],
  ["godagama", "Bed-2", 59.5, 6, [6, 5, 5, 5, 4, 4]],
  ["godagama", "Bed-3", 69.5, 4, [7, 6, 6, 6, 5, 5]],
  ["godagama", "Bed-4", 47.9, 7, [5, 4, 4, 4, 3, 3]],
  ["godagama", "Bed-5", 68.8, 0, [7, 6, 6, 6, null, null]], // number of lines not known yet ("??") - set it on the Bed Yard setup table
  ["kanabandi_ara", "Bed-1", 70, 8, [8, 6, 6, 6, 5, null]],
  ["kanabandi_ara", "Bed-2", 80, 8, [8, 6, 6, 6, 5, null]],
  ["embilipitiya", "Bed-1", 79, 6, [8, 6, 6, 6, 5, 5]],
  ["embilipitiya", "Bed-2", 80, 6, [8, 6, 6, 6, 5, 5]],
  ["embilipitiya", "Bed-3", 80, 6, [8, 7, 7, 7, 6, 6]],
  ["batatha", "Bed-1A", 65, 10, [7, 5, 5, null, null, null]],
  ["batatha", "Bed-2A", 75, 10, [7, 6, 6, null, null, null]],
  ["batatha", "Bed-1", 85, 10, [8, 7, 7, null, null, null]],
  ["batatha", "Bed-2", 72, 12, [7, 6, 6, null, null, null]],
  ["batatha", "Bed-3", 75, 6, [7, 6, 6, null, null, null]],
  ["balangoda", "Bed-1", 70, 10, [7, 6, 6, 6, 5, 5]],
  ["balangoda", "Bed-2", 80, 10, [8, 7, 7, 7, 6, 6]],
];
function seedBeds() {
  return SEED_ROWS.map(([siteId, ref, length, n, sl], i) => ({
    id: i + 1, siteId, ref, length, lines: letters(n),
    slots: Object.fromEntries(ORDER.map((p, k) => [p, sl[k]])),
  }));
}

// pole length in metres from the product id ("11m_350kg" -> 11)
const poleLength = (productId) => { const m = /^(\d+(?:\.\d+)?)m/i.exec(String(productId || "")); return m ? Number(m[1]) : null; };
const key = (bedId, line, slot) => `${bedId}|${line}|${slot}`;
const pkey = (tenderId, serial) => `${tenderId}:${serial}`;

// A pole is identified by the log it was entered in + its serial.
const rkey = (logId, serial) => `${logId}:${serial}`;
const releasedSet = (state) => new Set((state.bedReleases || []).flatMap((r) => r.poles.map((p) => rkey(p.logId, p.serial))));
// every pole that stands in a bed and has not been released yet
function standing(state, ignore = null) {
  const released = releasedSet(state);
  const out = [];
  for (const l of state.dailyLogs || []) {
    if (l.status !== "production" || !l.placements) continue;
    if (ignore && !l.opening && l.siteId === ignore.siteId && l.date === ignore.date && l.tenderId === ignore.tenderId) continue;
    const t = l.tenderId ? state.tenders.find((x) => x.id === l.tenderId) : null;
    for (const p of l.placements) {
      if (released.has(rkey(l.id, p.serial))) continue;
      out.push({ bedId: p.bedId, line: p.line, slot: p.slot, serial: p.serial, logId: l.id, opening: !!l.opening, tenderId: l.tenderId, tenderNumber: t ? t.tenderNumber : l.label || "Not in system", productId: t ? t.productId : l.productId || null, manualStrength: t ? null : l.strength || "pending", castDate: l.date });
    }
  }
  return out;
}
// ---- release approval (Level-2). An approval covers the poles standing in the line when it was given. ----
const akey = (p) => `${p.logId}:${p.serial}:${p.castDate}`;
// The approval still in force for a line, or null. It lapses if a new pole is in the line, if a pole fails
// after the approval, or (normal approval) if the line is no longer ready.
function approvalOf(state, bedId, line, poles, ready) {
  if (!poles.length) return null;
  return (state.lineApprovals || []).find((a) => a.bedId === bedId && a.line === line
    && poles.every((p) => a.keys.includes(akey(p)))
    && poles.every((p) => p.strength !== "failed" || a.failed.includes(akey(p)))
    && (a.override || ready)) || null;
}
// Drop release records of poles that are no longer in any log (log deleted or changed).
function pruneReleases(state) {
  const have = new Set((state.dailyLogs || []).flatMap((l) => (l.serials || []).map((s) => rkey(l.id, s))));
  state.bedReleases = (state.bedReleases || []).map((r) => ({ ...r, poles: r.poles.filter((p) => have.has(rkey(p.logId, p.serial))) })).filter((r) => r.poles.length);
  state.lineApprovals = (state.lineApprovals || []).filter((a) => a.keys.every((k) => have.has(k.split(":").slice(0, 2).join(":"))));
}

// Strength of one pole from its cube results (see lib/progress.js).
function strengthOf(row) {
  return { state: row ? row.strength : "pending" };
}
function yard(state, today) {
  const stand = standing(state);
  const rowsOf = new Map();
  const rowFor = (tenderId, serial) => {
    if (!rowsOf.has(tenderId)) { const t = state.tenders.find((x) => x.id === tenderId); rowsOf.set(tenderId, t ? pg.poleRows(state, t, today) : []); }
    return rowsOf.get(tenderId).find((r) => r.serial === serial);
  };
  const beds = (state.beds || []).map((b) => {
    const lines = b.lines.map((ref) => {
      const poles = stand.filter((p) => p.bedId === b.id && p.line === ref).sort((a, c) => a.slot - c.slot).map((p) => {
        const matureOn = pg.addDays(p.castDate, pg.MATURITY_DAYS);
        const age = Math.max(0, pg.diffDays(p.castDate, today)), matured = today >= matureOn;
        const row = p.tenderId ? rowFor(p.tenderId, p.serial) : null;
        const sg = p.tenderId ? strengthOf(row) : { state: p.manualStrength };
        const testStatus = row ? row.status.label : sg.state === "achieved" ? "Strength achieved (marked by hand)" : sg.state === "failed" ? "Strength FAILED (marked by hand)" : "Testing pending";
        return { ...p, matureOn, due7: pg.addDays(p.castDate, 7), age, matured, strength: sg.state, tests: row ? row.tests : [], testStatus };
      });
      const productId = poles.length ? poles[0].productId : null;
      const slots = productId ? b.slots[productId] : null;
      const readyOn = poles.length ? poles.map((p) => p.matureOn).sort().slice(-1)[0] : null;
      // a pole can go when it has reached 50 N/mm2 (any age) or is 28 days old (failed ones stay marked failed)
      const allOk = poles.length > 0 && poles.every((p) => p.matured || p.strength === "achieved");
      const lacking = poles.filter((p) => p.strength !== "achieved");
      const approval = approvalOf(state, b.id, ref, poles, allOk);
      return {
        ref, approval, productId, slots, poles, readyOn,
        status: !poles.length ? "free" : allOk ? "ready" : "curing",
        lacking: lacking.length, failedCount: poles.filter((p) => p.strength === "failed").length,
        openSlots: slots != null ? slots - poles.length : null,
        curingCount: poles.filter((p) => !p.matured).length, maturedCount: poles.filter((p) => p.matured).length,
      };
    });
    return { ...b, lines, free: lines.filter((l) => l.status === "free").length, filled: lines.filter((l) => l.status !== "free").length, ready: lines.filter((l) => l.status === "ready").length };
  });
  return {
    beds, productNames: Object.fromEntries((state.products || []).map((p) => [p.id, p.name])), poleLengths: Object.fromEntries(ORDER.map((p) => [p, poleLength(p)])),
    releases: (state.bedReleases || []).slice().sort((a, b) => (b.date + b.id).toString().localeCompare((a.date + a.id).toString())).slice(0, 100),
  };
}

function approvedLine(state, bedId, line) {
  const bed = yard(state, pg.todayStr()).beds.find((b) => b.id === bedId);
  return bed?.lines.find((l) => l.ref === line)?.approval || null;
}
// Check the Bed - Line - Slot of the poles of one log. Returns an error text or null.
function checkPlacements(state, tender, serials, placements, ignore) {
  const siteBeds = (state.beds || []).filter((b) => b.siteId === tender.siteId && b.lines.length);
  if (!siteBeds.length) return null; // site has no bed set-up: nothing to check
  const list = placements || [];
  const bySerial = new Map(list.map((p) => [Number(p.serial), p]));
  const miss = serials.filter((s) => !bySerial.has(s));
  if (miss.length) return `Give the bed, line and slot of every pole (missing: serial ${miss.slice(0, 5).join(", ")})`;
  const stand = standing(state, ignore);
  const used = new Map(stand.map((p) => [key(p.bedId, p.line, p.slot), p]));
  const lineType = new Map();
  for (const p of stand) lineType.set(`${p.bedId}|${p.line}`, p.productId);
  const seen = new Set();
  const released = releasedSet(state);
  const mine = ignore && (state.dailyLogs || []).find((l) => !l.opening && l.siteId === ignore.siteId && l.date === ignore.date && l.tenderId === ignore.tenderId);
  for (const s of serials) {
    if (mine && released.has(rkey(mine.id, s))) continue; // already released: its old place is history
    const p = bySerial.get(s);
    const bed = siteBeds.find((b) => b.id === Number(p.bedId));
    if (!bed) return `Serial ${s}: choose a bed of this site`;
    if (!bed.lines.includes(p.line)) return `Serial ${s}: ${bed.ref} has no line ${p.line}`;
    const slots = bed.slots[tender.productId];
    if (slots == null) return `Serial ${s}: ${tender.productName || tender.productId} cannot be cast on ${bed.ref}`;
    const slot = Number(p.slot);
    if (!Number.isInteger(slot) || slot < 1 || slot > slots) return `Serial ${s}: ${bed.ref} Line ${p.line} has only ${slots} slots for this pole type`;
    const k = key(bed.id, p.line, slot);
    if (seen.has(k)) return `Two poles are given the same place: ${bed.ref}, Line ${p.line}, Slot ${slot}`;
    seen.add(k);
    const locked = approvedLine(state, bed.id, p.line);
    if (locked && !(mine && locked.keys.some((x) => x.startsWith(`${mine.id}:${s}:`)))) return `${bed.ref} Line ${p.line} is approved for release - mark it released before casting in it again`;
    const other = used.get(k);
    if (other) return `${bed.ref}, Line ${p.line}, Slot ${slot} is filled by serial ${other.serial} of ${other.tenderNumber} (not released yet)`;
    const lt = lineType.get(`${bed.id}|${p.line}`);
    if (lt && lt !== tender.productId) return `${bed.ref}, Line ${p.line} still holds another pole type - it must be released first`;
  }
  return null;
}

module.exports = { akey, approvedLine, rkey, releasedSet, pruneReleases, strengthOf, ORDER, seedBeds, poleLength, standing, yard, checkPlacements, pkey };
