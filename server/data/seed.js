// Default reference data derived from Prompt.xlsx (SENAKA BUILDERS (PVT) LTD - PS Pole Production).
// This module only supplies the SHAPE + DEFAULT VALUES used the first time the app runs.
// Everything here is editable later through the app; nothing is hardcoded into the cost engine.

// suppliedFrom (2026-09-10): Embilipitiya has no batching plant of its own - its
// concrete is supplied from Kanabandi Ara and trucked in, so its material cost is not
// its own purchase price but Kanabandi Ara's price plus a per-truck transport charge
// (see DEFAULT_TRANSPORT_SETTINGS + costEngine.js's getMaterialPrice/transportCostPerM3).
// Any future site in the same situation just needs this one flag set.
const SITES = [
  { id: "godagama", name: "Godagama" },
  { id: "kanabandi_ara", name: "Kanabandi Ara" },
  { id: "batatha", name: "Batatha" },
  { id: "balangoda", name: "Balangoda" },
  { id: "embilipitiya", name: "Embilipitiya", suppliedFrom: "kanabandi_ara" },
];

// Sites that mix concrete by hand (no batching plant): the standard Mixing Wages rate
// applies only here (2026-11-26). Every other site mixes in a batching plant, whose
// operators/helpers are part of Site Staff Salaries.
const MANUAL_MIXING_SITE_IDS = ["batatha"];

const HEAD_OFFICE = { id: "head_office", name: "Head Office" };

// All locations valid for cost-entry screens (petty cash, salaries, utility, transport, statutory).
const ALL_LOCATIONS = [HEAD_OFFICE, ...SITES];

// concreteMix: true marks the actual ready-mix concrete ingredients (2026-09-11, per
// user correction) - these are the only materials a suppliedFrom site (Embilipitiya)
// gets via the transport-mixer truck from its supplying site, so they're the only ones
// costEngine.js's getMaterialPrice() redirects to that site's price + transport
// surcharge. HTS, Tor Bar, MS Rods (reinforcement steel) and Mould Oil are bought
// separately/directly by Embilipitiya itself and keep their own independent prices,
// same as any other site.
// hts/tor_bar/ms_rods standard unit changed Meter -> Kg (2026-11-05, user request):
// Meter and Feet are no longer used anywhere in calculations for these 3 materials -
// Kg is now the true standard unit app-wide (materials catalog, every product's std
// consumption below, Material Prices pricing basis, and every report). Tor Bar and
// MS Rods still offer "Rods" as an alternate unit (see MATERIAL_UOM_CONVERSIONS) using
// the real confirmed weight per rod (3.7 Kg / 6m rod for Tor Bar, 1.221 Kg / 5.5m rod
// for MS Rods) rather than the old, since-flagged-inconsistent Meter-based factors.
// Binding Wire added as a new raw material (2026-11-05) - reinforcement tie wire,
// separate from the existing "binding" labor-cost field (part of Bar Benders Wages).
const MATERIALS = [
  { id: "sand", name: "Sand", uom: "Kg", concreteMix: true },
  { id: "metal", name: "Metal", uom: "Kg", concreteMix: true },
  { id: "cement", name: "Cement", uom: "Kg", concreteMix: true },
  { id: "hts", name: "HTS", uom: "Kg" },
  { id: "tor_bar", name: "Tor Bar", uom: "Kg" },
  { id: "ms_rods", name: "MS Rods", uom: "Kg" },
  { id: "water", name: "Water", uom: "Ltr", concreteMix: true },
  { id: "mould_oil", name: "Mould Oil", uom: "Ltr" },
  { id: "chemical", name: "Chemical", uom: "Ltr", concreteMix: true },
  { id: "binding_wire", name: "Binding Wire", uom: "Kg" },
];

