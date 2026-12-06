import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const NAVY = [6, 25, 26];
const ACCENT = [15, 118, 110];
const MUTED = [91, 100, 114];
const LINE = [223, 226, 231];
const MARGIN = 40;
const FILL_IN = [255, 249, 222]; // shading for boxes the site staff fill in

// subtitle: override for the navy-bar subtitle line (default keeps every existing
// report's appearance unchanged). Pass monthLabel as falsy (e.g. undefined) to suppress
// the "Month: X" header line entirely - used by reports that aren't month-scoped, such
// as the Tender Budget report, which is priced at a chosen month's rates internally but
// isn't itself a per-month report (2026-09-24).
export function newReport(reportTitle, monthLabel, subtitle = "PS Pole Production — Unit Production Cost Computation") {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Print-friendly header (2026-11-06): no dark fill - white background with a thin
  // navy rule underneath, dark text, so printing doesn't use heavy toner.
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(1.2);
  doc.line(0, 54, pageWidth, 54);
  doc.setTextColor(...NAVY);
  doc.setFont("times", "bold");
  doc.setFontSize(12.5);
  doc.text("SENAKA BUILDERS (PVT) LTD", MARGIN, 23);
  doc.setFont("times", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text(subtitle, MARGIN, 37);

  doc.setTextColor(...NAVY);
  doc.setFont("times", "bold");
  doc.setFontSize(10.5);
  doc.text(reportTitle, pageWidth - MARGIN, 23, { align: "right" });
  if (monthLabel) {
    doc.setFont("times", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`Month: ${monthLabel}`, pageWidth - MARGIN, 37, { align: "right" });
  }

  let cursorY = 72;

  function addSectionTitle(text) {
    doc.setTextColor(...ACCENT);
    doc.setFont("times", "bold");
    doc.setFontSize(9.5);
    doc.text(text.toUpperCase(), MARGIN, cursorY);
    doc.setDrawColor(...ACCENT);
    doc.setLineWidth(1.2);
    const textWidth = doc.getTextWidth(text.toUpperCase());
    doc.line(MARGIN, cursorY + 3, MARGIN + textWidth, cursorY + 3);
    cursorY += 11;
  }

  // Builds column widths so header/body/footer cells line up: leftCols get a narrower
  // "label" width and bold weight, every other column gets the wider "numeric" width.
  // Every column (leftCols included) is right-aligned (2026-09-15: right-align every
  // column, in every report - previously only the non-label columns were).
  //
  // Column widths are computed explicitly (not left to autotable's "auto" sizing) AND
  // any `foot` rows are folded into `body` (styled to look like a footer via
  // didParseCell) rather than passed as a separate `foot` section. autotable computes
  // the foot section's own "auto" column widths independently of the body section even
  // when explicit cellWidths are given, which silently shifted totals rows out of
  // alignment with the columns above them. Keeping every row in one `body` array makes
  // the column math (and therefore the alignment) identical for every row.
  // boldBodyRows: indices (0-based, into the original `body` array, before any `foot`
  // rows are merged in) of body rows to render bold/shaded like a footer row - for a
  // subtotal that sits in the middle of the table rather than at the very end (e.g. a
  // "Fuel Sub Total" row among petty cash categories).
  //
  // head may be a grouped, two-row header (cells using colSpan/rowSpan to build a
  // super-header over a cluster of related columns, e.g. "Std vs Actual Variance"
  // spanning Variance + Variance %) - colCount is therefore taken from the widest
  // body row (every body row always has exactly one cell per real column, span-free)
  // rather than assumed to equal head[0].length, which undercounts once any header
  // cell carries a colSpan. Falls back to summing head[0]'s colSpans only when body
  // is empty.
  // leftAlignCols (2026-09-24): column indices to render left-aligned instead of the
  // report-wide right-align default, for reports where description/label columns read
  // better left-aligned (e.g. the Tender Budget report) - opt-in only, so every report
  // that doesn't pass it keeps the existing all-right-aligned behaviour untouched.
  // Handled in two places because per-column columnStyles.halign (below) only reaches
  // body/foot cells in jspdf-autotable 3.x, never head cells (see the base halign note
  // in styles further down) - didParseCell forces it on head cells too.
  function addTable({ head, body, foot, leftCols = [0], leftAlignCols = [], dense = false, rowHeight = 0, fillable = null, columnStyles: extraColumnStyles, boldBodyRows = [], ...rest }) {
    const bodyRows = body || [];
    const footRows = foot || [];
    const mergedBody = footRows.length ? [...bodyRows, ...footRows] : bodyRows;
    const footStartIndex = bodyRows.length;
    const headColSpanTotal = (row) =>
      (row || []).reduce((sum, cell) => sum + (cell && typeof cell === "object" && cell.colSpan ? cell.colSpan : 1), 0);
    const colCount = (mergedBody[0] && mergedBody[0].length) || (head && headColSpanTotal(head[0])) || 0;
    const pageWidth = doc.internal.pageSize.getWidth();
    const usableWidth = pageWidth - MARGIN * 2;
    const numLeftCols = leftCols.length || 1;
    const numRightCols = Math.max(colCount - numLeftCols, 0);
    const leftColWidth = Math.max(dense ? 70 : 100, Math.min(220, (usableWidth * (dense ? 0.16 : 0.22)) / numLeftCols));
    const rightColWidth = numRightCols > 0 ? (usableWidth - leftColWidth * numLeftCols) / numRightCols : 0;

    const columnStyles = {};
    for (let i = 0; i < colCount; i++) {
      const halign = leftAlignCols.includes(i) ? "left" : "right";
      columnStyles[i] = leftCols.includes(i)
        ? { halign, fontStyle: "bold", cellWidth: leftColWidth }
        : { halign, cellWidth: rightColWidth };
    }
    if (extraColumnStyles) {
      for (const key of Object.keys(extraColumnStyles)) {
        columnStyles[key] = { ...columnStyles[key], ...extraColumnStyles[key] };
      }
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: MARGIN, right: MARGIN },
      tableWidth: usableWidth,
      theme: "grid",
      tableLineColor: LINE,
      tableLineWidth: 0.5,
      styles: {
        font: "times",
        fontSize: dense ? 7 : 8,
        cellPadding: dense ? { top: 3, bottom: 3, left: 5, right: 5 } : { top: 4.5, bottom: 4.5, left: 7, right: 7 },
        textColor: [20, 24, 31],
        lineColor: LINE,
        lineWidth: 0.5,
        valign: "middle",
        ...(rowHeight ? { minCellHeight: rowHeight } : {}),
        overflow: "linebreak",
        // Base halign so header cells right-align too (2026-09-15) - columnStyles'
        // per-column halign below only ever reaches body/foot cells in jspdf-autotable
        // 3.x; the head section only honors styles.halign/headStyles.halign.
        halign: "right",
      },
      headStyles: { fillColor: [219, 236, 233], textColor: NAVY, fontStyle: "bold", fontSize: dense ? 6.5 : 7.5, lineColor: LINE, halign: "right" },
      alternateRowStyles: { fillColor: [247, 248, 250] },
      columnStyles,
      head,
      body: mergedBody,
      didParseCell: (data) => {
        if (leftAlignCols.includes(data.column.index)) {
          data.cell.styles.halign = "left";
        }
        if (data.section === "body" && (data.row.index >= footStartIndex || boldBodyRows.includes(data.row.index))) {
          data.cell.styles.fillColor = [232, 235, 240];
          data.cell.styles.fontStyle = "bold";
        }
        // Cells the site team must fill in are shaded so they stand out.
        if (fillable && data.section === "body" && fillable(data.row.index, data.column.index)) {
          data.cell.styles.fillColor = FILL_IN;
        }
      },
      ...rest,
    });
    cursorY = doc.lastAutoTable.finalY + 18;
  }

  // Wraps to the page width (2026-09-24: the Tender Budget report's overhead note runs
  // much longer than any note before it - without wrapping, doc.text() draws long notes
  // as a single line that runs off the right edge of the page instead of onto a second
  // line). Every existing short note still fits on one line, so this is a no-op for them.
  function addNote(text) {
    doc.setTextColor(...MUTED);
    doc.setFont("times", "italic");
    doc.setFontSize(8);
    const maxWidth = doc.internal.pageSize.getWidth() - MARGIN * 2;
    const lines = doc.splitTextToSize(text, maxWidth);
    // Keep clear of the footer (rule at h-30): move to a new page when the note
    // would run into it, and split a long note across pages by line.
    const pageH = doc.internal.pageSize.getHeight();
    const lineH = 11;
    const limit = pageH - 40;
    let i = 0;
    while (i < lines.length) {
      if (cursorY + lineH > limit) { doc.addPage(); cursorY = 40; }
      const fit = Math.max(1, Math.floor((limit - cursorY) / lineH));
      const chunk = lines.slice(i, i + fit);
      doc.text(chunk, MARGIN, cursorY);
      cursorY += lineH * chunk.length;
      i += chunk.length;
    }
    cursorY += 4;
  }

  // Start a new page when fewer than `h` points remain above the footer.
  function ensure(h) {
    if (cursorY + h > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); cursorY = 40; }
  }

  function finish(filename) {
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      const h = doc.internal.pageSize.getHeight();
      const w = doc.internal.pageSize.getWidth();
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.5);
      doc.line(MARGIN, h - 30, w - MARGIN, h - 30);
      doc.setTextColor(...MUTED);
      doc.setFont("times", "normal");
      doc.setFontSize(7.5);
      doc.text(`Generated ${new Date().toLocaleString()}`, MARGIN, h - 17);
      doc.text(`Page ${i} of ${pageCount}`, w - MARGIN, h - 17, { align: "right" });
    }
    doc.save(filename);
  }

  return { doc, margin: MARGIN, usableWidth: doc.internal.pageSize.getWidth() - MARGIN * 2, addSectionTitle, addTable, addNote, ensure, finish, get cursorY() { return cursorY; }, set cursorY(v) { cursorY = v; } };
}

