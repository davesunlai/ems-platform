// Sdílené definice veličin — používá je editace modulu i dashboard.

export const MAX_TRACKED = 20;

export const METRIC_LABEL = {
  pv_power: "FVE výkon", load_power: "Spotřeba", grid_power: "Síť",
  battery_power: "Baterie výkon (Σ)", battery_soc: "Baterie SoC (Ø)",
  battery_soc_1: "Baterie 1 SoC", battery_soc_2: "Baterie 2 SoC",
  battery_voltage_1: "Baterie 1 napětí", battery_voltage_2: "Baterie 2 napětí",
  battery_current_1: "Baterie 1 proud", battery_current_2: "Baterie 2 proud",
  battery_power_1: "Baterie 1 výkon", battery_power_2: "Baterie 2 výkon",
  battery_soh_1: "Baterie 1 SOH", battery_soh_2: "Baterie 2 SOH",
  battery_temp_1: "Baterie 1 teplota", battery_temp_2: "Baterie 2 teplota",
  energy_today: "FVE dnes", energy_pv_total: "FVE celkem",
  energy_import: "Import celkem", energy_export: "Export celkem",
  grid_voltage_l1: "Síť napětí L1", grid_voltage_l2: "Síť napětí L2", grid_voltage_l3: "Síť napětí L3",
  pv_voltage_1: "MPPT 1 napětí", pv_current_1: "MPPT 1 proud", pv_power_1: "MPPT 1 výkon",
  pv_voltage_2: "MPPT 2 napětí", pv_current_2: "MPPT 2 proud", pv_power_2: "MPPT 2 výkon",
  pv_voltage_3: "MPPT 3 napětí", pv_current_3: "MPPT 3 proud", pv_power_3: "MPPT 3 výkon",
  pv_voltage_4: "MPPT 4 napětí", pv_current_4: "MPPT 4 proud", pv_power_4: "MPPT 4 výkon",
  battery_cell_vmin_1: "B1 článek min U", battery_cell_vmax_1: "B1 článek max U", battery_cell_tmin_1: "B1 článek min T", battery_cell_tmax_1: "B1 článek max T",
  battery_cell_nmin_1: "B1 č. článku min", battery_cell_nmax_1: "B1 č. článku max", battery_bms_current_1: "B1 proud BMS", battery_cycles_1: "B1 cykly",
  battery_bms_modules_1: "B1 modulů", battery_bms_cells_per_module_1: "B1 článků/modul",
  battery_cell_vmin_2: "B2 článek min U", battery_cell_vmax_2: "B2 článek max U", battery_cell_tmin_2: "B2 článek min T", battery_cell_tmax_2: "B2 článek max T",
  battery_cell_nmin_2: "B2 č. článku min", battery_cell_nmax_2: "B2 č. článku max", battery_bms_current_2: "B2 proud BMS", battery_cycles_2: "B2 cykly",
  battery_bms_modules_2: "B2 modulů", battery_bms_cells_per_module_2: "B2 článků/modul",
  backup_load_power: "Zátěž na záloze (backup)",
  meter_voltage_l1: "Elektroměr napětí L1", meter_voltage_l2: "Elektroměr napětí L2", meter_voltage_l3: "Elektroměr napětí L3",
  meter_current_l1: "Elektroměr proud L1", meter_current_l2: "Elektroměr proud L2", meter_current_l3: "Elektroměr proud L3",
  meter_power_l1: "Elektroměr výkon L1", meter_power_l2: "Elektroměr výkon L2", meter_power_l3: "Elektroměr výkon L3",
  meter_apparent_l1: "Elektroměr zdánlivý L1", meter_apparent_l2: "Elektroměr zdánlivý L2", meter_apparent_l3: "Elektroměr zdánlivý L3", meter_frequency: "Elektroměr frekvence",
  energy_bat_charge_today: "Nabito dnes (měnič)", energy_bat_discharge_today: "Vybito dnes (měnič)", energy_import_today: "Odběr dnes (měnič)",
  energy_export_today: "Dodávka dnes (měnič)", energy_load_today: "Spotřeba dnes (měnič)", energy_bat_charge_total: "Nabito celkem (měnič)",
  energy_bat_discharge_total: "Vybito celkem (měnič)", energy_import_total: "Odběr celkem (měnič)", energy_export_total: "Dodávka celkem (měnič)", energy_load_total: "Spotřeba celkem (měnič)",
  battery_power_inv: "Výkon baterie dle měniče (33149)", house_load_inv: "Zátěž domu dle měniče (33147)",
  inverter_ac_power: "AC výkon měniče (33079)", inverter_current_l1: "Proud měniče L1", inverter_current_l2: "Proud měniče L2",
  inverter_current_l3: "Proud měniče L3", inverter_fault: "Porucha měniče", inverter_op_status: "Provozní stav měniče (33121)", bms_voltage: "BMS napětí bloku", bms_current: "BMS proud", bms_soc: "BMS SoC", bms_cell_vmax: "BMS nejvyšší článek", bms_cell_vmin: "BMS nejnižší článek", bms_cell_nmax: "BMS číslo nejvyššího článku", bms_cell_nmin: "BMS číslo nejnižšího článku", bms_cell_delta_mv: "BMS rozptyl článků", bms_temp_max: "BMS teplota max", bms_temp_min: "BMS teplota min", inverter_fault_w1: "Fault slovo 1 (33116)", inverter_fault_w2: "Fault slovo 2 (33117)", inverter_fault_w3: "Fault slovo 3 (33118)", inverter_fault_w4: "Fault slovo 4 (33119)", inverter_fault_w5: "Fault slovo 5 (33120)", inverter_fault_w6: "Fault slovo 6 (33121)", inverter_state: "Stav měniče",
  active_power: "Činný výkon", reactive_power: "Jalový výkon",
  voltage: "Napětí", current: "Proud", frequency: "Frekvence", temperature: "Teplota měniče",
  aku_pump: "Čerpadlo AKU1↔2 (UVR)",
  ev_power: "Wallbox výkon", ev_current_l1: "Wallbox proud L1", ev_current_l2: "Wallbox proud L2", ev_current_l3: "Wallbox proud L3",
  ev_voltage_l1: "Wallbox napětí L1", ev_voltage_l2: "Wallbox napětí L2", ev_voltage_l3: "Wallbox napětí L3",
  ev_session_kwh: "Wallbox nabito (relace)", ev_energy_total: "Wallbox celkem", ev_car_state: "Wallbox stav auta",
  ev_amp_set: "Wallbox proud nastavený", ev_amp_allowed: "Wallbox proud povolený (acu)", ev_phase_mode: "Wallbox režim fází",
  ev_force: "Wallbox vynucení (frc)", ev_phases_active: "Wallbox fáze aktivní", ev_model_status: "Wallbox stav logiky",
  ev_error: "Wallbox chyba", ev_temp: "Wallbox teplota", ev_cable_limit: "Wallbox limit kabelu",
  uvr_o1: "UVR O1 čerpadlo podlaha", uvr_o2: "UVR O2", uvr_o3: "UVR O3 čerpadlo krb", uvr_o4: "UVR O4 čerpadlo radiátory", uvr_o5: "UVR O5",
  uvr_o6: "UVR O6 čerpadlo AKU1↔2", uvr_o7: "UVR O7 spirála GRID", uvr_o8: "UVR O8 spirála WATTr", uvr_o9: "UVR O9 wattrouter LT",
  uvr_d10: "UVR I10 Jablotron topení", uvr_d12: "UVR I12 Jablotron radiátory",
  gridprot_voltage_l1: "Ochrana napětí L1", gridprot_voltage_l2: "Ochrana napětí L2", gridprot_voltage_l3: "Ochrana napětí L3",
  gridprot_frequency: "Ochrana frekvence", gridprot_avg_l1: "Ochrana průměr L1", gridprot_avg_l2: "Ochrana průměr L2", gridprot_avg_l3: "Ochrana průměr L3",
  gridprot_status: "Ochrana vybavené stupně (0 = bez poruchy)", gridprot_pending: "Ochrana stupně mimo mez", gridprot_reconnect_s: "Ochrana čas do připojení", gridprot_temp: "Ochrana vnitřní teplota",
};

