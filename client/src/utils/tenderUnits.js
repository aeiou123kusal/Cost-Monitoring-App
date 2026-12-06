// Shared helpers for the tender screens (Tender Records, Dashboard).
// The unit logic below is the same logic the Tender Budget PDF already uses - it is
// repeated here (not changed) so the on-screen figures match the printed report.

// Budgeted requirement is shown in the unit site staff can count or measure directly:
// Sand/Metal as cubes, Tor Bar/MS Rods as a bar count. Everything else stays in its
// standard unit (Kg / Ltr).
const COMMON_UNIT_MAP = {
  sand: { unit: "Cube", divisor: (conv) => conv.sand?.Cube || 4000 },
  metal: { unit: "Cube", divisor: (conv) => conv.metal?.Cube || 4200 },
  tor_bar: { unit: "Nos", divisor: (conv) => conv.tor_bar?.Rods || 3.7 },
  ms_rods: { unit: "Nos", divisor: (conv) => conv.ms_rods?.Rods || 1.221 },
};

export function commonUnitQty(materialId, stdQty, conversions, stdUnit) {
  const cfg = COMMON_UNIT_MAP[materialId];
  if (!cfg) return { qty: stdQty, unit: stdUnit };
  const divisor = cfg.divisor(conversions);
  if (!divisor) return { qty: stdQty, unit: stdUnit };
  return { qty: stdQty / divisor, unit: cfg.unit };
}

// The unit actual consumption is recorded in (same as the budgeted unit above).
export function actualQtyUnit(materialId, stdUnit) {
  return COMMON_UNIT_MAP[materialId]?.unit || stdUnit;
}

// Water is not a tracked/variance input for tenders (same as the Tender Budget report).
export function tenderMaterialsOf(materials) {
  return (materials || []).filter((m) => m.id !== "water");
}

// Mixing wages are recorded only at Batatha (manual mixing). Batching plant salaries are now
// monthly std overheads (2026-12-01); the labour box shows only where an old entry exists.
export const MANUAL_MIXING_SITE_IDS = ["batatha"];

export const LABOR_FIELDS = [
  { key: "barBenders", label: "Bar Benders Wages" },
  { key: "concreting", label: "Concreting Wages" },
  { key: "mixing", label: "Mixing Wages" },
  { key: "batchingPlant", label: "Batching Plant Salaries & Wages" },
  { key: "incentive", label: "Quality Incentive" },
  { key: "extraWork", label: "Extra Work Cost" },
  { key: "indirectLabor", label: "Indirect Labor Cost" },
];

export function laborFieldsFor(siteId, sites = [], existingLabor = {}) {
  const manual = MANUAL_MIXING_SITE_IDS.includes(siteId);
  // A site supplied with ready concrete (Embilipitiya) has no batching plant staff: already in the concrete M3 rate.
  const noPlant = !!(sites.find((x) => x.id === siteId) || {}).suppliedFrom;
  // company (indirect) labour is a Site Indirect Expense now (2026-12-01): no entry box here
  return LABOR_FIELDS.filter((f) => f.key !== "indirectLabor").filter((f) => (f.key === "mixing" ? manual : f.key === "batchingPlant" ? !manual && !noPlant && Number(existingLabor?.batchingPlant) > 0 : true));
}

export const MACHINE_FIELDS = [
  { key: "lineReleasing", label: "Machine — Line Releasing" },
  { key: "loading", label: "Machine — Loading" },
  { key: "unloading", label: "Machine — Unloading" },
];

export const LEGACY_SITE_OVERHEAD_KEY = "legacy_site_overheads";

// Today as YYYY-MM-DD in the user's own timezone (toISOString would give the UTC date).
export function todayISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-LK", { year: "numeric", month: "short", day: "numeric" });
}

// The lines a standard unit overhead is made of (same keys as the server's
// seed.STD_OVERHEAD_LINES).
export const OVERHEAD_LINES = [
  { key: "staffSalaries", label: "Staff Salaries" },
  { key: "batchingOperator", label: "Batching Plant - Operator" },
  { key: "batchingHelper", label: "Batching Plant - Helper" },
  { key: "utility", label: "Utility Charges" },
  { key: "hoPettyCash", label: "Head Office Petty Cash / Main Cash" },
  { key: "security", label: "Security Salaries" },
  { key: "financeCost", label: "Finance Cost" },
  { key: "welders", label: "Group Welders Salaries" },
  { key: "depreciation", label: "Depreciation Allowance" },
  { key: "companyLabour", label: "Wages - Company Labours" },
  { key: "extraWorkLabour", label: "Labour Cost on Extra Works" },
  { key: "consumables", label: "Cost of Consumable Items" },
];

// A site supplied with ready concrete from another site (Embilipitiya) is budgeted and
// recorded as concrete in M3, not as separate sand / metal / cement / chemical / water.
// Returns the concrete volume per pole (M3), or null for a normal site.
export function concreteVolPerPole(tender, reference) {
  const site = (reference?.sites || []).find((s) => s.id === tender.siteId);
  if (!site || !site.suppliedFrom) return null;
  const product = (reference?.products || []).find((p) => p.id === tender.productId);
  return product?.volumeM3 || null;
}

// The material rows to show for a tender: without the concrete ingredients when the
// concrete is supplied.
export function tenderMaterialRows(tender, reference) {
  const vol = concreteVolPerPole(tender, reference);
  const list = tenderMaterialsOf(reference?.materials);
  return vol ? list.filter((m) => !m.concreteMix) : list;
}
