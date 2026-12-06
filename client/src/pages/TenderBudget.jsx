import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtNumber } from "../utils/format";
import { concreteVolPerPole } from "../utils/tenderUnits";
import { bedGuideline, bedGuidelineText, poleLengthOf, HTS_BEDS } from "../utils/htsBeds";
import { newReport, money, textBlockImage } from "../utils/pdf";

// This report is deliberately treated as its own document, separate from the rest of
// the monthly costing reports (2026-09-24): it is the initial budget handed to a site
// team when a new tender is assigned, not a month-end costing output, so it carries its
// own heading, drops the "Month:" header line and the "Priced At" disclosure, and asks
// for a day count to complete rather than a due date.

// Budgeted-unit UOM for the material table (2026-09-25, revised 2026-11-05): the
// Qty/Pole column is always in the material's STANDARD unit (Kg, Ltr - see
// server/data/seed.js MATERIALS); this maps each standard qty into the unit site staff
// record actual consumption in (ACTUAL_QTY_UNIT below), so Budgeted Material
// Requirement and Actual Material Consumed share one unit per material and a Variance
// column can be computed directly.
//
// Sand/Metal use the live conversion factors from Settings > Material Prices
// (materialUomConversions) exactly as stored there - Cube is a simple "how many std
// units per alt unit" figure with no ambiguity.
//
// HTS/Tor Bar/MS Rods standard unit changed Meter -> Kg (2026-11-05, user request) -
// HTS now needs no conversion at all (falls through to the std unit below, like
// Cement already does). Tor Bar and MS Rods keep "Nos" via the live Rods factor from
// Settings (Kg per rod) - now itself correct (3.7 Kg/Tor Bar rod, 1.221 Kg/MS Rod,
// confirmed with the user), so the old hardcoded 6m/5.5m-length override that used to
// live here (needed only because the old Meter-based "Rods"/"Rod" factors didn't
// follow a consistent convention) is gone - this just reads Settings directly now.
//
// Cement, Water, Mould Oil, Chemical and Binding Wire are already in their standard
// unit (Kg/Ltr), so there's nothing to convert - they fall through to commonUnitQty's
// default below, which shows the same qty in the material's own std unit rather than
// leaving the cell blank (every material must show a Budgeted Material Requirement
// value, never "-").
const COMMON_UNIT_MAP = {
  sand: { unit: "Cube", divisor: (conv) => conv.sand?.Cube || 4000 },
  metal: { unit: "Cube", divisor: (conv) => conv.metal?.Cube || 4200 },
  tor_bar: { unit: "Nos", divisor: (conv) => conv.tor_bar?.Rods || 3.7 },
  ms_rods: { unit: "Nos", divisor: (conv) => conv.ms_rods?.Rods || 1.221 },
};

function commonUnitQty(materialId, stdQty, conversions, stdUnit) {
  const cfg = COMMON_UNIT_MAP[materialId];
  // No conversion configured (Water, Mould Oil, Chemical) - the common unit is the
  // same as the std unit, so show the std qty as-is rather than leaving this blank.
  if (!cfg) return { qty: stdQty, unit: stdUnit };
  const divisor = cfg.divisor(conversions);
  if (!divisor) return { qty: stdQty, unit: stdUnit };
  return { qty: stdQty / divisor, unit: cfg.unit };
}

// Actual material consumed is recorded (and shown) in whichever unit site staff can
// count or measure directly on site - Sand and Metal as a cube count, Tor Bar and MS
// Rods as a plain bar count ("Nos"). Cement, HTS, Water, Mould Oil, Chemical and
// Binding Wire need no entry here - their std unit (Kg/Ltr) already is the practical
// unit, so they fall through to it below. This is a label only, not a conversion like
// COMMON_UNIT_MAP above - the figure entered on the Record Actuals form is taken and
// shown as-is (2026-11-05).
const ACTUAL_QTY_UNIT = {
  sand: "Cube",
  metal: "Cube",
  tor_bar: "Nos",
  ms_rods: "Nos",
};
function actualQtyUnit(materialId, stdUnit) {
  return ACTUAL_QTY_UNIT[materialId] || stdUnit;
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-LK", { year: "numeric", month: "short", day: "numeric" });
}