// název SVG ikony (viz components/Icon.jsx) podle veličiny
export function iconFor(k) {
  if (k === "energy_today") return "calendar";
  if (k === "grid_power") return "plug";
  if (k === "load_power") return "home";
  if (k === "pv_power") return "sun";
  if (k === "frequency") return "wave";
  if (k.startsWith("energy_")) return "chart";
  if (k === "temperature" || k.includes("temp")) return "thermo";
  if (k.includes("soh")) return "heart";
  if (k.includes("soc")) return "battery";
  if (k.includes("voltage")) return "gauge";
  if (k.includes("current")) return "wave";
  if (k.includes("power")) return "bolt";
  return "dot";
}

// Skupiny veličin (pořadí = pořadí zobrazení); každá má ikonu a seznam metrik.
export const METRIC_GROUPS = [
  { id: "fve", label: "FVE", icon: "sun", metrics: ["pv_power", "energy_today", "energy_pv_total", "energy_import", "energy_export"] },
  { id: "grid", label: "Síť", icon: "plug", metrics: ["grid_power", "grid_voltage_l1", "grid_voltage_l2", "grid_voltage_l3"] },
  { id: "inverter", label: "Měnič", icon: "sliders", metrics: ["active_power", "reactive_power", "frequency", "temperature", "load_power", "voltage", "current"] },
  { id: "battery", label: "Baterie — souhrn", icon: "battery", metrics: ["battery_soc", "battery_power"] },
  { id: "bat1", label: "Baterie 1", icon: "battery", metrics: ["battery_soc_1", "battery_voltage_1", "battery_current_1", "battery_power_1", "battery_soh_1", "battery_temp_1"] },
  { id: "bat2", label: "Baterie 2", icon: "battery", metrics: ["battery_soc_2", "battery_voltage_2", "battery_current_2", "battery_power_2", "battery_soh_2", "battery_temp_2"] },
  { id: "mppt", label: "🔬 MPPT (diagnostika, časově omezená)", icon: "sun", metrics: [
    "pv_voltage_1", "pv_current_1", "pv_power_1", "pv_voltage_2", "pv_current_2", "pv_power_2",
    "pv_voltage_3", "pv_current_3", "pv_power_3", "pv_voltage_4", "pv_current_4", "pv_power_4"] },
  { id: "cells", label: "🔋 Články baterie (BMS)", icon: "battery", metrics: [
    "battery_cell_vmin_1", "battery_cell_vmax_1", "battery_cell_tmin_1", "battery_cell_tmax_1", "battery_cell_nmin_1", "battery_cell_nmax_1",
    "battery_bms_current_1", "battery_cycles_1", "battery_bms_modules_1", "battery_bms_cells_per_module_1",
    "battery_cell_vmin_2", "battery_cell_vmax_2", "battery_cell_tmin_2", "battery_cell_tmax_2", "battery_cell_nmin_2", "battery_cell_nmax_2",
    "battery_bms_current_2", "battery_cycles_2", "battery_bms_modules_2", "battery_bms_cells_per_module_2"] },
  { id: "counters", label: "Čítače měniče (kWh)", icon: "chart", metrics: [
    "energy_bat_charge_today", "energy_bat_discharge_today", "energy_import_today", "energy_export_today", "energy_load_today",
    "energy_bat_charge_total", "energy_bat_discharge_total", "energy_import_total", "energy_export_total", "energy_load_total"] },
  { id: "ev", label: "🚗 Wallbox", icon: "bolt", metrics: ["ev_power", "ev_session_kwh", "ev_energy_total", "ev_car_state",
    "ev_amp_set", "ev_amp_allowed", "ev_phases_active", "ev_phase_mode", "ev_force", "ev_model_status", "ev_error",
    "ev_current_l1", "ev_current_l2", "ev_current_l3", "ev_voltage_l1", "ev_voltage_l2", "ev_voltage_l3", "ev_temp", "ev_cable_limit"] },
  { id: "tech", label: "Technické / křížové kontroly", icon: "sliders", metrics: [
    "inverter_state", "inverter_fault", "inverter_ac_power", "inverter_current_l1", "inverter_current_l2", "inverter_current_l3",
    "house_load_inv", "battery_power_inv", "backup_load_power"] },
  { id: "gridprot", label: "🛡 Síťová ochrana (UF300)", icon: "tower", metrics: [
    "gridprot_voltage_l1", "gridprot_voltage_l2", "gridprot_voltage_l3", "gridprot_frequency",
    "gridprot_avg_l1", "gridprot_avg_l2", "gridprot_avg_l3", "gridprot_status", "gridprot_pending", "gridprot_reconnect_s", "gridprot_temp"] },
  { id: "meter", label: "⚡ Elektroměr (CT) po fázích", icon: "tower", metrics: [
    "meter_voltage_l1", "meter_voltage_l2", "meter_voltage_l3", "meter_current_l1", "meter_current_l2", "meter_current_l3",
    "meter_power_l1", "meter_power_l2", "meter_power_l3", "meter_apparent_l1", "meter_apparent_l2", "meter_apparent_l3", "meter_frequency"] },
];

