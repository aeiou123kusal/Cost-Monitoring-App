// Whole rupees only, comma-separated (e.g. "Rs. 60,486") - rounded to the nearest
// rupee for display. The cost engine (costEngine.js) deliberately keeps every costing
// figure at full precision (material prices' cents, volumes' decimals) through the
// entire calculation chain - this is the one place that precision gets rounded off,
// right at the point of display, so reports read cleanly without cents on every cost
// line. Material prices and volumes are the two exceptions - they keep their own
// decimal formatting elsewhere (MaterialPrices' fmtPrice, fmtNumber(n, 2)) since those
// are meant to show cents/decimals (2026-09-10).
export function fmtMoney(n) {
  const v = Number(n) || 0;
  return "Rs. " + Math.round(v).toLocaleString("en-LK");
}

export function fmtNumber(n, decimals = 0) {
  const v = Number(n) || 0;
  return v.toLocaleString("en-LK", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function fmtPercent(n, decimals = 1) {
  const v = Number(n) || 0;
  return v.toFixed(decimals) + "%";
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
