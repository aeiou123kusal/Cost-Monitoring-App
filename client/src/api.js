const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("sb-logged-out"));
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body;
}

export const api = {
  qualityDocs: () => request("/quality-docs"),
  setQualityDoc: (id, b) => request(`/quality-docs/${id}`, { method: "POST", body: JSON.stringify(b) }),
  removeQualityDoc: (id) => request(`/quality-docs/${id}`, { method: "DELETE" }),
  users: () => request("/users"),
  addUser: (b) => request("/users", { method: "POST", body: JSON.stringify(b) }),
  addLevel: (b) => request("/users/levels", { method: "POST", body: JSON.stringify(b) }),
  resetUserPassword: (id, password) => request(`/users/${id}/password`, { method: "POST", body: JSON.stringify({ password }) }),
  removeUser: (id) => request(`/users/${id}`, { method: "DELETE" }),
  authConfig: () => request("/auth/config"),
  googleLogin: (credential) => request("/auth/google", { method: "POST", body: JSON.stringify({ credential }) }),
  setUserEmail: (id, email) => request(`/users/${id}/email`, { method: "POST", body: JSON.stringify({ email }) }),
  switchList: () => request("/auth/switch"),
  switchUser: (username) => request("/auth/switch", { method: "POST", body: JSON.stringify({ username }) }),
  me: () => request("/auth/me"),
  login: (username, password) => request("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => request("/auth/logout", { method: "POST" }),
  changePassword: (current, next) => request("/auth/password", { method: "POST", body: JSON.stringify({ current, next }) }),
  ping: () => request("/progress/ping"),
  saveCriteria: (body) => request("/progress/criteria", { method: "PUT", body: JSON.stringify(body) }),
  addVehicle: (body) => request("/progress/vehicles", { method: "POST", body: JSON.stringify(body) }),
  setVehicle: (id, active) => request(`/progress/vehicles/${id}`, { method: "PUT", body: JSON.stringify({ active }) }),
  deleteVehicle: (id) => request(`/progress/vehicles/${id}`, { method: "DELETE" }),
  addLoad: (tid, body) => request(`/progress/tenders/${tid}/loads`, { method: "POST", body: JSON.stringify(body) }),
  deleteLoad: (tid, id) => request(`/progress/tenders/${tid}/loads/${id}`, { method: "DELETE" }),
  approveLine: (body) => request("/progress/beds/approve", { method: "POST", body: JSON.stringify(body) }),
  cancelApproval: (id) => request(`/progress/beds/approve/${id}`, { method: "DELETE" }),
  removeFromStack: (body) => request("/progress/stack/remove", { method: "POST", body: JSON.stringify(body) }),
  archiveTender: (id, archived) => request(`/progress/tenders/${id}/archive`, { method: "POST", body: JSON.stringify({ archived }) }),
  uploadTestFile: (q, file) => request(`/progress/files?${new URLSearchParams(q)}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file }),
  deleteTestFile: (id) => request(`/progress/files/${id}`, { method: "DELETE" }),
  saveSiteCost: (id, body) => request(`/progress/tenders/${id}/cost`, { method: "POST", body: JSON.stringify(body) }),
  siteCostStatus: (id, body) => request(`/progress/tenders/${id}/cost/status`, { method: "POST", body: JSON.stringify(body) }),
  resetBeds: (body) => request("/progress/beds/reset", { method: "POST", body: JSON.stringify(body) }),
  markBed: (body) => request("/progress/beds/mark", { method: "POST", body: JSON.stringify(body) }),
  bedPole: (body) => request("/progress/beds/pole", { method: "POST", body: JSON.stringify(body) }),
  reference: () => request("/reference"),
  addPettyCashCategory: (name) => request("/reference/petty-cash-categories", { method: "POST", body: JSON.stringify({ name }) }),
  addTenderPettyCategory: (name) => request("/reference/tender-petty-categories", { method: "POST", body: JSON.stringify({ name }) }),
  removeTenderPettyCategory: (id) => request(`/reference/tender-petty-categories/${id}`, { method: "DELETE" }),
  removePettyCashCategory: (id) => request(`/reference/petty-cash-categories/${id}`, { method: "DELETE" }),

  months: () => request("/months"),
  createMonth: (year, month) => request("/months", { method: "POST", body: JSON.stringify({ year, month }) }),
  deleteMonth: (id) => request(`/months/${id}`, { method: "DELETE" }),

  materialPrices: (monthId) => request(`/material-prices/${monthId}`),
  saveMaterialPrices: (monthId, rows) => request(`/material-prices/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),
  resetMaterialPrices: (monthId) => request(`/material-prices/${monthId}/reset-defaults`, { method: "POST" }),

  incentives: (monthId) => request(`/incentives/${monthId}`),
  saveIncentives: (monthId, rows) => request(`/incentives/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),

  transportSettings: (monthId) => request(`/transport-settings/${monthId}`),
  saveTransportSettings: (monthId, rows) => request(`/transport-settings/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),

  production: (monthId) => request(`/production/${monthId}`),
  saveProduction: (monthId, rows) => request(`/production/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),

  pettyCash: (monthId) => request(`/petty-cash/${monthId}`),
  savePettyCash: (monthId, rows) => request(`/petty-cash/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),

  salaries: (monthId) => request(`/salaries/${monthId}`),
  saveSalaries: (monthId, rows) => request(`/salaries/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),

  utility: (monthId) => request(`/other-costs/utility/${monthId}`),
  saveUtility: (monthId, rows) => request(`/other-costs/utility/${monthId}`, { method: "PUT", body: JSON.stringify(rows) }),
  addUtilityAccount: (payload) => request("/reference/utility-accounts", { method: "POST", body: JSON.stringify(payload) }),
  removeUtilityAccount: (id) => request(`/reference/utility-accounts/${id}`, { method: "DELETE" }),

  summary: (monthId) => request(`/summary/${monthId}`),
  breakdown: (monthId) => request(`/summary/${monthId}/breakdown`),
  reportProduction: (monthId) => request(`/summary/${monthId}/reports/production`),
  reportPettyCash: (monthId) => request(`/summary/${monthId}/reports/petty-cash`),
  reportSalaries: (monthId) => request(`/summary/${monthId}/reports/salaries`),
  reportUtility: (monthId) => request(`/summary/${monthId}/reports/utility`),
  reportHoSummary: (monthId) => request(`/summary/${monthId}/reports/ho-summary`),
  reportMaterialConsumption: (monthId) => request(`/summary/${monthId}/reports/material-consumption`),

  stdOverheadInputs: () => request("/std-cost/overhead-inputs"),
  saveStdOverheadInputs: (body) => request("/std-cost/overhead-inputs", { method: "PUT", body: JSON.stringify(body) }),
  applyStdOverheadInputs: () => request("/std-cost/overhead-inputs/apply", { method: "POST" }),
  siteCapacity: () => request("/site-capacity"),
  saveSiteCapacity: (rows) => request("/site-capacity", { method: "PUT", body: JSON.stringify(rows) }),

  stdCostReference: () => request("/std-cost/reference"),
  saveStdLaborRates: (rows) => request("/std-cost/labor-rates", { method: "PUT", body: JSON.stringify(rows) }),
  saveStdMachineRates: (rows) => request("/std-cost/machine-rates", { method: "PUT", body: JSON.stringify(rows) }),
  saveStdOverheadRates: (rows) => request("/std-cost/overhead-rates", { method: "PUT", body: JSON.stringify(rows) }),
  stdCostCatalog: (monthId) => request(`/std-cost/${monthId}/catalog`),
  stdVsActualCompare: (monthId) => request(`/std-cost/${monthId}/compare`),
  reinforcementRequirement: (productId) => request(`/std-cost/reinforcement/${productId}`),

  settings: () => request("/settings"),
  saveUomConversions: (materialId, conversions) => request(`/settings/uom-conversions/${materialId}`, { method: "PUT", body: JSON.stringify(conversions) }),

  tenders: () => request("/tenders"),
  createTender: (payload) => request("/tenders", { method: "POST", body: JSON.stringify(payload) }),
  deleteTender: (id) => request(`/tenders/${id}`, { method: "DELETE" }),
  completeTender: (id) => request(`/tenders/${id}/complete`, { method: "POST" }),
  reopenTender: (id) => request(`/tenders/${id}/reopen`, { method: "POST" }),
  tenderEntries: (tenderId) => request(`/tender-entries?tenderId=${tenderId}`),
  saveTenderRecords: (id, payload) => request(`/tenders/${id}/records`, { method: "PUT", body: JSON.stringify(payload) }),
  progress: () => request("/progress"),
  progressDashboard: () => request("/progress/dashboard"),
  saveSiteProgress: (id, body) => request(`/progress/tenders/${id}/site-progress`, { method: "POST", body: JSON.stringify(body) }),
  siteReport: (id) => request(`/progress/tenders/${id}/site-report`),
  progressReport: (q) => request(`/progress/report?${new URLSearchParams(q)}`),
  saveProgressLog: (body) => request("/progress/logs", { method: "POST", body: JSON.stringify(body) }),
  deleteProgressLog: (id) => request(`/progress/logs/${id}`, { method: "DELETE" }),
  saveBed: (id, body) => request(`/progress/beds/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  releaseLine: (body) => request(`/progress/beds/release`, { method: "POST", body: JSON.stringify(body) }),
  undoRelease: (id) => request(`/progress/beds/releases/${id}`, { method: "DELETE" }),
  tenderBackup: (id) => request(`/progress/tenders/${id}/backup`),
  removeFinishedTender: (id) => request(`/progress/tenders/${id}/remove`, { method: "POST", body: "{}" }),
  saveTenderProgress: (id, body) => request(`/progress/tenders/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  indirectSetup: () => request("/indirect-setup"),
  saveIndirectSettings: (body) => request("/indirect-setup/settings", { method: "PUT", body: JSON.stringify(body) }),
  saveHoCommon: (id, body) => request(id ? `/indirect-setup/ho-common/${id}` : "/indirect-setup/ho-common", { method: id ? "PUT" : "POST", body: JSON.stringify(body) }),
  deleteHoCommon: (id) => request(`/indirect-setup/ho-common/${id}`, { method: "DELETE" }),
  saveSiteIndirect: (id, body) => request(id ? `/indirect-setup/site-indirect/${id}` : "/indirect-setup/site-indirect", { method: id ? "PUT" : "POST", body: JSON.stringify(body) }),
  deleteSiteIndirect: (id) => request(`/indirect-setup/site-indirect/${id}`, { method: "DELETE" }),
  applyIndirectToStd: () => request("/indirect-setup/apply", { method: "POST" }),
  indirectExpenses: () => request("/indirect-expenses"),
  addIndirectExpense: (payload) => request("/indirect-expenses", { method: "POST", body: JSON.stringify(payload) }),
  updateIndirectExpense: (id, payload) => request(`/indirect-expenses/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteIndirectExpense: (id) => request(`/indirect-expenses/${id}`, { method: "DELETE" }),
  saveProvisionPct: (pct) => request("/indirect-expenses/provision", { method: "PUT", body: JSON.stringify({ pct }) }),
  dashboard: (monthId) => request(`/dashboard/${monthId}`),
};