// Per-pole material consumption (fixed by mix design, per Page 02 note - editable only if mix design changes)
// Std material consumption revised (2026-11-04) per site review: Sand/Metal/Cement
// updated for 11M-350KG and 11M-500KG; Mould Oil updated for all products (Ltr).
// HTS/Tor Bar/MS Rods revised again (2026-11-05): now stored directly in Kg, the
// material's actual standard unit as of this date (previously converted to Meters -
// see MATERIALS above). 10M-225KG (discontinued, no entry in the user's Kg table)
// has its existing Meter-based figures mechanically reinterpreted into Kg using the
// same confirmed factors (160m HTS / 6.591853899 = 24.2724 Kg; 63m MS Rods x 1.221kg
// / 5.5m = 13.986 Kg; Tor Bar stays 0) so its historical costing is unaffected.
// Binding Wire (new 2026-11-05) added to every active product per the user's Kg
// table; 10M-225KG gets 0 since it was never tracked for that discontinued product.
const PRODUCTS = [
  { id: "9m_500kg", name: "9M-500KG", volumeM3: 0.5, incentiveRate: 1500, materials: { water: 0, sand: 344, cement: 273, metal: 565, chemical: 3, hts: 22.5, tor_bar: 25, ms_rods: 5, binding_wire: 0.75, mould_oil: 2 } },
  // Discontinued per user review (2026-08-23): no longer manufactured. Kept in the
  // catalog (not deleted) so historical months that already recorded it still cost
  // out correctly; hidden from all "pick a product" dropdowns for new entries.
  { id: "10m_225kg", name: "10M-225KG", volumeM3: 0.36, incentiveRate: 1400, discontinued: true, materials: { sand: 247.32, metal: 406.8, cement: 196.2, hts: 24.2724, tor_bar: 0, ms_rods: 13.986, water: 64.8, mould_oil: 1, chemical: 1.98, binding_wire: 0 } },
  { id: "11m_350kg", name: "11M-350KG", volumeM3: 0.6, incentiveRate: 1600, materials: { water: 0, sand: 378, cement: 300, metal: 622, chemical: 3, hts: 27.17, tor_bar: 20, ms_rods: 8, binding_wire: 1, mould_oil: 3 } },
  { id: "11m_500kg", name: "11M-500KG", volumeM3: 0.65, incentiveRate: 1700, materials: { water: 0, sand: 412, cement: 327, metal: 678, chemical: 3, hts: 34.5, tor_bar: 21, ms_rods: 9, binding_wire: 1, mould_oil: 3 } },
  { id: "11m_850kg", name: "11M-850KG", volumeM3: 0.85, incentiveRate: 1900, materials: { water: 0, sand: 584, cement: 463, metal: 961, chemical: 4.7, hts: 42.5, tor_bar: 39, ms_rods: 8, binding_wire: 1, mould_oil: 3.5 } },
  { id: "13m_500kg", name: "13M-500KG", volumeM3: 0.85, incentiveRate: 1800, materials: { water: 0, sand: 584, cement: 463, metal: 961, chemical: 4.7, hts: 45, tor_bar: 26, ms_rods: 12, binding_wire: 1.5, mould_oil: 4 } },
  { id: "13m_850kg", name: "13M-850KG", volumeM3: 1.2, incentiveRate: 2000, materials: { water: 0, sand: 824, cement: 654, metal: 1356, chemical: 6.6, hts: 60, tor_bar: 46, ms_rods: 8, binding_wire: 1.5, mould_oil: 4 } },
];

// Default material unit prices per site (Page 02). Same for every material unless the sheet showed a difference.
// Embilipitiya (2026-09-11): the concreteMix materials here (cement/sand/metal/chemical/
// water) are never actually used - months.js/reset-defaults skip creating a row for them
// since they're always redirected to Kanabandi Ara's price + transport (see
// MATERIALS.concreteMix and costEngine.js's getMaterialPrice). Only the non-concrete
// values (hts/tor_bar/ms_rods/mould_oil) are real defaults for Embilipitiya's own
// independently-priced materials.
// hts/tor_bar/ms_rods converted from Rs/Meter to Rs/Kg (2026-11-05) using the
// confirmed factors (hts unchanged: 6.591853899 m/Kg; tor_bar: 6/3.7 m/Kg; ms_rods:
// 5.5/1.221 m/Kg) - these are only the DEFAULTS a brand-new install or "Reset to
// Defaults" starts from; every existing month's own stored prices were converted
// separately in db.json. Binding Wire has no default price yet - starts at 0 until
// entered via Material Prices.
const DEFAULT_MATERIAL_PRICES = {
  godagama: { cement: 34.32, sand: 7.5, metal: 3.1, chemical: 225, water: 5, hts: 300, tor_bar: 221.62162162162159, ms_rods: 270.397516160228, mould_oil: 252.38095238095238 },
  balangoda: { cement: 34.32, sand: 7.5, metal: 3.1, chemical: 225, water: 5, hts: 300, tor_bar: 221.62162162162159, ms_rods: 270.397516160228, mould_oil: 252.38095238095238 },
  kanabandi_ara: { cement: 34.32, sand: 7.5, metal: 4.24, chemical: 225, water: 5, hts: 300, tor_bar: 221.62162162162159, ms_rods: 270.397516160228, mould_oil: 252.38095238095238 },
  batatha: { cement: 46, sand: 7.75, metal: 4.71, chemical: 225, water: 5, hts: 300, tor_bar: 221.62162162162159, ms_rods: 270.397516160228, mould_oil: 252.38095238095238 },
  embilipitiya: { cement: 34.32, sand: 7.5, metal: 4.24, chemical: 225, water: 5, hts: 300, tor_bar: 221.62162162162159, ms_rods: 270.397516160228, mould_oil: 252.38095238095238 },
};