function formatSerialRange(from, to) {
  if (!from && !to) return "—";
  if (from && to) return `${from} to ${to}`;
  return from || to;
}

const SINHALA_NOTES = [
  "1. ටෙන්ඩරයට අදාළ අවසාන කණුවද නිෂ්පාදනය කර අවසන් වූ පසු මෙම පෝරමය සම්පූර්ණ කර, ඉහත සඳහන් අත්සන්ද සමග, ටෙන්ඩර් වෙන්කිරීම සම්බන්ධ විද්‍යුත් තැපැල් සංවාද මාලාව (Tender Allocation Mail Chain) හරහා ඉදිරිපත් කරන්න.",
  "2. අමුද්‍රව්‍ය පරිභෝජනය: මෙම දත්ත භෞතික තොග ශේෂයන් සහ භාණ්ඩ නිකුත් කිරීමේ සටහන් (Goods Received Notes - GRNs) සමඟ සසඳා පරීක්ෂා කරනු බැවින් භාවිතා කරන ලද අමුද්‍රව්‍යවල සත්‍ය ප්‍රමාණයන් පමණක් සටහන් කරන්න. කිසිදු අනුමානයක් හෝ ඇස්තමේන්තුවක් ඇතුළත් නොකරන්න.",
  "3. කම්කරු වේතන සහ සුළු මුදල් වියදම් (Petty Cash): අදාළ ටෙන්ඩරයේ පළමු කණුව කොන්ක්‍රීට් කිරීමේ දිනයේ සිට අවසන් කණුව කොන්ක්‍රීට් කිරීමේ දිනය දක්වා වූ කාලසීමාව තුළ දැරූ වියදම් පමණක් සටහන් කරන්න.",
  "4. සුළු මුදල් වියදම් (Petty Cash): සියලු සුළු මුදල් වියදම් සඳහා එකම මුළු මුදලක් පමණක් ඇතුළත් කරන්න. අයවැය ටෙන්ඩරයකට රු. 200,000 කි.",
];

