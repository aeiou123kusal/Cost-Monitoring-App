import { newReport } from "./pdf";
import { signatureBlock } from "./signatures";
import { fmtDate } from "./tenderUnits";

const ascii = (s) => String(s ?? "").replace(/[^\x20-\x7E]/g, "-");
const days = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const fileName = (t) => ascii(t.tenderNumber).replace(/[^A-Za-z0-9]+/g, "_");

// One delivery (vehicle load): vehicle, dispatch number, every pole with its age, final inspection declaration and signatures.
function deliveryReport(t, load) {
  const rowOf = new Map(t.poles.map((p) => [p.serial, p]));
  const r = newReport(`Delivery & Final Inspection - Load ${load.no}`, null, ascii(`${t.siteName} - Tender ${t.tenderNumber} - ${t.productName}`));
  r.addSectionTitle("Delivery details");
  r.addTable({
    head: [["Field", "Detail", "Field", "Detail"]],
    body: [
      ["Tender number", ascii(t.tenderNumber), "Pole type", ascii(t.productName)],
      ["Manufacturing site", ascii(t.siteName), "Delivery location", ascii(t.deliveryLocation || "-")],
      ["Dispatch number", ascii(load.dispatchNo || "-"), "Delivery (load) number", String(load.no)],
      ["Vehicle number", ascii(load.vehicleNo), "Dispatch date", fmtDate(load.date)],
      ["Poles loaded", String(load.serials.length), "Remarks", ascii(load.note || "-")],
    ],
    leftCols: [0, 2], leftAlignCols: [0, 1, 2, 3], dense: true,
  });
  r.ensure(80);
  r.addSectionTitle("Poles loaded");
  const body = load.serials.map((s, i) => {
    const p = rowOf.get(s);
    const age = p ? days(p.castDate, load.date) : null;
    const best = p && p.tests.length ? p.tests.reduce((a, x) => (x.mpa > a.mpa ? x : a), p.tests[0]) : null;
    const strength = !p ? "-" : p.strength === "failed" ? `FAILED (${best ? best.mpa : "-"} N/mm2)` : p.strength === "achieved" ? `Achieved ${best.mpa} N/mm2 at ${best.ageAtTest} d` : best ? `Pending (${best.mpa} N/mm2 at ${best.ageAtTest} d)` : "No result entered";
    return [String(i + 1), String(s), p ? fmtDate(p.castDate) : "-", age == null ? "-" : String(age), strength, ""];
  });
  r.addTable({
    head: [["No.", "Pole serial no.", "Cast date", "Age on dispatch (days)", "Cube strength result", "Inspection remark"]],
    body, leftAlignCols: [4, 5],
    columnStyles: Object.fromEntries([40, 90, 100, 110, 220, 160].map((w, i) => [i, { cellWidth: w }])),
    dense: true,
  });
  const ages = body.map((x) => Number(x[3])).filter((n) => Number.isFinite(n));
  if (ages.length) r.addNote(`Age of the poles on the dispatch date: youngest ${Math.min(...ages)} days, oldest ${Math.max(...ages)} days.`);
  if (load.serials.some((s) => rowOf.get(s)?.strength === "failed")) r.addNote("A pole marked FAILED did not achieve the required cube strength.");
  r.ensure(110);
  r.addSectionTitle("Final inspection declaration");
  r.addNote("We, the undersigned, carried out the final inspection of the poles listed above before they were loaded on the vehicle named above. To the best of our knowledge and belief, no defects (such as cracks, honeycombing, chipped or damaged surfaces, bends or dimensional deviations) were observed in any of these poles, and the pole numbers, cast dates and ages shown are correct according to the site records.");
  const named = load.inspectors || [];
  const defaults = ["Final Inspection Officer", "Site Supervisor", "Site Manager", "Driver / Received by"];
  const parties = defaults.map((role) => ({ role, name: (named.find((x) => x.role === role) || {}).name || "" }));
  for (const x of named) if (!defaults.includes(x.role)) parties.push({ role: x.role || "Other", name: x.name });
  signatureBlock(r, "Signatures", parties.slice(0, 5));
  r.addNote("Print, sign and file this report in the tender file.");
  r.finish(`Delivery_${fileName(t)}_Load_${load.no}.pdf`);
}

// All loads of a tender in one table (summary, no signatures) or ONE delivery report (loadId).
export function dispatchPdf(t, loadId) {
  const all = t.progress.loads || [];
  if (loadId) { const l = all.find((x) => x.id === loadId); if (!l) throw new Error("Load not found"); return deliveryReport(t, l); }
  const failed = new Set(t.poles.filter((p) => p.strength === "failed").map((p) => p.serial));
  const list = (s) => s.map((n) => `${n}${failed.has(n) ? "*" : ""}`).join(", ");
  const total = all.reduce((a, l) => a + l.serials.length, 0), need = t.castSerials.length - (t.progress.testPoleSerial ? 1 : 0);
  const r = newReport("Dispatch Schedule", null, ascii(`${t.siteName} - Tender ${t.tenderNumber} - ${t.productName}`));
  r.addSectionTitle("Vehicle loads");
  r.addTable({
    head: [["Load", "Date", "Vehicle number", "Dispatch note no.", "Poles", "Pole serial numbers", "Remarks"]],
    body: all.map((l) => [String(l.no), l.date, ascii(l.vehicleNo), ascii(l.dispatchNo || "-"), String(l.serials.length), list(l.serials), ascii(l.note || "-")]),
    foot: [["Total", "", "", "", String(total), "", ""]],
    leftAlignCols: [2, 3, 5, 6], columnStyles: Object.fromEntries([36, 62, 82, 80, 36, 346, 118].map((w, i) => [i, { cellWidth: w }])),
  });
  r.addNote(`Dispatched to date: ${total} of ${need} deliverable pole(s). Tender quantity ${t.qty}; test pole ${t.progress.testPoleSerial ?? "-"} is not delivered.`);
  if (all.some((l) => l.serials.some((s) => failed.has(s)))) r.addNote("* This pole did not achieve the required cube strength at 28 days.");
  r.finish(`Dispatch_${fileName(t)}.pdf`);
}
