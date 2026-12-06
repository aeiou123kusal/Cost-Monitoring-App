// Records left behind by a removed tender must never attach to a newer tender that got the same id
// (a new tender would then show casting, pending tests and missing logs before it has started).
// A record belongs to a tender only if the tender exists, is at the same site and is not newer than the record.
// Others are kept, but their tender id is set to a negative number so they match no tender.
function detachOrphans(state) {
  const byId = new Map((state.tenders || []).map((t) => [t.id, t]));
  let changed = 0;
  const check = (rec, siteId, madeAt) => {
    if (!(rec.tenderId > 0)) return;
    const t = byId.get(rec.tenderId);
    if (t && (!siteId || t.siteId === siteId) && !(madeAt && t.createdAt && madeAt < t.createdAt)) return;
    rec.removedTenderId = rec.tenderId;
    rec.tenderId = -(1000000 + (state.orphanSeq = (state.orphanSeq || 0) + 1));
    changed++;
  };
  for (const l of state.dailyLogs || []) check(l, l.siteId, l.createdAt);
  for (const r of state.bedReleases || []) for (const p of r.poles || []) check(p, r.siteId, r.createdAt);
  for (const f of state.testFiles || []) check(f, f.siteId, null);
  return changed;
}
module.exports = { detachOrphans };
