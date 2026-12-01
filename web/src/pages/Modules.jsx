import { useEffect, useState } from "react";
import { api } from "../api";
import Icon from "../components/Icon";
import BatteryBlocks from "../components/BatteryBlocks";
import { MAX_TRACKED, METRIC_LABEL, iconFor, groupMetrics, metricsFor, controlFor, countsToLimit, DIAG_METRICS, MPPT_ADAPTERS, DIAG_HOURS } from "../metrics";

// 🔬 Diagnostika MPPT: ukládání veličin MPPT 1–4 na omezenou dobu (params.mppt_diag_until).
function MpptDiag({ mod, onChanged }) {
  const until = mod.params?.mppt_diag_until ? new Date(mod.params.mppt_diag_until) : null;
  const active = until && until > new Date();
  const [busy, setBusy] = useState(false);
  const set = async (h) => {
    setBusy(true);
    try { await api.setMpptDiag(mod.id, h); onChanged && onChanged(); }
    catch (e) { alert("Uložení selhalo: " + e.message); }
    setBusy(false);
  };
  return (
    <div className="field" style={{ marginBottom: 8, padding: "8px 10px", border: "1px solid var(--border, #30363d)", borderRadius: 6 }}>
      <label>🔬 Diagnostika MPPT (napětí / proud / výkon MPPT 1–4)</label>
      <div style={{ fontSize: 12.5, marginBottom: 6 }}>
        {active
          ? <span style={{ color: "var(--amber)" }}>● aktivní do {until.toLocaleString("cs-CZ")} — veličiny se ukládají a zobrazují v kartě modulu</span>
          : <span className="muted">○ vypnuto — měnič hodnoty posílá, ale neukládají se (nezatěžují DB)</span>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span className="muted" style={{ fontSize: 12 }}>zapnout na:</span>
        {DIAG_HOURS.map(([h, l]) => (
          <button key={h} type="button" className="btn" disabled={busy} style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => set(h)}>{l}</button>))}
        {active && <button type="button" className="btn" disabled={busy} style={{ padding: "2px 8px", fontSize: 12, marginLeft: 8 }} onClick={() => set(0)}>■ vypnout</button>}
      </div>
      <p className="muted" style={{ fontSize: 11.5, margin: "6px 0 0" }}>
        Registry 33049–33056 jsou v bloku, který už čteme — žádný dotaz na měnič navíc. Měnič rozlišuje jen MPPT (ne jednotlivé stringy v rámci MPPT).
        Data se po 30 dnech automaticky mažou. Nepočítá se do limitu sledovaných veličin.
      </p>
    </div>
  );
}

const ADAPTERS = ["goodwe", "solis", "stiebel_isg", "uvr_cmi", "goe_charger", "pylontech_sc0500", "esit_uf300", "mock"];
// který model podporuje který typ zařízení (filtr výběru; mock umí vše — vývoj)
const ADAPTER_TYPES = {
  solis: ["hybrid"],
  goodwe: ["hybrid", "storage"],
  stiebel_isg: ["heat_pump"],
  uvr_cmi: ["sensor"],
  pylontech_sc0500: ["sensor"],
  esit_uf300: ["sensor"],
  goe_charger: ["ev_charger"],
  mock: ["hybrid", "generation", "storage", "load", "grid_point", "sensor", "heat_pump"],
};
const modelsForType = (t) => ADAPTERS.filter((a) => (ADAPTER_TYPES[a] || []).includes(t));
const ADAPTER_LABEL = { stiebel_isg: "Stiebel Eltron HPA-O 13 C Premium (TČ, přes ISG)",
  goodwe: "Goodwe — FVE + baterie (UDP/Modbus)",
  solis: "Solis S6-EH3P50K-H — FVE + baterie (Modbus TCP)",
  uvr_cmi: "UVR16x2 / CMI — teploty AKU (JSON API, read-only)",
  goe_charger: "go-e Charger CORE / PRO — wallbox (HTTP API v2)",
  pylontech_sc0500: "Pylontech SC0500 — BMS bloku H48050, všechny články (RS485 přes EMSBOX, jen čtení)",
  esit_uf300: "Esit UF300 — síťová ochrana FVE: napětí fází, frekvence, stav (USB přes EMSBOX, jen čtení)",
  mock: "Mock — simulace (bez HW)",
};
// kind je interní pozůstatek fázového plánu — v UI se nevolí (schopnosti se odvozují z konfigurace)
const KINDS = [{ v: "source_read", l: "modul" }];
// hodnoty jsou funkční (filtry v backendu) — překládá se jen popisek
const DTYPES = [
  { v: "hybrid", l: "🔋 Hybridní střídač (FVE + baterie)" },
  { v: "generation", l: "☀️ Výrobna (jen FVE / generátor)" },
  { v: "storage", l: "🔋 Bateriové úložiště (bez FVE)" },
  { v: "load", l: "🔌 Spotřebič / řízená zátěž" },
  { v: "grid_point", l: "🗼 Měření odběrného místa (elektroměr)" },
  { v: "sensor", l: "🌡️ Čidla (teploty, senzorová jednotka)" },
  { v: "heat_pump", l: "🌀 Tepelné čerpadlo" },
  { v: "ev_charger", l: "🚗 Wallbox (nabíječka EV)" },
];
const DTYPE_LABEL = Object.fromEntries(DTYPES.map((d) => [d.v, d.l]));
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.v, k.l]));

