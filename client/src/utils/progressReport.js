import { api } from "../api";
import { buildCostComparisonPdf } from "./costComparisonPdf";

// The % completion progress report of a tender (budget for the poles produced vs the site's actuals), with signature spaces.
export async function printProgressReport(id, showToast) {
  try {
    const r = await api.siteReport(id);
    buildCostComparisonPdf(r.tender, r.reference, r.conversions, "progress");
    showToast("Progress report downloaded");
  } catch (e) { showToast(e.message, "error"); }
}