// Whole rupees only, comma-separated (e.g. "Rs. 60,486") - matches fmtMoney in
// utils/format.js, kept in sync so PDF reports round the same way the screen does.
// The underlying figures still carry full cents/decimal precision through every
// calculation (costEngine.js) - this only rounds at the point of display (2026-09-10).
export function money(n) {
  return "Rs. " + Math.round(Number(n) || 0).toLocaleString("en-LK");
}

// Fetches an image URL and resolves to a data URL + its natural pixel size, for
// embedding into a PDF with doc.addImage().
export function loadImageAsDataUrl(url) {
  return new Promise((resolve, reject) => {
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load image (${res.status})`);
        return res.blob();
      })
      .then((blob) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => resolve({ dataUrl: reader.result, width: img.width, height: img.height });
          img.onerror = () => reject(new Error("Could not decode image"));
          img.src = reader.result;
        };
        reader.onerror = () => reject(new Error("Could not read image"));
        reader.readAsDataURL(blob);
      })
      .catch(reject);
  });
}

// Sinhala (and other complex-script) text cannot be shaped by jsPDF itself, so it is
// drawn on a canvas by the browser - which shapes it correctly using the computer's
// own Sinhala font (Nirmala UI / Iskoola Pota on Windows) - and placed in the PDF as
// a sharp image. `items` are { text, bold, gapBefore } paragraphs.
const SINHALA_FONT = '"Nirmala UI", "Iskoola Pota", "Noto Sans Sinhala", "Segoe UI", sans-serif';
export async function textBlockImage(items, widthPt, fontPt = 8.5) {
  const S = 4; // pixels per point - keeps the text sharp when printed
  try { await document.fonts.load(`${fontPt * S}px ${SINHALA_FONT}`, "අ"); } catch { /* use whatever is available */ }
  const probe = document.createElement("canvas").getContext("2d");
  const maxW = widthPt * S;
  const lineH = fontPt * 1.7 * S;
  const laid = [];
  for (const it of items) {
    probe.font = `${it.bold ? "bold " : ""}${fontPt * S}px ${SINHALA_FONT}`;
    let cur = "";
    let first = true;
    const push = (txt) => { laid.push({ txt, color: it.color, bold: !!it.bold, gap: first ? (it.gapBefore || 0) * S : 0 }); first = false; };
    for (const w of it.text.split(/\s+/)) {
      const test = cur ? cur + " " + w : w;
      if (probe.measureText(test).width > maxW && cur) { push(cur); cur = w; } else cur = test;
    }
    if (cur) push(cur);
  }
  const heightPx = Math.ceil(laid.reduce((a, l) => a + lineH + l.gap, 0)) + 4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(maxW);
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#14181f";
  ctx.textBaseline = "alphabetic";
  let y = 0;
  for (const l of laid) {
    y += l.gap;
    ctx.font = `${l.bold ? "bold " : ""}${fontPt * S}px ${SINHALA_FONT}`;
    ctx.fillStyle = l.color || "#14181f";
    ctx.fillText(l.txt, 0, y + lineH * 0.72);
    y += lineH;
  }
  return { dataUrl: canvas.toDataURL("image/png"), heightPt: heightPx / S };
}