// Veličiny, které se NEPOČÍTAJÍ do limitu sledovaných (diagnostika a technické křížové kontroly —
// čtou se zdarma z už načtených bloků, slouží auditu/servisu, ne zákaznickému sledování).
export const DIAG_METRICS = new Set(METRIC_GROUPS.find((g) => g.id === "mppt").metrics);
export const TECH_METRICS = new Set(METRIC_GROUPS.filter((g) => ["tech", "cells", "counters"].includes(g.id)).flatMap((g) => g.metrics));
export const countsToLimit = (k) => !DIAG_METRICS.has(k) && !TECH_METRICS.has(k);
export const MPPT_ADAPTERS = ["solis:hybrid", "solis:generation"];
export const DIAG_HOURS = [[1, "1 h"], [6, "6 h"], [24, "24 h"], [72, "3 dny"], [168, "7 dní"], [720, "30 dní"]];

const _GROUP_OF = {};
METRIC_GROUPS.forEach((g) => g.metrics.forEach((m) => { _GROUP_OF[m] = g.id; }));
export const groupOf = (k) => _GROUP_OF[k] || "other";

// Rozdělí seznam přítomných metrik do skupin (zachová pořadí skupin i metrik).
export function groupMetrics(keys) {
  const present = new Set(keys);
  const out = METRIC_GROUPS
    .map((g) => ({ ...g, items: g.metrics.filter((m) => present.has(m)) }))
    .filter((g) => g.items.length);
  const known = new Set(METRIC_GROUPS.flatMap((g) => g.metrics));
  const other = keys.filter((k) => !known.has(k));
  if (other.length) out.push({ id: "other", label: "Ostatní", icon: "dot", items: other });
  return out;
}

