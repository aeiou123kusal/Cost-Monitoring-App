// A row of signature boxes at the end of a PDF report (hard copy to be signed and filed).
// parties: [{ role, name? }]. Draws a line to sign on, the role, the printed name (if known) and a date line.
export function signatureBlock(r, title, parties) {
  r.ensure(130);
  r.addSectionTitle(title);
  const d = r.doc, y = r.cursorY + 8, w = r.usableWidth / parties.length, m = r.margin;
  d.setDrawColor(70, 70, 70); d.setLineWidth(0.6); d.setTextColor(30, 30, 30);
  parties.forEach((p, i) => {
    const x = m + i * w;
    d.line(x + 4, y + 44, x + w - 14, y + 44);
    d.setFont("times", "bold"); d.setFontSize(9); d.text(String(p.role), x + 4, y + 57);
    d.setFont("times", "normal"); d.setFontSize(8.5);
    d.text(p.name ? String(p.name) : "Name: ______________________", x + 4, y + 69);
    d.text("Date: ____________________", x + 4, y + 83);
  });
  r.cursorY = y + 96;
}
