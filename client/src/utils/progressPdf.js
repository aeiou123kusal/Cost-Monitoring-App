import { newReport } from "./pdf";

// PDF reports of the Tender Progress module (ASCII text only, like the other reports).
const f1 = (v) => (v == null ? "-" : String(Math.round(v * 10) / 10));
const f0 = (v) => (v == null ? "-" : Math.round(v).toLocaleString("en-US"));
const dayName = (d) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(d + "T00:00:00Z").getUTCDay()];

function assessment(t) {
  if (t.castingDone) return "Casting complete";
  if (t.cast === 0) return "Not started";
  if (t.overdue) return "OVERDUE";
  if (t.requiredPerDay != null && t.avgPerDay != null && t.requiredPerDay > t.avgPerDay * 1.15) return "Behind plan";
  return "On track";
}
const cubeText = (c) => (c.poles ? (c.failed + c.low ? `${c.failed + c.low} BELOW LIMIT` : "") + (c.overdue ? `${c.failed + c.low ? ", " : ""}${c.overdue} overdue` : "") || `${c.passed} passed` : "-");

// ---- Daily Site Status Report (any date) ----
export function dailyStatusPdf(rep, siteId) {
  const sites = rep.daily.filter((s) => !siteId || s.siteId === siteId);
  const r = newReport("Daily Site Status Report", null, `${dayName(rep.date)}, ${rep.date}${siteId ? " - " + sites[0]?.siteName : " - all sites"}`);
  r.addSectionTitle("Site summary");
  r.addTable({
    head: [["Site", "Log of the day", "Poles cast", "Ongoing tenders", "Completed, not delivered", "Poles in stock", "Incomplete logs (to date)"]],
    body: sites.map((s) => [
      s.siteName,
      s.nonWorking ? "Sunday - non-working day" : s.logged ? (s.polesToday > 0 ? "Production" : "No production") : "NOT LOGGED (incomplete)",
      String(s.polesToday), String(s.ongoing.length), String(s.stock.length), f0(s.stock.reduce((a, t) => a + t.deliverable, 0)), String(s.missingLogs),
    ]),
    leftAlignCols: [0, 1], dense: true,
  });
  for (const s of sites) {
    r.addSectionTitle(`${s.siteName} - production status on ${rep.date}`);
    r.addTable({
      head: [["Tender", "Status", "Poles cast", "Serial numbers", "Reason for no production"]],
      body: s.logs.length
        ? s.logs.map((l) => [l.tenderNumber, l.status === "production" ? "Production" : "No production", String(l.poles), l.serials.length ? `${l.serials[0]}${l.serials.length > 1 ? " - " + l.serials[l.serials.length - 1] : ""}` : "-", l.reason || "-"])
        : [[s.nonWorking ? "-" : "-", s.nonWorking ? "Sunday - non-working day" : "NOT LOGGED (incomplete log)", "0", "-", "-"]],
      leftAlignCols: [0, 1, 3, 4], dense: true,
    });
    r.addSectionTitle(`${s.siteName} - ongoing tenders`);
    r.addTable({
      head: [["Tender", "Pole", "Serials", "Cast / Qty", "Remaining", "First cast", "Planned days", "Days used", "Days left", "Needed / day", "Avg / day", "Assessment"]],
      body: s.ongoing.length ? s.ongoing.map((t) => [t.tenderNumber, t.productName, `${t.serialFrom}-${t.serialTo}`, `${t.cast} / ${t.qty}`, String(t.remaining), t.firstCast || "-", String(t.plannedDays || "-"), String(t.elapsedDays), t.overdue ? "Overdue" : String(t.remainingDays), f1(t.requiredPerDay), f1(t.avgPerDay), assessment(t)]) : [["No ongoing tender", "", "", "", "", "", "", "", "", "", "", ""]],
      leftAlignCols: [0, 1], dense: true,
    });
    r.addSectionTitle(`${s.siteName} - casting completed, not yet delivered (stock at site)`);
    r.addTable({
      head: [["Tender", "Pole", "Poles cast", "Last pole cast", "Age (days)", "Matures on", "Days to maturity", "Cube tests", "External test", "Poles in stock", "Stage"]],
      body: s.stock.length ? s.stock.map((t) => {
        const age = t.lastCast ? Math.round((Date.parse(rep.date + "T00:00:00Z") - Date.parse(t.lastCast + "T00:00:00Z")) / 86400000) : null;
        const ext = t.progress.externalTest;
        return [t.tenderNumber, t.productName, String(t.cast), t.lastCast || "-", age == null ? "-" : String(age), t.maturityDate || "-", t.daysToMaturity == null ? "-" : t.daysToMaturity > 0 ? String(t.daysToMaturity) : "matured", cubeText(t.cubeSummary), ext ? `${ext.result === "pass" ? "Passed" : "FAILED"} ${ext.date}` : "pending", String(t.deliverable - t.rejectedCount), t.stage];
      }) : [["Nothing in stock", "", "", "", "", "", "", "", "", "", ""]],
      leftAlignCols: [0, 1, 7], dense: true,
    });
    if (s.missingLogs) r.addNote(`${s.siteName}: ${s.missingLogs} incomplete log day(s) to date. Latest missing: ${s.missingDates.join(", ")}.`);
  }
  r.addNote("Sundays are non-working days unless the site logged production that Sunday. Poles in stock = tender quantity less 1 test pole, less any rejected poles.");
  r.finish(`Daily_Site_Status_${rep.date}.pdf`);
}