// Kompletní katalog MĚŘENÝCH veličin podle adaptéru a typu.
export const METRIC_CATALOG = {
  "solis:hybrid": ["pv_power", "grid_power", "energy_pv_total", "energy_today", "temperature",
    "grid_voltage_l1", "grid_voltage_l2", "grid_voltage_l3",
    "battery_soc", "battery_power",
    "battery_soc_1", "battery_voltage_1", "battery_current_1", "battery_power_1", "battery_soh_1", "battery_temp_1",
    "battery_soc_2", "battery_voltage_2", "battery_current_2", "battery_power_2", "battery_soh_2", "battery_temp_2"],
  "solis:generation": ["pv_power", "grid_power", "energy_pv_total", "energy_today", "temperature",
    "grid_voltage_l1", "grid_voltage_l2", "grid_voltage_l3"],
  "solis:storage": ["battery_soc", "voltage", "current", "battery_power"],
  "solis:grid_point": ["grid_power"],
  "goe_charger:ev_charger": ["ev_power", "ev_session_kwh", "ev_energy_total", "ev_car_state", "ev_amp_set", "ev_amp_allowed",
    "ev_phases_active", "ev_model_status", "ev_error"],
};
export const metricsFor = (adapter, dtype, live) => {
  const cat = METRIC_CATALOG[`${adapter}:${dtype}`] || [];
  return [...cat, ...live.filter((k) => !cat.includes(k))];
};

// Katalog OVLÁDÁNÍ / KONFIGURACE (zápisová vrstva — zatím fáze C, příprava).
export const CONTROL_CATALOG = {
  "solis:hybrid": [
    { key: "work_mode", label: "Pracovní režim (Self-Use / nucený)", icon: "sliders" },
    { key: "force_charge", label: "Nucené nabíjení baterie", icon: "bolt" },
    { key: "force_discharge", label: "Nucené vybíjení do sítě", icon: "bolt" },
    { key: "charge_current_limit", label: "Limit nabíjecího proudu", icon: "wave" },
    { key: "discharge_current_limit", label: "Limit vybíjecího proudu", icon: "wave" },
    { key: "soc_min", label: "Ochrana baterie — min. SOC", icon: "battery" },
    { key: "timed_windows", label: "Časová okna nabíjení/vybíjení", icon: "calendar" },
    { key: "spot_discharge", label: "Vybíjení při vysoké ceně (spot)", icon: "chart" },
  ],
};
export const controlFor = (adapter, dtype) => CONTROL_CATALOG[`${adapter}:${dtype}`] || [];