// Site guideline PDF of a tender budget. A hook so the same report can be printed right after assigning a
// tender (here) and again at any time from Ongoing Tenders (2026-12-02).
export function useTenderBudgetPdf() {
  const { reference, showToast } = useApp();
  const [generatingId, setGeneratingId] = useState(null);
  const [conversions, setConversions] = useState({});
  useEffect(() => { api.settings().then((data) => setConversions(data.materialUomConversions || {})).catch(() => {}); }, []);
  const sites = reference?.sites || [];
  const tenderMaterials = (reference?.materials || []).filter((m) => m.id !== "water");

  // Site guideline and completion record (2026-11-28 redesign). Sent to the site when a
  // tender is assigned: budgeted material (per pole and whole tender), budgeted labour,
  // the bed-selection guideline, then blank spaces for the site to fill in on completion
  // (actual material, labour, petty cash, casting dates), signatures and instructions.
  async function downloadPdf(t) {
    setGeneratingId(t.id);
    try {
      const r = newReport(`TENDER BUDGET — ${t.tenderNumber}`, undefined, "Site Guideline & Completion Record — Material, Labor & Petty Cash");
      const BLANK = "";
      const supMgr = [t.siteSupervisor, t.siteManager].filter(Boolean).join(" / ");
      const product = (reference?.products || []).find((p) => p.id === t.productId);

      // 1. Tender details
      const legendY = r.cursorY;
      r.addSectionTitle("Tender Details");
      {
        // Legend on the title line: which boxes the site staff must fill in.
        const d = r.doc;
        const label = "Shaded boxes are to be filled in by the site staff";
        d.setFont("times", "bold");
        d.setFontSize(9);
        const tw = d.getTextWidth(label);
        const x = d.internal.pageSize.getWidth() - r.margin - tw;
        d.setFillColor(255, 249, 222);
        d.setDrawColor(150, 130, 40);
        d.setLineWidth(0.6);
        d.rect(x - 28, legendY - 8, 22, 11, "FD");
        d.setTextColor(20, 24, 31);
        d.text(label, x, legendY);
      }
      r.addTable({
        head: [["Field", "Detail", "Field", "Detail"]],
        body: [
          ["Tender Number", t.tenderNumber, "Award Date", formatDate(t.awardDate)],
          ["Province Mark", t.provinceMark || "—", "Serial No", formatSerialRange(t.serialFrom, t.serialTo)],
          ["Pole Type", t.productName, "Delivery Location", t.deliveryLocation || "—"],
          ["Manufacturing Site", t.siteName, "Tender Quantity", fmtNumber(t.qty) + " poles"],
          ["Time to Complete", t.daysToComplete ? fmtNumber(t.daysToComplete) + " days" : "—", "Site Assign Date", formatDate(t.siteAssignDate)],
          ["Site Admin", t.siteAdmin || "—", "Site Supervisor / Site Manager", supMgr || "—"],
        ],
        leftCols: [0, 2],
        leftAlignCols: [0, 2],
      });

      // 2. Bed selection guideline (general note, minimum HTS wastage)
      const len = poleLengthOf(product);
      const group = HTS_BEDS[t.siteId]?.[len];
      r.ensure(90);
      r.addSectionTitle("HTS Pre-stress Bed Selection Guideline (minimum wastage)");
      if (group) {
        const g = bedGuideline(t.siteId, len);
        const recSet = new Set((g?.recommended || []).map((b) => b[0]));
        const avoidSet = new Set((g?.avoid || []).map((b) => b[0]));
        r.addTable({
          head: [["Bed No", "Bed Inner Length (m)", "Poles per Bed", "Wastage per Pole (m)", "Wastage (%)", "Advice"]],
          body: group.beds.map((b) => [
            b[0], fmtNumber(b[1], 2), b[3] == null ? "N/A" : String(b[3]), b[5] == null ? "N/A" : fmtNumber(b[5], 2),
            b[6] == null ? "N/A" : String(b[6]), b[6] == null ? "Not suitable" : recSet.has(b[0]) ? "Recommended" : avoidSet.has(b[0]) ? "Avoid" : "—",
          ]),
          leftAlignCols: [0],
          dense: true,
        });
        r.addNote(`${product.name} at ${t.siteName}: ${bedGuidelineText(g)}`);
        r.cursorY += 4;
      } else {
        r.addNote("No pre-stress bed data is available for this site and pole length.");
      }

      // 3. Direct material allocation - per pole and whole tender, blank actual column
      const concreteVol = concreteVolPerPole(t, reference);
      const materialRows = (concreteVol ? tenderMaterials.filter((m) => !m.concreteMix) : tenderMaterials).map((m) => {
        const perPoleStd = t.perPole.materialQty[m.id] || 0;
        const perPole = commonUnitQty(m.id, perPoleStd, conversions, m.uom);
        const total = commonUnitQty(m.id, perPoleStd * t.qty, conversions, m.uom);
        const dec = perPole.unit === "Cube" ? 3 : 2;
        // Sand and Metal: site staff may record in Cubes or Kg - they tick one box.
        const either = m.id === "sand" || m.id === "metal";
        const kgTotal = perPoleStd * t.qty;
        const totalText = fmtNumber(Math.round(total.qty)) + " " + total.unit + (either ? ` (= ${fmtNumber(Math.round(kgTotal))} Kg)` : "");
        return [m.name, fmtNumber(perPole.qty, dec) + " " + perPole.unit, totalText, BLANK, either ? "[   ] Cube    [   ] Kg" : actualQtyUnit(m.id, m.uom)];
      });
      if (concreteVol) {
        const supplier = sites.find((x) => x.id === sites.find((y) => y.id === t.siteId)?.suppliedFrom)?.name || "supplying site";
        materialRows.unshift([`Concrete (supplied from ${supplier})`, fmtNumber(concreteVol, 2) + " M3", fmtNumber(Math.round(concreteVol * t.qty * 10) / 10, 1) + " M3", BLANK, "M3"]);
      }
      r.ensure(80);
      r.addSectionTitle("Direct Material Allocation");
      r.addTable({
        head: [["Material", "Budget per Pole", `Budget for Tender (${fmtNumber(t.qty)} poles)`, "Actual Consumed (site to fill)", "Unit"]],
        body: materialRows,
        fillable: (row, col) => col === 3 || (col === 4 && (materialRows[row]?.[0] === "Sand" || materialRows[row]?.[0] === "Metal")),
        leftAlignCols: [0],
        rowHeight: 17,
        dense: true,
      });

      // 4. Labour budget by category
      const L = t.perPole.labor;
      const laborRows = [
        ["Bar Benders Wages", L.bending + L.binding],
        ["Concreting Wages", L.concreting],
        ["Mixing Wages", L.mixing],
        ["Quality Incentive", L.incentive],
      ].filter(([, v]) => v > 0).map(([name, v]) => [name, money(v), money(v * t.qty), BLANK]);
      // Only Batatha records mixing wages; every other site records batching plant salaries & wages (no budget).
      if (!(L.mixing > 0) && !(reference?.sites || []).find((x) => x.id === t.siteId)?.suppliedFrom) laborRows.splice(laborRows.length - (L.incentive > 0 ? 1 : 0), 0, ["Batching Plant Salaries & Wages", "—", "—", BLANK]);
      laborRows.push(["Extra Work Cost", "—", "—", BLANK], ["Indirect Labor Cost (Company Labors)", "—", "—", BLANK]);
      r.ensure(80);
      r.addSectionTitle("Labor Cost Budget");
      r.addTable({
        head: [["Category", "Budget per Pole", `Budget for Tender (${fmtNumber(t.qty)} poles)`, "Actual Cost Incurred (site to fill)"]],
        body: laborRows,
        foot: [["Total Labor", money(L.total), money(L.total * t.qty), BLANK]],
        fillable: (row, col) => col === 3,
        leftAlignCols: [0],
        rowHeight: 20,
      });

      // 5. Petty cash - ONE total, budget Rs. 200,000 per tender
      const W = r.usableWidth;
      r.ensure(80);
      r.addSectionTitle("Petty Cash Expenses (site to fill)");
      r.addTable({
        head: [["Item", "Budget for Tender (Rs.)", "Actual Total Petty Cash (site to fill)"]],
        body: [["Total petty cash expenses", money(200000), BLANK]],
        fillable: (row, col) => col === 2,
        leftAlignCols: [0],
        columnStyles: { 0: { cellWidth: W * 0.4 }, 1: { cellWidth: W * 0.25 }, 2: { cellWidth: W * 0.35 } },
        rowHeight: 26,
      });

      // 6. Casting period and poles produced
      r.ensure(70);
      r.addSectionTitle("Completion Details (site to fill)");
      r.addTable({
        head: [["First Pole Casting Date", "Last Pole Casting Date", "Total Poles Produced"]],
        body: [[BLANK, BLANK, BLANK]],
        fillable: () => true,
        leftCols: [0, 1, 2],
        leftAlignCols: [0, 1, 2],
        columnStyles: { 0: { cellWidth: r.usableWidth / 3, fontStyle: "normal" }, 1: { cellWidth: r.usableWidth / 3, fontStyle: "normal" }, 2: { cellWidth: r.usableWidth / 3, fontStyle: "normal" } },
        rowHeight: 26,
      });

      // 7. Signatures
      r.ensure(150);
      r.addSectionTitle("Signatures");
      r.addTable({
        head: [["Role", "Name", "Signature", "Date"]],
        body: [
          ["Site Supervisor / Site Manager", supMgr || BLANK, BLANK, BLANK],
          ["Site Admin", t.siteAdmin || BLANK, BLANK, BLANK],
        ],
        fillable: (row, col) => col >= 2,
        leftAlignCols: [0, 1],
        rowHeight: 30,
      });

      // 8. Instructions to site staff (footer note)
      const notes = [
        "1. After the last pole of this tender has been produced, complete this form, attach the signatures above, and submit it through the tender allocation mail chain.",
        "2. Material consumption: these figures will be checked against physical stock balances and Goods Received Notes (GRNs), so record only the ACTUAL quantities used. Do not make any assumptions or estimates.",
        "3. Labor wages and petty cash: record only the expenses incurred from the date the first pole of this tender was cast to the date the last pole was cast.",
        "4. Petty cash: enter ONE total figure for all petty cash expenses of this tender. The budget is Rs. 200,000 per tender.",
      ];
      const doc = r.doc;
      const M = r.margin;
      const boxW = r.usableWidth;
      doc.setFont("times", "normal");
      doc.setFontSize(9);
      const wrapped = notes.map((n) => doc.splitTextToSize(n, boxW - 20));
      const lineCount = wrapped.reduce((a, w) => a + w.length, 0);
      const engH = 26 + lineCount * 12 + notes.length * 3;
      const si = await textBlockImage([
        { text: "වැඩබිම් කාර්ය මණ්ඩලය සඳහා උපදෙස්", bold: true, color: "#566A3A" },
        ...SINHALA_NOTES.map((text) => ({ text, gapBefore: 2 })),
      ], boxW - 20, 8);
      const boxH = engH + si.heightPt + 18;
      r.ensure(boxH + 6);
      let y = r.cursorY;
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.8);
      doc.rect(M, y, boxW, boxH);
      doc.setFont("times", "bold");
      doc.setFontSize(9);
      doc.setTextColor(15, 118, 110);
      doc.text("INSTRUCTIONS TO SITE STAFF", M + 10, y + 14);
      doc.setFont("times", "normal");
      doc.setFontSize(9);
      doc.setTextColor(20, 24, 31);
      y += 27;
      for (const w of wrapped) { doc.text(w, M + 10, y); y += w.length * 12 + 3; }
      // Sinhala translation
      doc.setDrawColor(190, 200, 205);
      doc.setLineWidth(0.4);
      doc.line(M + 10, y + 2, M + boxW - 10, y + 2);
      doc.addImage(si.dataUrl, "PNG", M + 10, y + 8, boxW - 20, si.heightPt);
      r.cursorY = y + 8 + si.heightPt + 12;

      r.finish(`Tender_Budget_${t.tenderNumber.replace(/[^a-zA-Z0-9]+/g, "_")}.pdf`);
      showToast("Budget PDF downloaded");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setGeneratingId(null);
    }
  }
  return { downloadPdf, generatingId };
}