// Binding wire price (Costing Excel, 2026-11-30): Rs. 258.48 per Kg at every site.
for (const k of Object.keys(DEFAULT_MATERIAL_PRICES)) if (!DEFAULT_MATERIAL_PRICES[k].binding_wire) DEFAULT_MATERIAL_PRICES[k].binding_wire = 258.48;

// Transport surcharge for sites with no batching plant of their own (SITES.suppliedFrom),
// keyed by the RECEIVING site's id. Rs./M3 = (distanceKm / fuelEfficiencyKmPerL) x
// fuelPriceRsPerL / truckCapacityM3 - a full round-trip's fuel cost, spread over one
// truck-load of concrete. These are only the DEFAULTS a new month starts from (exactly
// like DEFAULT_MATERIAL_PRICES) - each month gets its own editable copy (Transport Cost
// panel on the Material Prices page) so a later fuel price change never rewrites a past
// month's already-computed costs (2026-09-10, per user's Embilipitiya/Kanabandi Ara
// concrete transport requirement).
const DEFAULT_TRANSPORT_SETTINGS = {
  embilipitiya: { distanceKm: 16, fuelEfficiencyKmPerL: 1.5, fuelPriceRsPerL: 382, truckCapacityM3: 6, labourPerM3: 3000 / 7 },
};

// Prevailing production capacity of each site (2026-11-30): average poles per day, by pole
// type. null = the site has no capacity for that pole type. Held on the Site Capacity page.
const SITE_CAPACITY = {
  godagama:      { "9m_500kg": 10, "11m_350kg": 9, "11m_500kg": 9, "11m_850kg": 9, "13m_500kg": 7, "13m_850kg": 7 },
  kanabandi_ara: { "9m_500kg": 10, "11m_350kg": 8, "11m_500kg": 8, "11m_850kg": 8, "13m_500kg": 6, "13m_850kg": null },
  batatha:       { "9m_500kg": 14, "11m_350kg": 12, "11m_500kg": 12, "11m_850kg": null, "13m_500kg": null, "13m_850kg": null },
  embilipitiya:  { "9m_500kg": 8, "11m_350kg": 7, "11m_500kg": 7, "11m_850kg": 7, "13m_500kg": 6, "13m_850kg": 6 },
  balangoda:     { "9m_500kg": 8, "11m_350kg": 7, "11m_500kg": 7, "11m_850kg": 7, "13m_500kg": 6, "13m_850kg": 6 },
};

// Concrete mix design per M3 (kg / ltr) - from the Costing Excel (2026-11-30). A site that is
// supplied with ready-mix concrete (Embilipitiya) prices its concrete from this x the
// supplying site's material prices, plus transport and loading labour.
const MIX_DESIGN_PER_M3 = { sand: 687, metal: 1130, cement: 545, chemical: 5.5, water: 0 };

// Batatha mixing wages = volume x cement per M3 / kg per bag x rate per bag (std labour rates).
const MIXING_FORMULA = { cementKgPerM3: 545, kgPerBag: 50, ratePerBag: 200 };

