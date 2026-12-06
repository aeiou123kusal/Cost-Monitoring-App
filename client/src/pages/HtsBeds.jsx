import { useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { newReport } from "../utils/pdf";
import { fmtNumber } from "../utils/format";
import { HTS_SITES, HTS_BEDS, bedGuideline, bedGuidelineText } from "../utils/htsBeds";

const HEAD = ["Pole Length (m)", "Bed No", "Bed Inner Length (m)", "Unavoidable Wastage (m)", "Number of Poles", "Total Wastage (m)", "Total Wastage per Pole (m)", "Wastage (%)", "Avg. Wastage (%)"];
const val = (v, d = 2) => (v == null ? "N/A" : fmtNumber(v, d));

// One row per bed; the pole length and the average are shown on the first row of each group.
function rowsFor(siteId) {
  const rows = [];
  for (const len of Object.keys(HTS_BEDS[siteId]).map(Number).sort((a, b) => a - b)) {
    const g = HTS_BEDS[siteId][len];
    g.beds.forEach((b, i) => rows.push([
      i === 0 ? String(len) : "", b[0], val(b[1]), val(b[2]), b[3] == null ? "N/A" : String(b[3]),
      val(b[4]), val(b[5]), b[6] == null ? "N/A" : String(b[6]),
      i === 0 ? (g.avg == null ? "N/A" : String(g.avg)) : "",
    ]));
  }
  return rows;
}

export default function HtsBeds() {
  const { showToast } = useApp();
  const [siteId, setSiteId] = useState(HTS_SITES[0].id);
  const site = HTS_SITES.find((s) => s.id === siteId);
  const rows = rowsFor(siteId);

  function print() {
    try {
      const r = newReport("HTS Consumption by Pre-stress Bed", null, `Site: ${site.name}`);
      r.addSectionTitle(`HTS wastage by pre-stress bed — ${site.name}`);
      r.addTable({ head: [HEAD], body: rows, dense: true });
      const tips = Object.keys(HTS_BEDS[siteId]).map(Number).sort((a, b) => a - b)
        .map((len) => `${len}m: ${bedGuidelineText(bedGuideline(siteId, len))}`);
      r.addSectionTitle("Guideline for site staff");
      tips.forEach((t) => r.addNote(t));
      r.finish(`HTS_Beds_${site.name.replace(/\s+/g, "_")}.pdf`);
    } catch (e) { showToast(e.message, "error"); }
  }

  return (
    <>
      <TopBar title="HTS Bed Wastage" subtitle="HTS consumption at each site by pre-stress bed. Used as a guideline in the Tender Budget report." />
      <div className="content">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Select site</div>
              <div className="card-desc">Choose a site to see its bed table, then print it.</div>
            </div>
          </div>
          <div className="card-body">
            <div className="entry-bar">
              <div className="entry-field">
                <span className="entry-step">Site</span>
                <select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  {HTS_SITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-primary" onClick={print}>Print / Download PDF</button>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><div className="card-title">{site.name}</div></div>
          <div className="card-body table-wrap">
            <table className="data-table" style={{ tableLayout: "fixed", width: "100%", maxWidth: 980 }}>
              <thead><tr>{HEAD.map((h) => <th key={h} style={{ whiteSpace: "normal", wordBreak: "break-word", lineHeight: 1.25, verticalAlign: "bottom", textAlign: "center", padding: "8px 6px", fontSize: 11.5 }}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} style={r[0] ? { borderTop: "2px solid var(--line, #dfe2e7)" } : undefined}>
                    {r.map((c, j) => <td key={j} className={j === 0 ? "row-label" : "mono"} style={{ textAlign: j < 2 ? "left" : "right" }}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
