// Tenký API klient: připojí Bearer token, řeší 401.
const TOKEN_KEY = "ems_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

/** Stáhne soubor z API s Bearer tokenem (Content-Disposition → název souboru). */
export async function download(path) {
  const headers = {}; const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(path, { headers });
  if (res.status === 401) { clearToken(); onUnauthorized(); throw new Error("Neautorizováno"); }
  if (!res.ok) { let d = res.statusText; try { d = (await res.json()).detail || d; } catch (e) {} throw new Error(typeof d === "string" ? d : JSON.stringify(d)); }
  const cd = res.headers.get("Content-Disposition") || ""; const m = /filename="?([^";]+)"?/.exec(cd);
  const blob = await res.blob(); const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = m ? m[1] : "soubor"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { clearToken(); onUnauthorized(); throw new Error("Neautorizováno"); }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail || detail; } catch (e) {}
    if (typeof detail !== "string") detail = JSON.stringify(detail);
    throw new Error(detail);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  login: (username, password) => request("/api/auth/login", { method: "POST", body: { username, password } }),
  me: () => request("/api/auth/me"),
  setTheme: (theme, custom, saved) => request("/api/auth/me/theme", { method: "PUT", body: { theme, custom, saved } }),
  getPrefs: () => request("/api/auth/me/prefs"),
  setPrefs: (prefs) => request("/api/auth/me/prefs", { method: "PUT", body: prefs }),
  changePassword: (old_password, new_password) => request("/api/auth/change-password", { method: "POST", body: { old_password, new_password } }),
  renewToken: () => request("/api/auth/renew", { method: "POST" }),
  logoutAll: () => request("/api/auth/logout-all", { method: "POST" }),
  forgotPassword: (email) => request("/api/auth/forgot-password", { method: "POST", body: { email } }),
  resetPassword: (token, new_password) => request("/api/auth/reset-password", { method: "POST", body: { token, new_password } }),
  devices: () => request("/api/devices"),
  latest: (id) => request(`/api/devices/${encodeURIComponent(id)}/latest`),
  history: (id, metric, minutes = 360, offset = 0) =>
    request(`/api/devices/${encodeURIComponent(id)}/history?metric=${metric}&minutes=${minutes}&offset=${offset}`),
  aggregate: (ids, metrics, minutes = 360, offset = 0) =>
    request(`/api/devices/aggregate?ids=${encodeURIComponent(ids.join(","))}&metrics=${metrics.join(",")}&minutes=${minutes}&offset=${offset}`),
  aggregateNow: (ids, loc) => request(`/api/devices/aggregate-now?ids=${encodeURIComponent(ids.join(","))}${loc != null ? `&loc=${loc}` : ""}`),
  listUsers: () => request("/api/admin/users"),
  listRoles: () => request("/api/admin/roles"),
  saveRole: (name, body) => request(`/api/admin/roles/${encodeURIComponent(name)}`, { method: "PUT", body }),
  createRole: (body) => request("/api/admin/roles", { method: "POST", body }),
  deleteRole: (name) => request(`/api/admin/roles/${encodeURIComponent(name)}`, { method: "DELETE" }),
  createUser: (u) => request("/api/admin/users", { method: "POST", body: u }),
  updateUser: (id, patch) => request(`/api/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  deleteUser: (id) => request(`/api/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
  sendReset: (id) => request(`/api/admin/users/${encodeURIComponent(id)}/send-reset`, { method: "POST" }),
  listModules: () => request("/api/admin/modules"),
  createModule: (m) => request("/api/admin/modules", { method: "POST", body: m }),
  updateModule: (id, patch) => request(`/api/admin/modules/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  deleteModule: (id) => request(`/api/admin/modules/${encodeURIComponent(id)}`, { method: "DELETE" }),
  controlModules: () => request("/api/control/modules"),
  setControlSources: (id, body) => request(`/api/control/modules/${id}/control-sources`,
    { method: "PUT", body }),
  setMpptDiag: (id, hours) => request(`/api/control/modules/${id}/mppt-diag`, { method: "PUT", body: { hours } }),
  setSelfHeal: (id, enabled) => request(`/api/control/modules/${id}/self-heal`,
    { method: "PUT", body: { enabled } }),
  enqueueCommand: (id, action, params = {}) =>
    request(`/api/control/${encodeURIComponent(id)}/command`, { method: "POST", body: { action, params } }),
  commandStatus: (cmdId) => request(`/api/control/command/${cmdId}`),
  scanRegisters: (id, body) => request(`/api/control/modules/${id}/scan`, { method: "POST", body }),
  listOutputs: () => request("/api/outputs"),
  syncEwelink: () => request("/api/outputs/sync-ewelink", { method: "POST" }),
  emsboxAll: () => request("/api/emsboxes"),
  emsboxOverview: () => request("/api/emsboxes/overview"),
  moduleDiagnostics: (id, hours = 24) => request(`/api/admin/modules/${id}/diagnostics?hours=${hours}`),
  evTimeline: (id, hours = 24) => request(`/api/admin/modules/${id}/ev-timeline?hours=${hours}`),
  evState: (loc) => request(`/api/localities/${loc}/ev/state`),
  evSessions: (loc, limit = 50) => request(`/api/localities/${loc}/ev/sessions?limit=${limit}`),
  evDaily: (loc, days = 31) => request(`/api/localities/${loc}/ev/daily?days=${days}`),
  evDailyMonth: (loc, month) => request(`/api/localities/${loc}/ev/daily?month=${month}`),
  carsAccounts: () => request("/api/cars/accounts"),
  carsAccountCreate: (body) => request("/api/cars/accounts", { method: "POST", body }),
  carsAccountDelete: (id) => request(`/api/cars/accounts/${id}`, { method: "DELETE" }),
  carsConnect: (id) => request(`/api/cars/accounts/${id}/connect`, { method: "POST" }),
  carsSync: (id) => request(`/api/cars/accounts/${id}/sync`, { method: "POST" }),
  carsVehicles: (loc) => request(`/api/cars/vehicles${loc ? `?locality_id=${loc}` : ""}`),
  carsVehiclePatch: (vin, body) => request(`/api/cars/vehicles/${vin}`, { method: "PATCH", body }),
  carsVehicleState: (vin) => request(`/api/cars/vehicles/${vin}/state`),
  btDefaults: (loc) => request(`/api/battery-test/${loc}/defaults`),
  btPrecheck: (loc, body) => request(`/api/battery-test/${loc}/precheck`, { method: "POST", body }),
  btStart: (loc, body) => request(`/api/battery-test/${loc}/start`, { method: "POST", body }),
  btAbort: (id) => request(`/api/battery-test/test/${id}/abort`, { method: "POST" }),
  btCurrent: (loc) => request(`/api/battery-test/${loc}/current`),
  btList: (loc) => request(`/api/battery-test/${loc}/list`),
  btGet: (id) => request(`/api/battery-test/test/${id}`),
  btAssess: (id, recompute) => request(`/api/battery-test/test/${id}/assess${recompute ? "?recompute=1" : ""}`),
  btBlocks: (mod) => request(`/api/battery-test/blocks/${encodeURIComponent(mod)}`),
  btBlocksSave: (mod, blocks) => request(`/api/battery-test/blocks/${encodeURIComponent(mod)}`, { method: "PUT", body: blocks }),
  btReport: (id, ext) => download(`/api/battery-test/test/${id}/report.${ext}`),
  btApply: (id) => request(`/api/battery-test/test/${id}/apply`, { method: "POST" }),
  btCurveClear: (mod) => request(`/api/battery-test/blocks/${encodeURIComponent(mod)}/curve`, { method: "DELETE" }),
  btEnergy: (loc) => request(`/api/battery-test/${loc}/energy`),
  bmsLocality: (loc) => request(`/api/bms/${loc}`),
  gridprot: (m) => request(`/api/gridprot/${encodeURIComponent(m)}`),
  gridprotWrite: (m, body) => request(`/api/gridprot/${encodeURIComponent(m)}/write`, { method: "POST", body }),
  gridprotRestore: (m, id, body) => request(`/api/gridprot/${encodeURIComponent(m)}/restore/${id}`, { method: "POST", body }),
  gridprotClock: (m) => request(`/api/gridprot/${encodeURIComponent(m)}/clock`, { method: "POST" }),
  rolePerms: () => request("/api/admin/role-perms"),
  setRolePerms: (role, perms) => request(`/api/admin/role-perms/${encodeURIComponent(role)}`, { method: "PUT", body: { perms } }),
  gridprotRefresh: (m) => request(`/api/gridprot/${encodeURIComponent(m)}/refresh`, { method: "POST" }),
  bmsLive: (moduleId) => request(`/api/bms/live/${encodeURIComponent(moduleId)}`, { method: "POST" }),
  bmsCellHistory: (m, n, hours) => request(`/api/bms/cell/${encodeURIComponent(m)}/${n}?hours=${hours}`),
  balDefaults: (m) => request(`/api/bms-balance/defaults/${encodeURIComponent(m)}`),
  balSaveDefaults: (m, params) => request(`/api/bms-balance/defaults/${encodeURIComponent(m)}`, { method: "PUT", body: { params } }),
  balStart: (body) => request("/api/bms-balance/start", { method: "POST", body }),
  balActive: (m) => request(`/api/bms-balance/active/${encodeURIComponent(m)}`),
  balHistory: (m) => request(`/api/bms-balance/history/${encodeURIComponent(m)}`),
  balRun: (id, since) => request(`/api/bms-balance/run/${id}${since ? `?since=${since}` : ""}`),
  balParams: (id, params) => request(`/api/bms-balance/run/${id}/params`, { method: "PUT", body: { params } }),
  balStop: (id) => request(`/api/bms-balance/run/${id}/stop`, { method: "POST" }),
  energyHistory: (loc, period, at) => request(`/api/localities/${loc}/energy-history?period=${period}${at ? `&at=${at}` : ""}`),
  carsMonth: (loc, month) => request(`/api/cars/month?month=${month}${loc ? `&locality_id=${loc}` : ""}`),
  carsSessions: (loc, q) => request(`/api/cars/sessions?${loc ? `locality_id=${loc}&` : ""}${q}`),
  carsRoles: () => request("/api/cars/roles"),
  carsGeoSettings: () => request("/api/cars/geo-settings"),
  carsGeoSettingsPut: (body) => request("/api/cars/geo-settings", { method: "PUT", body }),
  carsGeoRetry: () => request("/api/cars/geo-retry", { method: "POST" }),
  carsGeoPlaces: () => request("/api/cars/geo-places"),
  evSessionSetCar: (id, vin) => request(`/api/ev/sessions/${id}/car`, { method: "PUT", body: { vin } }),
  carsGeoPlaceAdd: (body) => request("/api/cars/geo-places", { method: "POST", body }),
  carsGeoPlaceDel: (id) => request(`/api/cars/geo-places/${id}`, { method: "DELETE" }),
  evMonth: (loc, month) => request(`/api/localities/${loc}/ev/month?month=${month}`),
  evDay: (loc, date) => request(`/api/localities/${loc}/ev/day?date=${date}`),
  evSessionsMonth: (loc, month) => request(`/api/localities/${loc}/ev/sessions?month=${month}&limit=500`),
  evSeries: (loc, hours = 24) => request(`/api/localities/${loc}/ev/series?hours=${hours}`),
  emsboxResetUiPassword: (id) => request(`/api/emsboxes/${id}/reset-localui-password`, { method: "POST" }),
  emsboxUpdateAgent: (id) => request(`/api/emsboxes/${id}/update-agent`, { method: "POST" }),
  emsboxActions: (id) => request(`/api/emsboxes/${id}/actions`),
  emsboxDetail: (id) => request(`/api/emsboxes/${id}/detail`),
  emsboxList: (locId) => request(`/api/localities/${locId}/emsboxes`),
  emsboxCreate: (locId, name) => request(`/api/localities/${locId}/emsboxes`, { method: "POST", body: { name } }),
  emsboxDelete: (boxId) => request(`/api/emsbox/${boxId}`, { method: "DELETE" }),
  alertRules: (locId) => request(`/api/localities/${locId}/alert-rules`),
  alertRuleCreate: (locId, body) => request(`/api/localities/${locId}/alert-rules`, { method: "POST", body }),
  alertRuleUpdate: (id, body) => request(`/api/alert-rules/${id}`, { method: "PUT", body }),
  alertRuleDelete: (id) => request(`/api/alert-rules/${id}`, { method: "DELETE" }),
  createOutput: (o) => request("/api/outputs", { method: "POST", body: o }),
  updateOutput: (id, patch) => request(`/api/outputs/${id}`, { method: "PUT", body: patch }),
  deleteOutput: (id) => request(`/api/outputs/${id}`, { method: "DELETE" }),
  testOutput: (id, on) => request(`/api/outputs/${id}/test`, { method: "POST", body: { on } }),
  unlockOutput: (id) => request(`/api/outputs/${id}/unlock`, { method: "POST" }),
  getMode: (id) => request(`/api/control/${encodeURIComponent(id)}/mode`),
  setBatteryMode: (id, body) => request(`/api/control/${encodeURIComponent(id)}/battery-mode`, { method: "POST", body }),
  getGlobalTheme: () => request("/api/settings/global-theme"),
  spotPlan: () => request("/api/control/spot-plan"),
  setGlobalTheme: (body) => request("/api/settings/global-theme", { method: "PUT", body }),

  controlAudit: (limit = 50, offset = 0, q = "", reads = 0) => request(`/api/control/audit?limit=${limit}&offset=${offset}&q=${encodeURIComponent(q)}&reads=${reads ? 1 : 0}`),
  getSpotRule: (id) => request(`/api/control/spot-rule/${encodeURIComponent(id)}`),
  setSpotRule: (id, body) => request(`/api/control/spot-rule/${encodeURIComponent(id)}`, { method: "PUT", body }),
  controlStates: (ids) => request(`/api/control/states?ids=${encodeURIComponent(ids)}`),
  getPlanner: (id) => request(`/api/planner/${id}`),
  hpState: (locId) => request(`/api/localities/${locId}/heat-pump/state`),
  hpDaily: (locId, days = 31) => request(`/api/localities/${locId}/heat-pump/daily?days=${days}`),
  hpRuns: (locId, limit = 50) => request(`/api/localities/${locId}/heat-pump/runs?limit=${limit}`),
  hpSeries: (locId, hours = 48, offsetH = 0) => request(`/api/localities/${locId}/heat-pump/series?hours=${hours}&offset_h=${offsetH}`),
  setPlannerConfig: (id, cfg) => request(`/api/planner/${id}/config`, { method: "PUT", body: cfg }),
  refreshPlanner: (id) => request(`/api/planner/${id}/refresh`, { method: "POST" }),
  plannerControlled: () => request(`/api/planner/controlled/devices`),
  contactList: () => request("/api/contact"),
  setContact: (id, s) => request(`/api/contact/${encodeURIComponent(id)}`, { method: "PUT", body: s }),
  contactSwitch: (id, on) => request(`/api/contact/${encodeURIComponent(id)}/switch?on=${on}`, { method: "POST" }),
  ewelinkDevices: () => request("/api/ewelink/devices"),
  ewelinkAuthUrl: () => request("/api/ewelink/auth-url"),
  ewelinkSwitch: (deviceid, on) => request("/api/ewelink/switch", { method: "POST", body: { deviceid, on } }),
  spot: () => request("/api/market/spot"),
  spotCurve: (days = 1, offsetDays = 0) => request(`/api/market/spot-curve?days=${days}&offset_days=${offsetDays}`),
  setManualPrice: (price) => request("/api/admin/market/manual", { method: "POST", body: { price } }),
  clearManualPrice: () => request("/api/admin/market/manual", { method: "DELETE" }),
  listRules: () => request("/api/automation"),
  createRule: (r) => request("/api/admin/automation", { method: "POST", body: r }),
  updateRule: (id, patch) => request(`/api/admin/automation/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  deleteRule: (id) => request(`/api/admin/automation/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listLocalities: () => request("/api/admin/localities"),
  localityBilling: (id) => request(`/api/localities/${id}/billing`),
  localityBillingDays: (id, month) => request(`/api/localities/${id}/billing/days?month=${month}`),
  plannerTimeRules: (id) => request(`/api/planner/${id}/time-rules`),
  plannerTimeRulesCheck: (id) => request(`/api/planner/${id}/time-rules/check`),
  getUiDefault: (key) => request(`/api/ui-defaults/${key}`),
  auditSnapshot: (locId) => request(`/api/localities/${locId}/audit/snapshot`),
  getUiPref: (key) => request(`/api/ui-prefs/${key}`),
  setUiPref: (key, value) => request(`/api/ui-prefs/${key}`, { method: "PUT", body: value }),
  delUiPref: (key) => request(`/api/ui-prefs/${key}`, { method: "DELETE" }),
  listUiIcons: () => request("/api/ui-icons"),
  deleteUiIcon: (id) => request(`/api/ui-icons/${id}`, { method: "DELETE" }),
  uploadUiIcon: async (element, blob, opts = {}) => {
    const fd = new FormData(); fd.append("file", blob, "clipboard.png");
    const q = `element=${encodeURIComponent(element)}&transparent=${opts.transparent === false ? "false" : "true"}&tol=${opts.tol ?? 40}`;
    const r = await fetch(`/api/ui-icons?${q}`,
      { method: "POST", body: fd, headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) { let d = ""; try { d = (await r.json()).detail; } catch {} throw new Error(d || `HTTP ${r.status}`); }
    return r.json();
  },
  setUiDefault: (key, value) => request(`/api/ui-defaults/${key}`, { method: "PUT", body: value }),
  plannerTimeRuleCreate: (id, body) => request(`/api/planner/${id}/time-rules`, { method: "POST", body }),
  plannerTimeRuleUpdate: (id, rid, body) => request(`/api/planner/${id}/time-rules/${rid}`, { method: "PUT", body }),
  plannerTimeRuleDelete: (id, rid) => request(`/api/planner/${id}/time-rules/${rid}`, { method: "DELETE" }),
  localityOutages: (id) => request(`/api/localities/${id}/outages`),
  alerts: () => request("/api/alerts"),
  setNotifyChannels: (email, browser) => request("/api/auth/me/notify", { method: "PUT", body: { email, browser } }),
  testNotification: () => request("/api/alerts/test", { method: "POST" }),
  refreshOutages: (id) => request(`/api/admin/localities/${id}/outages/refresh`, { method: "POST" }),
  setBilling: (id, settings) => request(`/api/admin/localities/${id}/billing`, { method: "PUT", body: settings }),
  createLocality: (l) => request("/api/admin/localities", { method: "POST", body: l }),
  updateLocality: (id, patch) => request(`/api/admin/localities/${id}`, { method: "PATCH", body: patch }),
  geocode: (q) => request(`/api/forecast/geocode?q=${encodeURIComponent(q)}`),
  dataDiag: () => request("/api/admin/data-diag"),
  cellAlertGet: (id) => request(`/api/localities/${id}/cell-alert`),
  cellAlertPut: (id, body) => request(`/api/localities/${id}/cell-alert`, { method: "PUT", body }),
  cellRanking: (id, minutes, offset = 0) => request(`/api/localities/${id}/cell-ranking?minutes=${minutes}&offset=${offset}`),
  cellAlertCheck: (id, notify = false) => request(`/api/localities/${id}/cell-alert/check?notify=${notify ? 1 : 0}`, { method: "POST" }),
  forecastBlocks: (id) => request(`/api/forecast/${id}/blocks`),
  setForecastBlocks: (id, blocks) => request(`/api/forecast/${id}/blocks`, { method: "PUT", body: { blocks } }),
  forecastData: (id) => request(`/api/forecast/${id}`),
  refreshForecast: (id) => request(`/api/forecast/${id}/refresh`, { method: "POST" }),
  darkFloorGet: (id) => request(`/api/forecast/${id}/dark-floor`),
  darkFloorPut: (id, body) => request(`/api/forecast/${id}/dark-floor`, { method: "PUT", body }),
  getTariff: (id) => request(`/api/pricing/${id}/tariff`),
  addTariff: (id, t) => request(`/api/pricing/${id}/tariff`, { method: "POST", body: t }),
  deleteTariff: (vid) => request(`/api/pricing/tariff/${vid}`, { method: "DELETE" }),
  deleteLocality: (id) => request(`/api/admin/localities/${id}`, { method: "DELETE" }),
  assignUser: (id, user_id) => request(`/api/admin/localities/${id}/users`, { method: "POST", body: { user_id } }),
  unassignUser: (id, user_id) => request(`/api/admin/localities/${id}/users/${user_id}`, { method: "DELETE" }),
  setUserNotify: (id, user_id, payload) => request(`/api/admin/localities/${id}/users/${user_id}/notify`, { method: "PUT", body: payload }),
  assignDevice: (id, module_id) => request(`/api/admin/localities/${id}/devices`, { method: "POST", body: { module_id } }),
  unassignDevice: (id, module_id) => request(`/api/admin/localities/${id}/devices/${encodeURIComponent(module_id)}`, { method: "DELETE" }),
};