// Std overhead calculator inputs (2026-12-01, "Instruction Sheet" in Costing.xlsx). Monthly Rs.
// The site figures are PLACEHOLDERS typed in the Excel (random numbers) - change them in
// Std Cost Rates > Overhead Calculator. A std overhead per pole =
//   (site monthly cost + Head Office share) / working days / average production per day
// where average production per day = site capacity - effectiveReduction.
// Head Office items are shared equally by "hoSharedBy" sites. Site Petty Cash is the
// exception: it is "per tender", so per pole = amount / tender quantity (stdTenderQty is
// used where there is no tender yet, e.g. the Std Cost Catalog).
const STD_OVERHEAD_INPUTS = {
  workingDays: 25,
  effectiveReduction: 1, // average production = capacity - 1 pole per day
  hoSharedBy: 5,
  stdTenderQty: 100,
  ho: [
    { id: "ho_staff", name: "Staff Salaries", line: "staffSalaries", amount: 650000 },
    { id: "ho_directors", name: "Directors Remunerations", line: "staffSalaries", amount: 1421000 },
    { id: "ho_consultants", name: "Consultants Salaries", line: "staffSalaries", amount: 330000 },
    { id: "ho_epf", name: "EPF / ETF Contribution", line: "staffSalaries", amount: 350000 },
    { id: "ho_security", name: "Security Expenses", line: "security", amount: 250000 },
    { id: "ho_welders", name: "Group Welders Salaries", line: "welders", amount: 300000 },
    { id: "ho_petty", name: "Main / Petty Cash Expenses", line: "hoPettyCash", amount: 200000 },
    { id: "ho_utility", name: "Utility Charges", line: "utility", amount: 125000 },
    { id: "ho_labour", name: "Head Office Labors", line: "companyLabour", amount: 50000 },
    { id: "ho_depr", name: "Depreciation Allowance", line: "depreciation", amount: 250000 },
    { id: "ho_finance", name: "Finance Cost", line: "financeCost", amount: 10000000 },
  ],
  sites: {
    godagama:      { staffSalaries: 196000, batchingOperator: 227000, batchingHelper: 252000, utility: 130000, security: 217000, pettyCash: 164000, companyLabour: 219000 },
    batatha:       { staffSalaries: 188000, utility: 168000, security: 114000, pettyCash: 145000, companyLabour: 152000 },
    balangoda:     { staffSalaries: 220000, batchingOperator: 213000, utility: 195000, security: 117000, pettyCash: 149000, companyLabour: 108000 },
    kanabandi_ara: { staffSalaries: 224000, batchingOperator: 189000, batchingHelper: 192000, utility: 242000, security: 265000, pettyCash: 102000, companyLabour: 291000 },
    embilipitiya:  { staffSalaries: 159000, utility: 232000, security: 279000, pettyCash: 135000, companyLabour: 221000 },
  },
};

const PETTY_CASH_CATEGORIES = [
  "Consumable Items", "Fuel - Bike", "Fuel - Cab / Jeep / Car", "Fuel - Crane", "Fuel - JCB",
  "Fuel - Loader", "Fuel - Pocker", "Fuel - Truck Mixture", "Internet Charges",
  "Loading/ Unloading Charges", "Meals and Refreshments", "Printing and Stationary",
  "Repair - Machine", "Repair - Vehicle", "Salary Advance", "Site Maintainence",
  "Staff Welfare", "Sundry Expenses", "Testing Charges", "Travelling and Transport",
].map((name, i) => ({ id: `pc_${i}_${slug(name)}`, name, isCustom: false }));

// Indirect expenses register (Report 2). Items that are not already covered by the
// Salary / Utility / Head Office petty cash provisions. basis "site" = a monthly amount
// per site; "common" = one monthly amount shared equally between the sites. Values start
// at 0 and are changed by the user only when needed.
const DEFAULT_INDIRECT_EXPENSES = [
  { id: "ie_security_ho", name: "Security Salaries - HO", group: "security", basis: "common", description: "Head Office security staff salaries", isCustom: false, amount: 0, amounts: {} },
  { id: "ie_finance_common", name: "Finance Cost - common", group: "finance", basis: "common", description: "Group finance cost shared by all sites", isCustom: false, amount: 0, amounts: {} },
  { id: "ie_depreciation", name: "Depreciation Allowance", group: "depreciation", basis: "common", description: "Monthly depreciation allowance", isCustom: false, amount: 0, amounts: {} },
];
// Provision for missing cost items and depreciation changes: this % of total cost.
const DEFAULT_PROVISION_PCT = 5;

// Petty cash headings recorded per tender (budget report), each tender budgeted at a
// fixed LKR 200,000 in total. Users can add more headings on the Tender Records page.
const TENDER_PETTY_CASH_BUDGET = 200000;
// Order matters: the budget form prints them two per row (left, right).
const TENDER_PETTY_CATEGORIES = [
  ["tpc_consumable_items", "Consumable Items"],
  ["tpc_repair_site", "Repair / Maintenance - Site"],
  ["tpc_repair_machinery_vehicle", "Repair / Maintenance - Machinery & Vehicle"],
  ["tpc_travelling_transport", "Travelling & Transport Charges"],
  ["tpc_staff_welfare", "Staff Welfare"],
  ["tpc_printing_stationery", "Printing & Stationery"],
  ["tpc_fuel_vehicles", "Fuel for Vehicles"],
  ["tpc_fuel_machineries", "Fuel for Machineries"],
  ["tpc_other_1", "Other Expenses"],
  ["tpc_other_2", "Other Expenses"],
].map(([id, name]) => ({ id, name, isCustom: false }));