function emptyForm() {
  return { id: "", name: "", adapter: "goodwe", device_type: "storage", kind: "source_read",
           host: "", port: 8899, device_id: 1, battery_pack: 1, battery_packs: "auto", hidden: [], control: [], pv_peak_w: 16000, battery_capacity_kwh: 52,
           cmi_user: "admin", cmi_pass: "", cmi_node: 2 };
}

export default function Modules() {
  const [mods, setMods] = useState([]);
  const [err, setErr] = useState("");
  const [f, setF] = useState(emptyForm());
  const [editing, setEditing] = useState(null);   // id editovaného modulu, nebo null
  const [avail, setAvail] = useState([]);
  const [boxes, setBoxes] = useState([]);
  useEffect(() => { api.emsboxAll().then(setBoxes).catch(() => {}); }, []);          // metriky, které modul reálně posílá

  const load = () => api.listModules().then(setMods).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);

  const buildParams = () => {
    let p = {};
    if (f.adapter === "goodwe") p = { host: f.host, port: Number(f.port) };
    else if (f.adapter === "solis") {
      p = { host: f.host, port: Number(f.port), device_id: Number(f.device_id) };
      if (f.device_type === "hybrid") p.battery_packs = f.battery_packs;
      else if (f.device_type === "storage") p.battery_pack = Number(f.battery_pack);
    }
    else if (f.adapter === "mock") p = { pv_peak_w: Number(f.pv_peak_w), battery_capacity_kwh: Number(f.battery_capacity_kwh) };
    else if (f.adapter === "stiebel_isg") p = { host: f.host, port: Number(f.port || 502), device_id: Number(f.unit || 1),
      hp_nominal_kw: Number(f.hp_nominal_kw || 3.5), nhz_kw: Number(f.nhz_kw || 0) };
    else if (f.adapter === "uvr_cmi") p = { host: f.host, user: f.cmi_user || "admin", password: f.cmi_pass, node: Number(f.cmi_node || 2) };
    else if (f.adapter === "goe_charger") p = { host: f.host, port: Number(f.port || 80), amp_1f_max: Number(f.amp_1f_max || 16), amp_3f_max: Number(f.amp_3f_max || 32) };
    else if (f.adapter === "pylontech_sc0500") p = { device_id: Number(f.device_id || 1), block_idx: Number(f.block_idx || 1) };
    else if (f.adapter === "esit_uf300") p = { device_id: Number(f.device_id || 1) };
    if (f.hidden && f.hidden.length) p.hidden_metrics = f.hidden;
    if (f.control && f.control.length) p.control_enabled = f.control;
    return p;
  };

  const toggleMetric = (k) => setF((s) => {
    if (s.hidden.includes(k)) {
      // zapínáme (odebíráme ze skrytých) -> hlídej limit
      const shown = metricsFor(s.adapter, s.device_type, avail);
      const checked = shown.filter((m) => !s.hidden.includes(m)).length;
      if (checked >= MAX_TRACKED) return s;   // přes limit nepovolíme
      return { ...s, hidden: s.hidden.filter((x) => x !== k) };
    }
    return { ...s, hidden: [...s.hidden, k] };
  });

  const toggleControl = (k) => setF((s) => ({
    ...s,
    control: s.control.includes(k) ? s.control.filter((x) => x !== k) : [...s.control, k],
  }));

  const startEdit = (m) => {
    const p = m.params || {};
    setEditing(m.id);
    setErr("");
    setAvail([]);
    api.latest(m.id).then((l) => setAvail(Object.keys(l.metrics || {}))).catch(() => setAvail([]));
    setF({
      id: m.id, name: m.name || "", adapter: m.adapter, device_type: m.device_type, kind: m.kind,
      emsbox_id: m.emsbox_id ?? "",
      transport: m.transport_params?.transport || "modbus_tcp",
      serial_port: m.transport_params?.serial_port || "",
      baudrate: m.transport_params?.baudrate ?? 9600, parity: m.transport_params?.parity || "N",
      stopbits: m.transport_params?.stopbits ?? 1, bytesize: m.transport_params?.bytesize ?? 8,
      host: p.host || "", port: p.port ?? (m.adapter === "solis" ? 502 : (m.adapter === "goe_charger" ? 80 : 8899)),
      amp_1f_max: p.amp_1f_max ?? 16, amp_3f_max: p.amp_3f_max ?? 32,
      device_id: p.device_id ?? 1, battery_pack: p.battery_pack ?? 1, battery_packs: p.battery_packs ?? "auto", block_idx: p.block_idx ?? 1,
      cmi_user: p.user ?? "admin", cmi_pass: p.password ?? "", cmi_node: p.node ?? 2,
      hidden: p.hidden_metrics ?? [],
      control: p.control_enabled ?? [],
      pv_peak_w: p.pv_peak_w ?? 16000, battery_capacity_kwh: p.battery_capacity_kwh ?? 52,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cancelEdit = () => { setEditing(null); setAvail([]); setF(emptyForm()); setErr(""); };
  const save = async () => {
    setErr("");
    try {
      const viaBox = f.emsbox_id !== "" && f.emsbox_id != null;
      const tp = f.transport === "modbus_rtu"
        ? { transport: "modbus_rtu", serial_port: f.serial_port || "/dev/ttyUSB0",
            baudrate: Number(f.baudrate || 9600), parity: f.parity || "N",
            stopbits: Number(f.stopbits || 1), bytesize: Number(f.bytesize || 8) }
        : { transport: "modbus_tcp" };
      await api.updateModule(editing, {
        name: f.name, adapter: f.adapter, device_type: f.device_type,
        kind: f.kind, params: buildParams(),
        emsbox_id: viaBox ? Number(f.emsbox_id) : -1,
        ...(viaBox ? { transport_params: tp } : {}),
      });
      setEditing(null); setF(emptyForm()); load();
    } catch (e) { setErr(e.message); }
  };

  const create = async () => {
    setErr("");
    try {
      await api.createModule({
        id: f.id, name: f.name, adapter: f.adapter, device_type: f.device_type,
        kind: f.kind, params: buildParams(), enabled: true,
      });
      // v1.11.8: nový modul se dřív uložil BEZ EMSBOXu a portu (ty uměla jen úprava) → box o něm nevěděl
      const viaBox = f.emsbox_id !== "" && f.emsbox_id != null;
      if (viaBox) {
        const tp = f.transport === "modbus_rtu"
          ? { transport: "modbus_rtu", serial_port: f.serial_port || "/dev/ttyUSB0",
              baudrate: Number(f.baudrate || 9600), parity: f.parity || "N",
              stopbits: Number(f.stopbits || 1), bytesize: Number(f.bytesize || 8) }
          : { transport: "modbus_tcp" };
        await api.updateModule(f.id, { emsbox_id: Number(f.emsbox_id), transport_params: tp });
      }
      setF(emptyForm()); load();
    } catch (e) { setErr(e.message); }
  };
  const toggle = async (m) => { try { await api.updateModule(m.id, { enabled: !m.enabled }); load(); } catch (e) { setErr(e.message); } };
  const remove = async (id) => { if (!confirm(`Smazat modul ${id}?`)) return; try { await api.deleteModule(id); load(); } catch (e) { setErr(e.message); } };

  return (
    <main>
      <div className="panel" style={{ marginBottom: 22 }}>
        <h3>{editing ? `Upravit modul „${editing}"` : "Nový modul"}</h3>
        <div className="row">
          <div className="field" style={{ marginBottom: 0 }}>
            <label>ID</label>
            <input value={f.id} placeholder="home-fve-hybrid" disabled={!!editing}
                   onChange={(e) => setF({ ...f, id: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Název</label>
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Typ zařízení</label>
            <select value={f.device_type}
                    onChange={(e) => { const t = e.target.value; const ms = modelsForType(t);
                      const a = ms.includes(f.adapter) ? f.adapter : (ms[0] || f.adapter);
                      setF({ ...f, device_type: t, adapter: a,
                             port: a === "solis" || a === "stiebel_isg" ? 502 : a === "goodwe" ? 8899 : f.port }); }}>
              {DTYPES.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Model / zařízení</label>
            <select value={f.adapter} onChange={(e) => { const a = e.target.value; setF({ ...f, adapter: a, port: a === "solis" || a === "stiebel_isg" ? 502 : a === "goodwe" ? 8899 : f.port,
              ...(a === "esit_uf300" ? { transport: "modbus_rtu", baudrate: 115200, parity: "N", stopbits: 1, bytesize: 8 } : {}) }); }}>
              {modelsForType(f.device_type).map((a) => <option key={a} value={a}>{ADAPTER_LABEL[a] || a}</option>)}
              {modelsForType(f.device_type).length === 0 &&
                <option value={f.adapter}>— pro tento typ zatím žádný podporovaný model —</option>}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Připojení</label>
            <select value={f.emsbox_id ?? ""} onChange={(e) => setF({ ...f, emsbox_id: e.target.value })}>
              <option value="">🌐 po síti (Modbus TCP/IP — server čte zařízení přímo)</option>
              {boxes.map((b) => (
                <option key={b.id} value={b.id}>📦 {b.name} #{b.id}{b.locality_name ? ` (${b.locality_name})` : ""}{b.status !== "online" ? " 🔴" : ""}</option>))}
            </select>
          </div>
          {f.emsbox_id !== "" && f.emsbox_id != null && (
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Transport na boxu</label>
              <select value={f.transport} onChange={(e) => setF({ ...f, transport: e.target.value })}>
                <option value="modbus_tcp">Modbus TCP (LAN stick)</option>
                <option value="modbus_rtu">Modbus RTU (RS485 kabel)</option>
              </select>
            </div>)}
          {f.emsbox_id !== "" && f.emsbox_id != null && f.transport === "modbus_rtu" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Sériový port na boxu</label>
              <input style={{ minWidth: 260 }} value={f.serial_port} placeholder="/dev/ttyUSB0 (lépe /dev/serial/by-id/…)"
                     onChange={(e) => setF({ ...f, serial_port: e.target.value })} />
            </div>
            {(() => {
              const box = boxes.find((b) => String(b.id) === String(f.emsbox_id));
              const ports = box?.serial_ports;
              const usedBy = (p) => mods.filter((m) => String(m.emsbox_id) === String(f.emsbox_id) && m.id !== f.id &&
                [p.path, p.tty, p.legacy_alias].filter(Boolean).includes(m.transport_params?.serial_port)).map((m) => m.name || m.id);
              return (
                <div style={{ gridColumn: "1 / -1", fontSize: 12, border: "1px dashed var(--border)", borderRadius: 8, padding: "6px 10px" }}>
                  <b>USB převodníky na boxu {box?.name || ""}</b>
                  {ports == null && <span className="muted"> — box je zatím nehlásí (aktualizuj agenta na verzi 1.11.7 nebo novější).</span>}
                  {ports && ports.length === 0 && <span className="muted"> — žádný převodník není vložený.</span>}
                  {ports && ports.map((p) => { const u = usedBy(p); const sel = f.serial_port === p.path; return (
                    <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "3px 0" }}>
                      <button type="button" className="btn" style={{ padding: "1px 9px", fontWeight: sel ? 800 : 400 }} onClick={() => setF({ ...f, serial_port: p.path })}>{sel ? "✓ vybráno" : "použít"}</button>
                      <code style={{ fontSize: 11.5 }}>{p.path}</code>
                      <span className="muted">({p.tty})</span>
                      {u.length > 0 ? <span style={{ color: "var(--amber)" }}>používá: {u.join(", ")}</span> : <span style={{ color: "var(--green)" }}>volný</span>}
                      {!p.mapped && <span style={{ color: "var(--amber)" }}>· agent ho ještě nevidí — po uložení dej „aktualizovat agenta“</span>}
                    </div>); })}
                  <div className="muted" style={{ marginTop: 3 }}>Seznam posílá box jednou za minutu. Nově vložený převodník se objeví do minuty; aby ho agent mohl používat, je potřeba ho jednou aktualizovat (restart).</div>
                </div>);
            })()}
            <div className="field" style={{ marginBottom: 0, maxWidth: 90 }}>
              <label>Baud</label>
              <input value={f.baudrate} onChange={(e) => setF({ ...f, baudrate: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0, maxWidth: 70 }}>
              <label>Parita</label>
              <select value={f.parity} onChange={(e) => setF({ ...f, parity: e.target.value })}>
                <option>N</option><option>E</option><option>O</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0, maxWidth: 70 }}>
              <label>Stop</label>
              <input value={f.stopbits} onChange={(e) => setF({ ...f, stopbits: e.target.value })} />
            </div>
          </>)}
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          {f.adapter === "goodwe" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>IP měniče (host)</label>
              <input value={f.host} placeholder="192.168.6.172" onChange={(e) => setF({ ...f, host: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Port</label>
              <input value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} />
            </div>
          </>)}
          {f.adapter === "solis" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>IP měniče (host)</label>
              <input value={f.host} placeholder="192.168.6.180" onChange={(e) => setF({ ...f, host: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Port</label>
              <input value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Modbus device_id</label>
              <input value={f.device_id} onChange={(e) => setF({ ...f, device_id: e.target.value })} />
            </div>
            {f.device_type === "storage" && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Baterie (pack)</label>
                <select value={f.battery_pack} onChange={(e) => setF({ ...f, battery_pack: e.target.value })}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </div>
            )}
            {f.device_type === "hybrid" && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Počet baterií</label>
                <select value={f.battery_packs} onChange={(e) => setF({ ...f, battery_packs: e.target.value })}>
                  <option value="auto">Auto (najde se)</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              </div>
            )}
          </>)}
          {f.adapter === "stiebel_isg" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>IP brány ISG (host)</label>
              <input value={f.host} placeholder="192.168.6.174" onChange={(e) => setF({ ...f, host: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Port</label>
              <input value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Modbus device_id</label>
              <input value={f.unit ?? 1} onChange={(e) => setF({ ...f, unit: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Nominální příkon TČ (kW)</label>
              <input value={f.hp_nominal_kw ?? 3.5} onChange={(e) => setF({ ...f, hp_nominal_kw: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>El. dohřev NHZ (kW, 0 = není)</label>
              <input value={f.nhz_kw ?? 0} onChange={(e) => setF({ ...f, nhz_kw: e.target.value })} />
            </div>
          </>)}
          {f.adapter === "goe_charger" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>IP nabíječky (host)</label>
              <input value={f.host} placeholder="192.168.7.216" onChange={(e) => setF({ ...f, host: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>HTTP port</label>
              <input value={f.port ?? 80} onChange={(e) => setF({ ...f, port: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }} title="Max. proud při 1f nabíjení (nabíječka má limit nesymetrie la1 — dokud není ověřen s autem, 16 A = 3,7 kW)">
              <label>Max A při 1 fázi</label>
              <input value={f.amp_1f_max} onChange={(e) => setF({ ...f, amp_1f_max: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }} title="Max. proud při 3f nabíjení (varianta 22 kW = 32 A, 11 kW = 16 A)">
              <label>Max A při 3 fázích</label>
              <input value={f.amp_3f_max} onChange={(e) => setF({ ...f, amp_3f_max: e.target.value })} />
            </div>
            <p className="muted" style={{ fontSize: 11.5, margin: "4px 0 0", flexBasis: "100%" }}>
              V aplikaci go-e musí být zapnuté lokální HTTP API v2 (bez hesla). Čtení à 30 s, při nabíjení à 10 s. Modbus/OCPP/MQTT se nepoužívají.
            </p>
          </>)}
          {f.adapter === "pylontech_sc0500" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Modbus adresa BMS</label>
              <input type="number" min="1" max="247" value={f.device_id} onChange={(e) => setF({ ...f, device_id: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Bateriový blok měniče</label>
              <select value={f.block_idx ?? 1} onChange={(e) => setF({ ...f, block_idx: Number(e.target.value) })}>
                <option value={1}>B1</option><option value={2}>B2</option><option value={3}>B3</option><option value={4}>B4</option>
              </select>
            </div>
            <p className="muted" style={{ fontSize: 11.5, gridColumn: "1 / -1", margin: 0 }}>Vyžaduje EMSBOX a transport „Modbus RTU (RS485 kabel)“, 9600 Bd 8N1. Port zadej jako /dev/serial/by-id/… (vlastní převodník pro každý blok). Jen čtení.</p>
          </>)}
          {f.adapter === "esit_uf300" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Modbus adresa ochrany</label>
              <input type="number" min="1" max="247" value={f.device_id} onChange={(e) => setF({ ...f, device_id: e.target.value })} />
            </div>
            <p className="muted" style={{ fontSize: 11.5, gridColumn: "1 / -1", margin: 0 }}>Vyžaduje EMSBOX a transport „Modbus RTU“, 115200 Bd 8N1 (USB kabel z ochrany do boxu, převodník CH340). Čte napětí tří fází, frekvenci, desetiminutové průměry, vybavené stupně a čas do připojení à 10 s. Jen čtení — nastavení ochrany TERA nemění.</p>
          </>)}
          {f.adapter === "uvr_cmi" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>IP CMI (host)</label>
              <input value={f.host} placeholder="192.168.6.144" onChange={(e) => setF({ ...f, host: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Uživatel</label>
              <input value={f.cmi_user} placeholder="admin" onChange={(e) => setF({ ...f, cmi_user: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Heslo</label>
              <input type="password" value={f.cmi_pass} onChange={(e) => setF({ ...f, cmi_pass: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>CAN uzel (node)</label>
              <input value={f.cmi_node} placeholder="2" onChange={(e) => setF({ ...f, cmi_node: e.target.value })} />
            </div>
          </>)}
          {f.adapter === "mock" && (<>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>FVE špička (W)</label>
              <input value={f.pv_peak_w} onChange={(e) => setF({ ...f, pv_peak_w: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Kapacita baterie (kWh)</label>
              <input value={f.battery_capacity_kwh} onChange={(e) => setF({ ...f, battery_capacity_kwh: e.target.value })} />
            </div>
          </>)}
          {editing && f.adapter === "solis" && f.device_type === "hybrid" && <BatteryBlocks moduleId={editing} packs={f.battery_packs !== "auto" ? f.battery_packs : null} />}
          {editing && (() => {
            const shown = metricsFor(f.adapter, f.device_type, avail).filter((k) => !DIAG_METRICS.has(k));
            const checked = shown.filter((k) => !f.hidden.includes(k) && countsToLimit(k)).length;
            const groups = groupMetrics(shown);
            return (
              <div className="field" style={{ marginBottom: 8 }}>
                <label>
                  Co sledovat (zobrazovat) ·{" "}
                  <span style={{ color: checked > MAX_TRACKED ? "#e06c75" : "inherit" }}>vybráno {checked}/{MAX_TRACKED}</span>
                  {checked > MAX_TRACKED && <span style={{ color: "#e06c75", fontWeight: 400 }}> — přes limit o {checked - MAX_TRACKED} (příplatek)</span>}
                </label>
                {shown.length === 0 ? (
                  <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                    Načítám měřené veličiny — modul je musí nejdřív aspoň jednou změřit (~10 s).
                  </p>
                ) : (<>
                  {groups.map((g) => (
                    <div key={g.id} style={{ marginTop: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, opacity: 0.75, margin: "2px 0 4px" }}>
                        <Icon name={g.icon} size={14} /> {g.label}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "6px 14px" }}>
                        {g.items.map((k) => {
                          const on = !f.hidden.includes(k);
                          const blocked = !on && checked >= MAX_TRACKED && countsToLimit(k);
                          return (
                            <label key={k} title={blocked ? `Limit ${MAX_TRACKED} veličin — odeber jinou nebo přikup příplatek` : ""}
                                   style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 400,
                                            cursor: blocked ? "not-allowed" : "pointer", opacity: blocked ? 0.45 : 1 }}>
                              <input type="checkbox" checked={on} disabled={blocked} onChange={() => toggleMetric(k)} />
                              <Icon name={iconFor(k)} size={15} style={{ opacity: 0.7 }} />
                              {METRIC_LABEL[k] || k}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                    Sledování až <strong>{MAX_TRACKED}</strong> veličin je v základu. Další veličiny nad rámec {MAX_TRACKED} jsou za příplatek — ozvi se nám.
                    Technické / křížové kontroly a diagnostika se do limitu nepočítají.
                  </p>
                </>)}
              </div>
            );
          })()}
          {editing && MPPT_ADAPTERS.includes(`${f.adapter}:${f.device_type}`) && (() => {
            const mod = mods.find((m) => m.id === editing);
            return mod ? <MpptDiag mod={mod} onChanged={load} /> : null;
          })()}
          {editing && (() => {
            const ctrl = controlFor(f.adapter, f.device_type);
            if (!ctrl.length) return null;
            return (
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Ovládání a konfigurace</label>
                <p className="muted" style={{ fontSize: 12, margin: "0 0 4px" }}>
                  Co půjde u modulu řídit a nastavovat. Zápisová (řídicí) vrstva je zatím{" "}
                  <strong>příprava — fáze C</strong>; volby se uloží a aktivují se, jakmile řízení spustíme.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "6px 14px", marginTop: 4 }}>
                  {ctrl.map((c) => (
                    <label key={c.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 400, cursor: "pointer" }}>
                      <input type="checkbox" checked={f.control.includes(c.key)} onChange={() => toggleControl(c.key)} />
                      <Icon name={c.icon} size={15} style={{ opacity: 0.7 }} />
                      {c.label}
                    </label>
                  ))}
                </div>
              </div>
            );
          })()}
          {editing ? (<>
            <button className="btn primary" onClick={save}>Uložit změny</button>
            <button className="btn" onClick={cancelEdit} style={{ marginLeft: 8 }}>Zrušit</button>
          </>) : (
            <button className="btn primary" onClick={create} disabled={!f.id.trim()}>Přidat modul</button>
          )}
        </div>
        <p className="error">{err}</p>
      </div>

      <div className="panel">
        <h3>Moduly</h3>
        <div style={{ overflowX: "auto" }}>
        <table style={{ minWidth: 860 }}>
          <thead><tr><th></th><th>ID</th><th>Název</th><th>Schopnosti</th><th>Adaptér</th><th>Zařízení</th><th>Lokalita</th><th>Parametry</th><th>Stav</th><th></th></tr></thead>
          <tbody>
            {mods.map((m) => (
              <tr key={m.id}>
                <td style={{ width: 18, textAlign: "center" }}>
                  <span title={m.active ? "aktivní — čerstvá data" : "neaktivní — žádná čerstvá data"}
                        style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%",
                                 background: m.active ? "var(--green)" : "#e06c75" }} />
                </td>
                <td>{m.id}</td>
                <td className="muted">{m.name}</td>
                <td style={{ fontSize: 12 }} title="odvozeno z konfigurace: 📖 čtení vždy · 🎛 řízení dle povolených povelů · 🤖 automatika dle zapnutých zdrojů">
                  {(() => { const p = m.params || {}; const ctl = (p.control_enabled || []).length > 0;
                    const auto = ctl && ["planner", "schedule", "spot"].some((k) => (p.control_sources || {})[k] !== false);
                    return <>📖{ctl && " 🎛"}{auto && " 🤖"}</>; })()}
                </td>
                <td className="role">{m.adapter}</td>
                <td className="muted" style={{ fontSize: 12 }}>{DTYPE_LABEL[m.device_type] || m.device_type}</td>
                <td className="muted">{m.locality || "—"}</td>
                <td className="muted" style={{ fontFamily: "var(--mono)", fontSize: 12 }}>
                  {m.params.host ? `${m.params.host}:${m.params.port}` : JSON.stringify(m.params)}
                </td>
                <td><span className={m.enabled ? "badge-on" : "badge-off"}>{m.enabled ? "zapnutý" : "vypnutý"}</span></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <a className="btn" href={`/diagnostics/${m.id}`} title="Diagnostika modulu" style={{ marginRight: 8, textDecoration: "none" }}>🔬</a>
                  <button className="btn" onClick={() => startEdit(m)} style={{ marginRight: 8 }}>Upravit</button>
                  <button className="btn" onClick={() => toggle(m)} style={{ marginRight: 8 }}>{m.enabled ? "Vypnout" : "Zapnout"}</button>
                  <button className="btn danger" onClick={() => remove(m.id)}>Smazat</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="muted" style={{ marginTop: 14, fontSize: 12 }}>
          Změny se projeví do ~10 s — kolektor čte registr živě, bez restartu. Funkční jsou zatím čtecí moduly.
        </p>
      </div>
    </main>
  );
}
