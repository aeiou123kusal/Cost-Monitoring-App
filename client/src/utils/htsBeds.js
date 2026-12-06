// HTS (pre-stress wire) wastage by pre-stress bed, per site and pole length.
// Source: site bed-selection study. Each bed row =
//   [bedNo, bedInnerLength (m), unavoidableWastage (m), numberOfPoles, totalWastage (m), wastagePerPole (m), wastagePct]
// null = the pole length cannot be cast on that bed (N/A).
// "avg" is the average wastage % for that pole length at the site, as given.
const N = null;

export const HTS_SITES = [
  { id: "godagama", name: "Godagama" },
  { id: "embilipitiya", name: "Embilipitiya" },
  { id: "batatha", name: "Batatha" },
  { id: "balangoda", name: "Balangoda" },
  { id: "kanabandi_ara", name: "Kanabandi Ara" },
];

export const HTS_BEDS = {
  godagama: {
    9: { avg: 13, beds: [["01", 47.25, 2.1, 5, 4.35, 0.87, 10], ["02", 59.5, 2.1, 6, 7.6, 1.27, 15], ["03", 69.5, 2.15, 7, 8.65, 1.24, 14], ["04", 47.9, 1.95, 5, 4.85, 0.97, 11], ["05", 68.8, 2.8, 7, 8.6, 1.23, 14]] },
    11: { avg: 12, beds: [["01", 47.25, 2.1, 4, 5.35, 1.34, 13], ["02", 59.5, 2.1, 5, 6.6, 1.32, 13], ["03", 69.5, 2.15, 6, 5.65, 0.94, 9], ["04", 47.9, 1.95, 4, 5.85, 1.46, 14], ["05", 68.8, 2.8, 6, 5.6, 0.93, 9]] },
    13: { avg: 19, beds: [["01", 47.25, 2.1, N, N, N, N], ["02", 59.5, 2.1, 4, 9.6, 2.4, 19], ["03", 69.5, 2.15, 5, 6.65, 1.33, 11], ["04", 47.9, 1.95, 3, 10.85, 3.62, 28], ["05", 68.8, 2.8, N, N, N, N]] },
  },
  embilipitiya: {
    9: { avg: 18, beds: [["01", 79, 5, 8, 12, 1.5, 17], ["02", 80, 5, 8, 13, 1.63, 19], ["03", 80, 5, 8, 13, 1.63, 19]] },
    11: { avg: 23, beds: [["01", 79, 5, 6, 18, 3, 28], ["02", 80, 5, 6, 19, 3.17, 29], ["03", 80, 5, 7, 8, 1.14, 11]] },
    13: { avg: 24, beds: [["01", 79, 5, 5, 19, 3.8, 30], ["02", 80, 5, 5, 20, 4, 31], ["03", 80, 5, 6, 7, 1.17, 10]] },
  },
  batatha: {
    9: { avg: 26, beds: [["01", 85, 4, 8, 17, 2.13, 24], ["02", 72, 4, 7, 13, 1.86, 21], ["03", 75, 4, 7, 16, 2.29, 26], ["01-A", 65, 5, 6, 16, 2.67, 30], ["02-A", 75, 5, 7, 17, 2.43, 28]] },
    11: { avg: 20, beds: [["01", 85, 4, 7, 12, 1.71, 16], ["02", 72, 4, 6, 10, 1.67, 16], ["03", 75, 4, 6, 13, 2.17, 20], ["01-A", 65, 5, 5, 15, 3, 28], ["02-A", 75, 5, 6, 14, 2.33, 22]] },
    13: { avg: null, beds: [["01", 85, 4, N, N, N, N], ["02", 72, 4, N, N, N, N], ["03", 75, 4, N, N, N, N], ["01-A", 65, 5, N, N, N, N], ["02-A", 75, 5, N, N, N, N]] },
  },
  balangoda: {
    9: { avg: 24, beds: [["01", 70, 8.2, 7, 15.2, 2.17, 25], ["02", 80, 8.2, 8, 16.2, 2.03, 23]] },
    11: { avg: 17, beds: [["01", 70, 8.2, 6, 12.2, 2.03, 19], ["02", 80, 8.2, 7, 11.2, 1.6, 15]] },
    13: { avg: 18, beds: [["01", 70, 8.2, 5, 13.2, 2.64, 21], ["02", 80, 8.2, 6, 10.2, 1.7, 14]] },
  },
  kanabandi_ara: {
    9: { avg: 18, beds: [["01", 75, 7.4, 8, 10.4, 1.3, 15], ["02", 80, 6.4, 8, 14.4, 1.8, 21]] },
    11: { avg: 25, beds: [["01", 70, 7.4, 6, 11.4, 1.9, 18], ["02", 80, 6.4, 6, 20.4, 3.4, 31]] },
    13: { avg: 27, beds: [["01", 70, 7.4, 5, 12.4, 2.48, 20], ["02", 80, 6.4, 5, 21.4, 4.28, 33]] },
  },
};

// Pole length (m) from a product id such as "11m_500kg" or a name like "11M-500KG".
export function poleLengthOf(product) {
  const n = parseInt(String(product?.id || product?.name || ""), 10);
  return Number.isFinite(n) ? n : null;
}

// Guideline for a site + pole length: the beds with below-average wastage are
// recommended; the worst bed is flagged. Returns null when there is no usable bed data.
export function bedGuideline(siteId, length) {
  const group = HTS_BEDS[siteId]?.[length];
  if (!group) return null;
  const usable = group.beds.filter((b) => b[6] != null);
  if (!usable.length) return { usable: false };
  const mean = usable.reduce((a, b) => a + b[6], 0) / usable.length;
  const min = Math.min(...usable.map((b) => b[6]));
  const max = Math.max(...usable.map((b) => b[6]));
  const recommended = max === min ? usable : usable.filter((b) => b[6] < mean);
  const avoid = max === min ? [] : usable.filter((b) => b[6] === max);
  return { usable: true, recommended, avoid, avg: group.avg ?? Math.round(mean) };
}

export function bedGuidelineText(g) {
  if (!g) return "No pre-stress bed data is available for this site and pole length.";
  if (!g.usable) return "This pole length cannot be cast on the beds at this site (N/A).";
  const names = (list) => list.map((b) => `Bed No ${b[0]}`).join(" and ");
  const pct = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b[6], 0) / list.length) : 0);
  let text = `Recommended: ${names(g.recommended)} (about ${pct(g.recommended)}% HTS wastage).`;
  if (g.avoid.length) text += ` Avoid ${names(g.avoid)} - it may lead to ${g.avoid[0][6]}% HTS wastage.`;
  return text;
}