// Salary/wage categories with per-location applicability, from Page 03.
// true = applicable at that location, false = NA (input disabled).
// Utility accounts, entered individually (per bill/connection) rather than as one lump
// sum per location, per user request (2026-09-09).
// costLocationId: which location's utility pool this account's monthly amount rolls
//   into for cost engine purposes (site pool for a site, or the Head Office pool).
// locationLabel: what to show in the Utility Charges entry table's Location column —
//   for Directors' personal bills this reads "Directors" even though the amount is
//   pooled with Head Office (merged into the HO pool per user decision, 2026-09-09).
const UTILITY_ACCOUNTS = [
  // Electricity
  { id: "util_electricity_head_office", utilityType: "electricity", accountNo: "4122082803", costLocationId: "head_office", locationLabel: "Head Office" },
  { id: "util_electricity_embilipitiya_1", utilityType: "electricity", accountNo: "6410433808", costLocationId: "embilipitiya", locationLabel: "Embilipitiya" },
  { id: "util_electricity_embilipitiya_2", utilityType: "electricity", accountNo: "5290175512", costLocationId: "embilipitiya", locationLabel: "Embilipitiya" },
  { id: "util_electricity_embilipitiya_3", utilityType: "electricity", accountNo: "5200501709", costLocationId: "embilipitiya", locationLabel: "Embilipitiya" },
  { id: "util_electricity_godagama", utilityType: "electricity", accountNo: "4104213306", costLocationId: "godagama", locationLabel: "Godagama" },
  { id: "util_electricity_kanabandi_ara_1", utilityType: "electricity", accountNo: "6414424706", costLocationId: "kanabandi_ara", locationLabel: "Kanabandi Ara" },
  { id: "util_electricity_kanabandi_ara_2", utilityType: "electricity", accountNo: "6425105305", costLocationId: "kanabandi_ara", locationLabel: "Kanabandi Ara" },
  { id: "util_electricity_batatha_1", utilityType: "electricity", accountNo: "6216476408", costLocationId: "batatha", locationLabel: "Batatha" },
  { id: "util_electricity_batatha_2", utilityType: "electricity", accountNo: "6210727107", costLocationId: "batatha", locationLabel: "Batatha" },
  { id: "util_electricity_directors_1", utilityType: "electricity", accountNo: "105059603", costLocationId: "head_office", locationLabel: "Directors" },
  { id: "util_electricity_directors_2", utilityType: "electricity", accountNo: "4207399801", costLocationId: "head_office", locationLabel: "Directors" },

  // Water
  { id: "util_water_batatha_1", utilityType: "water", accountNo: "32/06/010/009/14", costLocationId: "batatha", locationLabel: "Batatha" },
  { id: "util_water_batatha_2", utilityType: "water", accountNo: "32/06/010/017/14", costLocationId: "batatha", locationLabel: "Batatha" },
  { id: "util_water_embilipitiya", utilityType: "water", accountNo: "23/06/060/046/15", costLocationId: "embilipitiya", locationLabel: "Embilipitiya" },
  { id: "util_water_godagama", utilityType: "water", accountNo: "10/35/006/067/12", costLocationId: "godagama", locationLabel: "Godagama" },
  { id: "util_water_kanabandi_ara", utilityType: "water", accountNo: "23/06/101/155/14", costLocationId: "kanabandi_ara", locationLabel: "Kanabandi Ara" },
  { id: "util_water_directors_1", utilityType: "water", accountNo: "07437701", costLocationId: "head_office", locationLabel: "Directors" },
  { id: "util_water_directors_2", utilityType: "water", accountNo: "04366087", costLocationId: "head_office", locationLabel: "Directors" },

  // Telephone
  { id: "util_telephone_head_office", utilityType: "telephone", accountNo: "011-2862324", costLocationId: "head_office", locationLabel: "Head Office" },
  { id: "util_telephone_batatha", utilityType: "telephone", accountNo: "0472-226277", costLocationId: "batatha", locationLabel: "Batatha" },
  { id: "util_telephone_embilipitiya", utilityType: "telephone", accountNo: "0472-230313", costLocationId: "embilipitiya", locationLabel: "Embilipitiya" },
  { id: "util_telephone_godagama", utilityType: "telephone", accountNo: "0112-751291", costLocationId: "godagama", locationLabel: "Godagama" },
  { id: "util_telephone_directors_1", utilityType: "telephone", accountNo: "011-2793250", costLocationId: "head_office", locationLabel: "Directors" },
  { id: "util_telephone_directors_2", utilityType: "telephone", accountNo: "011-2775100", costLocationId: "head_office", locationLabel: "Directors" },
  { id: "util_telephone_directors_3", utilityType: "telephone", accountNo: "011-2187945", costLocationId: "head_office", locationLabel: "Directors" },
];