export default function TenderBudget({ embedded = false, onAssigned }) {
  const { activeMonthId: selectedMonthId, activeMonth: selectedMonth, reference, showToast } = useApp();
  const [submitting, setSubmitting] = useState(false);
  const { downloadPdf } = useTenderBudgetPdf();
  const [conversions, setConversions] = useState({});

  const [tenderNumber, setTenderNumber] = useState("");
  const [productId, setProductId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [qty, setQty] = useState("");
  const [daysToComplete, setDaysToComplete] = useState("");
  const [siteManager, setSiteManager] = useState("");
  const [siteAdmin, setSiteAdmin] = useState("");
  const [siteSupervisor, setSiteSupervisor] = useState("");
  const [awardDate, setAwardDate] = useState("");
  const [siteAssignDate, setSiteAssignDate] = useState("");
  const [provinceMark, setProvinceMark] = useState("");
  const [serialFrom, setSerialFrom] = useState("");
  const [serialTo, setSerialTo] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState("Ampara Provincial Sub Store");

  useEffect(() => {
    api.settings().then((data) => setConversions(data.materialUomConversions || {})).catch(() => {});
  }, []);

  // Only the pole types the chosen site has capacity for (Site Capacity page).
  const products = (reference?.products || []).filter((p) => !p.discontinued && (!siteId || !reference?.siteCapacity?.[siteId] || reference.siteCapacity[siteId][p.id]));
  const sites = reference?.sites || [];
  const materials = reference?.materials || [];
  // Water is deliberately left off this report's material table and Record Actuals
  // form (2026-11-05, user request) - it isn't a cost-bearing or variance-tracked
  // input for the Tender Budget report. Still tracked everywhere else (Material
  // Prices, monthly costing reports) via the shared `materials` list above.
  const tenderMaterials = materials.filter((m) => m.id !== "water");

  async function submit(e) {
    e.preventDefault();
    if (!tenderNumber.trim() || !productId || !siteId || !qty) {
      showToast("Fill in tender number, pole type, site and quantity", "error");
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createTender({
        tenderNumber: tenderNumber.trim(),
        productId,
        siteId,
        qty: Number(qty),
        daysToComplete: daysToComplete ? Number(daysToComplete) : null,
        siteManager: siteManager.trim(),
        siteAdmin: siteAdmin.trim(),
        siteSupervisor: siteSupervisor.trim(),
        awardDate: awardDate || null,
        siteAssignDate: siteAssignDate || null,
        provinceMark: provinceMark.trim(),
        serialFrom: serialFrom.trim(),
        serialTo: serialTo.trim(),
        deliveryLocation: deliveryLocation.trim(),
        monthId: selectedMonthId,
      });
      showToast(`Tender ${created.tenderNumber} assigned — it is now in Ongoing Tenders`);
      setTenderNumber("");
      setProductId("");
      setSiteId("");
      setQty("");
      setDaysToComplete("");
      setSiteManager("");
      setSiteAdmin("");
      setSiteSupervisor("");
      setAwardDate("");
      setSiteAssignDate("");
      setProvinceMark("");
      setSerialFrom("");
      setSerialTo("");
      setDeliveryLocation("Ampara Provincial Sub Store");
      downloadPdf(created);
      if (onAssigned) onAssigned(created);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  }


  return (
    <>
      {!embedded && (
        <TopBar
          title="Assign New Tender"
          subtitle="Enter the new tender, save it, and print the site guideline. The tender then appears in Ongoing Tenders."
        />
      )}
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : (
          <>
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">New tender budget</div>
                  <div className="card-desc">
                    Priced at <strong>{selectedMonth?.label}</strong> std rates and material prices (the latest price list — update it on Material Prices).
                  </div>
                </div>
              </div>
              <div className="card-body">
                <form onSubmit={submit}>
                  <div className="field-row">
                    <div className="field">
                      <label>Tender Number</label>
                      <input value={tenderNumber} onChange={(e) => setTenderNumber(e.target.value)} placeholder="e.g. CEB/2026/114" required />
                    </div>
                    <div className="field">
                      <label>Pole Type</label>
                      <select value={productId} onChange={(e) => setProductId(e.target.value)} required>
                        <option value="">Select pole type…</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Total Tender Qty</label>
                      <input type="number" min="1" step="1" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} required style={{ minWidth: 110 }} />
                    </div>
                    <div className="field">
                      <label>Manufacturing Site</label>
                      <select value={siteId} onChange={(e) => { const v = e.target.value; setSiteId(v); if (productId && reference?.siteCapacity?.[v] && !reference.siteCapacity[v][productId]) setProductId(""); }} required>
                        <option value="">Select site…</option>
                        {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Time to Complete (days)</label>
                      <input type="number" min="1" step="1" placeholder="0" value={daysToComplete} onChange={(e) => setDaysToComplete(e.target.value)} style={{ minWidth: 110 }} />
                    </div>
                  </div>
                  <div className="field-row" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label>Award Date</label>
                      <input type="date" value={awardDate} onChange={(e) => setAwardDate(e.target.value)} style={{ minWidth: 150 }} />
                    </div>
                    <div className="field">
                      <label>Site Assign Date</label>
                      <input type="date" value={siteAssignDate} onChange={(e) => setSiteAssignDate(e.target.value)} style={{ minWidth: 150 }} />
                    </div>
                    <div className="field">
                      <label>Province Mark</label>
                      <input value={provinceMark} onChange={(e) => setProvinceMark(e.target.value)} placeholder="e.g. UVA/2026/07" />
                    </div>
                    <div className="field">
                      <label>Serial No (From)</label>
                      <input value={serialFrom} onChange={(e) => setSerialFrom(e.target.value)} placeholder="From" style={{ minWidth: 100 }} />
                    </div>
                    <div className="field">
                      <label>Serial No (To)</label>
                      <input value={serialTo} onChange={(e) => setSerialTo(e.target.value)} placeholder="To" style={{ minWidth: 100 }} />
                    </div>
                    <div className="field">
                      <label>Delivery Location</label>
                      <input value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} placeholder="Delivery location" style={{ minWidth: 200 }} />
                    </div>
                  </div>
                  <div className="field-row" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label>Assign Site Manager (optional)</label>
                      <input value={siteManager} onChange={(e) => setSiteManager(e.target.value)} placeholder="Name" />
                    </div>
                    <div className="field">
                      <label>Assign Site Admin (optional)</label>
                      <input value={siteAdmin} onChange={(e) => setSiteAdmin(e.target.value)} placeholder="Name" />
                    </div>
                    <div className="field">
                      <label>Assign Site Supervisor (optional)</label>
                      <input value={siteSupervisor} onChange={(e) => setSiteSupervisor(e.target.value)} placeholder="Name" />
                    </div>
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {submitting ? "Saving…" : "Save Tender & Download Site Guideline PDF"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
