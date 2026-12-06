import { useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { newReport, loadImageAsDataUrl } from "../utils/pdf";
import { fmtNumber } from "../utils/format";

export default function ReinforcementRequirement() {
  const { reference, showToast } = useApp();
  const [productId, setProductId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const products = (reference?.products || []).filter((p) => !p.discontinued);

  // The drawing image is pre-fetched and decoded as soon as a product is picked (not
  // at click time). jsPDF's doc.save() must run close to the original click's user
  // gesture to reliably trigger a download - awaiting a slow image fetch + FileReader
  // chain inside the click handler pushed it past that window and downloads silently
  // no-opped. Pre-loading means the click handler only does synchronous doc building.
  const [drawingImage, setDrawingImage] = useState(null);

  useEffect(() => {
    if (!productId) { setData(null); setDrawingImage(null); return; }
    setLoading(true);
    setDrawingImage(null);
    api.reinforcementRequirement(productId)
      .then(async (result) => {
        setData(result);
        if (result.hasDrawing) {
          try {
            const img = await loadImageAsDataUrl(result.drawingUrl);
            setDrawingImage(img);
          } catch {
            setDrawingImage(null);
          }
        }
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [productId]);

  function downloadPdf() {
    if (!data) return;
    setGenerating(true);
    try {
      const r = newReport("Reinforcement Requirement", data.productName);
      r.addSectionTitle(`Reinforcement per pole — ${data.productName}`);
      r.addTable({
        head: [["Material", "Kg", "Rods"]],
        body: data.items.map((it) => [
          it.materialName,
          it.kg !== null ? fmtNumber(it.kg, 2) : "—",
          it.rods !== null ? fmtNumber(it.rods, 2) : "—",
        ]),
      });

      if (data.hasDrawing && drawingImage) {
        r.doc.addPage();
        const pageWidth = r.doc.internal.pageSize.getWidth();
        const pageHeight = r.doc.internal.pageSize.getHeight();
        const maxW = pageWidth - 56;
        const maxH = pageHeight - 90;
        const scale = Math.min(maxW / drawingImage.width, maxH / drawingImage.height);
        const w = drawingImage.width * scale;
        const h = drawingImage.height * scale;
        r.doc.setFont("helvetica", "bold");
        r.doc.setFontSize(10);
        r.doc.setTextColor(20, 24, 31);
        r.doc.text(`Bar Bending Schedule — ${data.productName}`, 28, 24);
        r.doc.addImage(drawingImage.dataUrl, "PNG", (pageWidth - w) / 2, 34, w, h);
      } else if (data.hasDrawing) {
        r.addNote("The bar-bending-schedule drawing could not be loaded for this PDF.");
      } else {
        r.addNote("No bar-bending-schedule drawing is available yet for this product.");
      }

      r.finish(`Reinforcement_Requirement_${data.productName}.pdf`);
      showToast("Report downloaded");
    } catch (e) {
      console.log("TRACE: caught error", e.message, e.stack);
      showToast(e.message, "error");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <>
      <TopBar title="Reinforcement Requirement" subtitle="Reinforcement quantity per pole in Kg, with Rods reference and bar-bending-schedule drawing" />
      <div className="content">
        <div className="card">
          <div className="card-header">
            <div className="card-title">Select a pole type</div>
          </div>
          <div className="card-body">
            <div className="entry-bar">
              <div className="entry-field">
                <span className="entry-step">Product</span>
                <select value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">Select product…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <button
                className="btn btn-primary entry-submit"
                disabled={!data || generating || (data?.hasDrawing && !drawingImage)}
                onClick={downloadPdf}
              >
                {generating ? "Generating…" : data?.hasDrawing && !drawingImage ? "Loading drawing…" : "⎘ Download PDF"}
              </button>
            </div>
          </div>
        </div>

        {loading && <div className="loading-block">Loading…</div>}

        {data && (
          <>
            <div className="card">
              <div className="card-header">
                <div className="card-title">{data.productName} — reinforcement per pole</div>
              </div>
              <div className="card-body no-pad">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Material</th><th>Kg</th><th>Rods</th></tr></thead>
                    <tbody>
                      {data.items.map((it) => (
                        <tr key={it.materialId}>
                          <td className="row-label">{it.materialName}</td>
                          <td className="mono">{it.kg !== null ? fmtNumber(it.kg, 2) : "—"}</td>
                          <td className="mono">{it.rods !== null ? fmtNumber(it.rods, 2) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div className="card-title">Bar bending schedule drawing</div>
              </div>
              <div className="card-body">
                {data.hasDrawing ? (
                  <img src={data.drawingUrl} alt={`Reinforcement drawing for ${data.productName}`} style={{ maxWidth: "100%", borderRadius: 6, border: "1px solid var(--border)" }} />
                ) : (
                  <div className="kpi-note">No drawing available for this product yet.</div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