const SALARY_CATEGORIES = [
  { id: "consultants", name: "Consultants", applicable: { head_office: true, godagama: false, balangoda: false, kanabandi_ara: false, batatha: false, embilipitiya: false } },
  // Head-Office-only per user request (2026-09-09): entered once at HO, then
  // apportioned to sites by production volume via the existing HO pool mechanism
  // (same apportionment productCostBreakdown() already does for HO salaries/petty
  // cash/utility - no cost-engine change needed, just applicable: head_office only).
  { id: "directors_remuneration", name: "Directors Remuneration", applicable: { head_office: true, godagama: false, balangoda: false, kanabandi_ara: false, batatha: false, embilipitiya: false } },
  { id: "staff_salaries", name: "Staff Salaries", applicable: { head_office: true, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
  { id: "wages_production", name: "Wages- Production Labours", applicable: { head_office: false, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
  { id: "drivers", name: "Salaries- Drivers", applicable: { head_office: false, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
  { id: "security", name: "Salaries- Security Staff", applicable: { head_office: false, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
  { id: "wages_company", name: "Wages- Company Labours", applicable: { head_office: true, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
  // Moved to Head-Office-only per user request (2026-09-09): previously entered per
  // site too; now entered once at HO and absorbed into all sites via HO apportionment.
  { id: "epf_etf", name: "EPF and ETF Contribution", applicable: { head_office: true, godagama: false, balangoda: false, kanabandi_ara: false, batatha: false, embilipitiya: false } },
  // Moved to Head-Office-only per user request (2026-09-09): previously entered per
  // site (Godagama/Embilipitiya only); now entered once at HO and absorbed into all
  // sites via HO apportionment, renamed to match.
  { id: "welders", name: "Group Welders Salaries", applicable: { head_office: true, godagama: false, balangoda: false, kanabandi_ara: false, batatha: false, embilipitiya: false } },
  { id: "extra_work", name: "Extra Work Cost", applicable: { head_office: false, godagama: true, balangoda: true, kanabandi_ara: true, batatha: true, embilipitiya: true } },
];

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/(^_|_$)/g, "");
}

// ---------------------------------------------------------------------------
// Standard Cost Computation reference data, sourced from Prompt.docx.
// "Std" rates are fixed catalog rates (same every month) unless the user edits
// them; only material prices and quality-incentive rates flex month to month,
// exactly as they already do for Actual costing (they are reused as-is here).
// ---------------------------------------------------------------------------

// Note 4: standard direct-labor cost per pole (Rs.), fixed regardless of site.
const STD_LABOR_RATES = {
  "9m_500kg": { bending: 400, binding: 400, concreting: 1900, mixing: 1090.0 },
  "10m_225kg": { bending: 300, binding: 300, concreting: 1800, mixing: 784.8 },
  "11m_350kg": { bending: 450, binding: 450, concreting: 2150, mixing: 1329.8 },
  "11m_500kg": { bending: 450, binding: 450, concreting: 2450, mixing: 1417.0 },
  "11m_850kg": { bending: 600, binding: 600, concreting: 2950, mixing: 1853.0 },
  "13m_500kg": { bending: 500, binding: 500, concreting: 2950, mixing: 1853.0 },
  "13m_850kg": { bending: 600, binding: 600, concreting: 3600, mixing: 2616.0 },
};

// Note 6: standard machine cost per pole (Rs.), fixed regardless of site.
const STD_MACHINE_RATES = {
  "9m_500kg": { lineReleasing: 1407, loading: 355, unloading: 355 },
  "10m_225kg": { lineReleasing: 1407, loading: 363, unloading: 363 },
  "11m_350kg": { lineReleasing: 1470, loading: 408, unloading: 408 },
  "11m_500kg": { lineReleasing: 1510, loading: 500, unloading: 500 },
  "11m_850kg": { lineReleasing: 1575, loading: 850, unloading: 850 },
  "13m_500kg": { lineReleasing: 1600, loading: 407, unloading: 407 },
  "13m_850kg": { lineReleasing: 1600, loading: 1200, unloading: 1200 },
};

// Note 8: standard "Other Overhead Charges" per pole, Rs., varies by site.
// Balangoda (added 2026-11-28) starts at Godagama's rates - edit them on Std Cost
// Rates once Balangoda's own rate card is known. Updated 2026-09-15 per user's revised rate card; 10M-225KG (discontinued)
// intentionally kept at its old rate since it wasn't part of the revised table and no
// longer appears in the Std Cost Catalog anyway - only kept so any past month that
// actually produced it still costs out consistently with how it always has.
const STD_OVERHEAD_RATES = {
  "9m_500kg": { godagama: 9873, balangoda: 9873, kanabandi_ara: 9965, batatha: 10679, embilipitiya: 8954 },
  "10m_225kg": { godagama: 10224, balangoda: 10224, kanabandi_ara: 8626, embilipitiya: 2978, batatha: 8952 },
  "11m_350kg": { godagama: 11848, balangoda: 11848, kanabandi_ara: 11958, batatha: 12815, embilipitiya: 10745 },
  "11m_500kg": { godagama: 12836, balangoda: 12836, kanabandi_ara: 12955, batatha: 13883, embilipitiya: 11640 },
  "11m_850kg": { godagama: 16785, balangoda: 16785, kanabandi_ara: 16941, batatha: 18155, embilipitiya: 15222 },
  "13m_500kg": { godagama: 16785, balangoda: 16785, kanabandi_ara: 16941, batatha: 18155, embilipitiya: 15222 },
  "13m_850kg": { godagama: 23696, balangoda: 23696, kanabandi_ara: 23917, batatha: 25631, embilipitiya: 21490 },
};

// Note 9: fixed average bidding/selling price per pole, Rs. - same figure regardless
// of which site produced it (unlike STD_OVERHEAD_RATES above). Used only to show a
// Margin (bidding price - actual unit cost) on the Std vs Actual Cost Comparison
// report - added 2026-09-15 per user's rate card. 10M-225KG (discontinued) has no
// bidding price since it's no longer sold; costEngine.js treats a missing entry as
// "no bidding price available" rather than 0, so that product's Margin/Bidding Price
// show as not-applicable instead of a nonsensical negative margin.
const AVG_BIDDING_PRICES = {
  "9m_500kg": 74900,
  "11m_350kg": 92900,
  "11m_500kg": 103500,
  "11m_850kg": 137000,
  "13m_500kg": 156900,
  "13m_850kg": 181500,
};

// Bar-bending-schedule drawings (Note: "refer attached images"), one PNG per
// product, extracted from Prompt.docx and stored under data/reinforcement-drawings.
// 10M-225KG has no drawing in the source document.
const REINFORCEMENT_DRAWINGS = {
  "9m_500kg": "9m_500kg.png",
  "10m_225kg": null,
  "11m_350kg": "11m_350kg.png",
  "11m_500kg": "11m_500kg.png",
  "11m_850kg": "11m_850kg.png",
  "13m_500kg": "13m_500kg.png",
  "13m_850kg": "13m_850kg.png",
};

// ---------------------------------------------------------------------------
// Per-product unit cost computation reference data, sourced from Prompt 2.docx
// (review comments). Replaces the old blended "site total cost / units produced"
// model with a real per-product unit cost - see costEngine.js productCostBreakdown().
// ---------------------------------------------------------------------------

// These specific salary categories are "direct labor" and get allocated to products
// by volume share; every other salary category becomes part of the overhead pool.
// Wages- Company Labours moved to Overhead per user request (2026-08-24) - it no
// longer counts as a direct-labor category, so it now falls into the "everything
// else" overhead pool in costEngine.js's classification.
// The lines a standard unit overhead is made of (per pole, per site and pole type).
// Head Office Contribution = Head Office salaries + utilities + main cash expenses.
const STD_OVERHEAD_LINES = [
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
// Lines used before 2026-11-29 (kept only so older figures can be converted).
const OLD_STD_OVERHEAD_KEYS = ["drivers", "siteUtility", "hoContribution"];

// The 7 indirect-expense groups (Indirect Expenses page). stdKey = the matching std
// overhead line, so budget and actual can be compared group by group.
const INDIRECT_GROUPS = [
  { id: "staff", label: "Staff salaries", stdKey: "staffSalaries" },
  { id: "batching", label: "Batching plant operator / helper", stdKey: "batchingOperator" },
  { id: "utility", label: "Utility charges", stdKey: "utility" },
  { id: "hoPetty", label: "Head office petty cash / main cash", stdKey: "hoPettyCash" },
  { id: "security", label: "Security salaries", stdKey: "security" },
  { id: "finance", label: "Finance cost", stdKey: "financeCost" },
  { id: "welders", label: "Group welders salaries", stdKey: "welders" },
  { id: "depreciation", label: "Depreciation allowance", stdKey: "depreciation" },
  { id: "labour", label: "Indirect labour (company)", stdKey: "companyLabour" },
];
// Which group a salary category belongs to (everything else is Staff salaries).
function salaryGroupOf(categoryId) {
  return categoryId === "security" ? "security" : categoryId === "welders" ? "welders" : "staff";
}

const DIRECT_LABOR_SALARY_CATEGORY_IDS = [
  "wages_production",
];

// Alternate purchasing/pricing units per material, so the Material Prices screen can
// show/enter a price in whichever unit is convenient. Convention: "factor" = how many
// of the material's STANDARD unit (see MATERIALS above) equal 1 of the listed UOM,
// i.e. stdQty = qtyInThisUOM x factor. The standard unit itself always has factor 1.
//
// One correction from the source table: Chemical's "Barrels" factor was given as
// 0.005, which (taken literally as this same convention) would mean 1 barrel = 0.005
// litres - not physically sensible. Every other row in the source table checks out
// against real-world reference sizes (a 50kg cement bag, a 200-litre oil drum, exact
// feet-to-metre conversions), and Mould Oil - another liquid stored in standard
// drums - gives 1 barrel = 200 litres. Reading 0.005 as the reciprocal (1/200) of
// that same 200-litre drum, we use 200 here too. Flagged for the user to correct via
// the editable UOM settings if their chemical drum size is actually different.
//
// hts/tor_bar/ms_rods revised (2026-11-05): standard unit is now Kg (was Meter), and
// Meter/Feet are no longer used anywhere in calculations. HTS has no alternate unit
// (Kg is the only unit used for it). Tor Bar and MS Rods keep "Rods" as an alternate
// unit - factor = Kg per rod, using the real confirmed weight per rod (3.7 Kg for a
// 6m Tor Bar, 1.221 Kg for a 5.5m MS Rod), replacing the old Meter-based factors that
// didn't follow a consistent convention against each other (flagged repeatedly before
// this fix). Binding Wire has no alternate unit - Kg only.
const MATERIAL_UOM_CONVERSIONS = {
  sand: { Cube: 4000 },
  metal: { Cube: 4200 },
  cement: { Bag: 50 },
  // Chemical, Mould Oil, Binding Wire: no alternate purchasing unit - their standard
  // unit is the only one shown/entered on the Material Prices screen.
  chemical: {},
  mould_oil: {},
  binding_wire: {},
  hts: {},
  tor_bar: { Rods: 3.7 },
  ms_rods: { Rods: 1.221 },
};

module.exports = {
  SITES,
  HEAD_OFFICE,
  ALL_LOCATIONS,
  MATERIALS,
  PRODUCTS,
  DEFAULT_MATERIAL_PRICES,
  DEFAULT_TRANSPORT_SETTINGS,
  PETTY_CASH_CATEGORIES,
  SITE_CAPACITY,
  MIX_DESIGN_PER_M3,
  MIXING_FORMULA,
  STD_OVERHEAD_INPUTS,
  DEFAULT_INDIRECT_EXPENSES,
  DEFAULT_PROVISION_PCT,
  TENDER_PETTY_CASH_BUDGET,
  TENDER_PETTY_CATEGORIES,
  SALARY_CATEGORIES,
  STD_LABOR_RATES,
  STD_MACHINE_RATES,
  STD_OVERHEAD_RATES,
  AVG_BIDDING_PRICES,
  REINFORCEMENT_DRAWINGS,
  DIRECT_LABOR_SALARY_CATEGORY_IDS,
  STD_OVERHEAD_LINES,
  OLD_STD_OVERHEAD_KEYS,
  INDIRECT_GROUPS,
  salaryGroupOf,
  MANUAL_MIXING_SITE_IDS,
  UTILITY_ACCOUNTS,
  MATERIAL_UOM_CONVERSIONS,
  slug,
};