// ---- Progress evaluation, tender-wise ----
export function tenderEvaluationPdf(rep, siteId) {
  const rows = rep.evaluation.filter((t) => (!siteId || t.siteId === siteId) && t.stage !== "Finished" && (t.cast > 0 || t.ongoing));
  const r = newReport("Tender-wise Progress Evaluation", null, `Position as at ${rep.date}`);
  r.addTable({
    head: [["Tender", "Site", "Pole", "Qty", "Cast", "Done %", "Planned days", "Days used", "Days left", "Avg / day", "Needed / day", "Capacity / day", "No-prod. days", "Main reason", "Cube alerts", "Stage", "Assessment"]],
    body: rows.map((t) => {
      const top = Object.entries(t.reasons).sort((a, b) => b[1] - a[1])[0];
      return [t.tenderNumber, t.siteName, t.productName, String(t.qty), String(t.cast), f0((t.cast / t.qty) * 100) + "%", String(t.plannedDays || "-"), String(t.elapsedDays), t.castingDone ? "-" : t.overdue ? "Overdue" : String(t.remainingDays), f1(t.avgPerDay), f1(t.requiredPerDay), f1(t.capacity), String(t.noProductionDays), top ? `${t.reasonNames[top[0]]} (${top[1]})` : "-", String(t.cubeSummary.alerts || "-"), t.stage, assessment(t)];
    }),
    leftAlignCols: [0, 1, 2, 13], dense: true,
  });
  r.addNote("Avg / day = poles cast per production day. Needed / day = remaining poles divided by the planned days left (Mon-Sat). Behind plan = needed per day is more than 15% above the average achieved. Days used counts Mon-Sat from the first casting day.");
  r.finish(`Tender_Progress_Evaluation_${rep.date}.pdf`);
}

// ---- Site-wise comparison ----
export function siteComparisonPdf(rep) {
  const r = newReport("Site-wise Comparison Report", null, `Period ${rep.from || "start"} to ${rep.to}`);
  r.addSectionTitle("Production performance");
  r.addTable({
    head: [["Site", "Days logged", "Production days", "No-production days", "No-prod. %", "Incomplete logs", "Poles cast", "Avg / production day", "Avg capacity", "Capacity used", "Ongoing", "Curing / testing", "Delivered"]],
    body: rep.comparison.map((s) => [s.siteName, String(s.loggedDays), String(s.productionDays), String(s.noProductionDays), s.noProductionPct == null ? "-" : f0(s.noProductionPct) + "%", String(s.missingLogs), String(s.poles), f1(s.avgPerProductionDay), f1(s.avgCapacity), s.utilisation == null ? "-" : f0(s.utilisation) + "%", String(s.ongoing), String(s.inCuring), String(s.delivered)]),
    leftAlignCols: [0], dense: true,
  });
  const used = rep.reasons.filter((x) => rep.comparison.some((s) => s.reasons[x.id]));
  r.addSectionTitle("Days without production, by reason");
  r.addTable({
    head: [["Site", ...used.map((x) => x.label.replace(" (type it)", "")), "Total"]],
    body: rep.comparison.map((s) => [s.siteName, ...used.map((x) => String(s.reasons[x.id] || "-")), String(s.noProductionDays)]),
    leftAlignCols: [0], dense: true,
  });
  const ranked = rep.comparison.filter((s) => s.utilisation != null).sort((a, b) => b.utilisation - a.utilisation);
  if (ranked.length) r.addNote("Ranking by capacity used: " + ranked.map((s, i) => `${i + 1}. ${s.siteName} ${f0(s.utilisation)}%`).join("   "));
  r.addNote("Capacity used = poles actually cast divided by the site capacity for the pole types cast (Site Capacity page), on production days. A day counts as no production only when nothing was cast at the site that day.");
  r.finish(`Site_Comparison_${rep.to}.pdf`);
}
