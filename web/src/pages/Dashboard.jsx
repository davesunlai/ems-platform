import BmsCells from "../components/BmsCells";
import GridProtDetail from "../components/GridProtDetail";
import { useEffect, useState, useRef, createContext, useContext } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { EvPanel, EV_CAR } from "../components/EvPanel";
import { BatteryTestButton, StepBar } from "../components/BatteryTest";
import TimeChart from "../components/TimeChart";
import MultiChart from "../components/MultiChart";
import ForecastChart from "../components/ForecastChart";
import TempChart from "../components/TempChart";
import { LcdLocality } from "../components/DashboardLcd";
import BillingTable from "../components/BillingTable";
import Icon from "../components/Icon";
import { METRIC_LABEL as LABELS, iconFor, groupMetrics } from "../metrics";

const norm = (s) => (s || "").toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function SearchSelect({ value, options, onChange, placeholder = "— vyber —", allowEmpty = false, emptyLabel }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const sel = options.find((o) => String(o.id) === String(value));
  const filtered = q ? options.filter((o) => norm(o.label).includes(norm(q))) : options;
  const item = { padding: "6px 10px", cursor: "pointer", fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  return (
    <div style={{ position: "relative" }}>
      <input
        value={open ? q : (sel ? sel.label : "")}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setQ(""); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && (
        <div style={{ position: "absolute", zIndex: 30, top: "100%", left: 0, right: 0, maxHeight: 240, overflowY: "auto",
          background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, marginTop: 2, boxShadow: "0 8px 22px rgba(0,0,0,.45)" }}>
          {allowEmpty && (
            <div onMouseDown={() => { onChange(""); setOpen(false); }} style={{ ...item, color: "var(--muted)" }}>{emptyLabel || placeholder}</div>
          )}
          {filtered.map((o) => (
            <div key={o.id} onMouseDown={() => { onChange(String(o.id)); setOpen(false); }}
              style={{ ...item, background: String(o.id) === String(value) ? "var(--panel-2)" : "transparent" }}>
              {o.label}
            </div>
          ))}
          {!filtered.length && <div style={{ ...item, color: "var(--muted)" }}>nic nenalezeno</div>}
        </div>
      )}
    </div>
  );
}

const ACCENT = { pv_power: "green", battery_power: "blue", battery_soc: "blue", battery_soc_1: "blue", battery_soc_2: "blue", grid_power: "amber", load_power: "" };
const CHART_COLOR = { pv_power: "#3fb950", load_power: "#8b949e", battery_power: "#58a6ff", battery_soc: "#58a6ff", battery_soc_1: "#58a6ff", battery_soc_2: "#7ee787", grid_power: "#d29922", active_power: "#3fb950" };
const WIN = [
  { min: 360, label: "6 h" }, { min: 720, label: "12 h" }, { min: 1440, label: "24 h" },
  { min: 4320, label: "3 dny" }, { min: 10080, label: "7 dní" }, { min: 20160, label: "14 dní" },
  { min: 43200, label: "30 dní" },
];

function rangeLabel(minutes, offset) {
  const end = new Date(Date.now() - offset * 60000);
  const start = new Date(Date.now() - (offset + minutes) * 60000);
  const dd = (x) => x.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });
  const tt = (x) => x.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
  return start.toDateString() === end.toDateString()
    ? `${dd(start)} ${tt(start)}–${tt(end)}`
    : `${dd(start)} ${tt(start)} – ${dd(end)} ${tt(end)}`;
}

function fmt(metric, m) {
  const v = m.value, u = m.unit;
  if (u === "W" || u === "var") {
    const k = v / 1000;
    return { value: k.toFixed(Math.abs(k) >= 10 ? 1 : 2), unit: u === "W" ? "kW" : "kvar" };
  }
  if (u === "%") return { value: Math.round(v), unit: "%" };
  if (u === "kWh") return { value: Math.round(v), unit: "kWh" };
  if (u === "Hz") return { value: v.toFixed(2), unit: "Hz" };
  if (u === "°C") return { value: v.toFixed(1), unit: "°C" };
  return { value: typeof v === "number" ? v.toFixed(1) : v, unit: u };
}

const CONTROL_ACT = {
  force_charge: { label: "Vynucené nabíjení", color: "#3fb950", icon: "⚡" },
  force_discharge: { label: "Vynucené vybíjení baterie", color: "#d29922", icon: "🔻" },
  spiral: { label: "Spirála (vybíjení odběrem)", color: "#58a6ff", icon: "🌀" },
  set_work_mode: { label: "Změna režimu", color: "#58a6ff", icon: "⚙" },
};

function ControlBanners({ deviceIds, localityId }) {
  const [states, setStates] = useState({});
  const [outputs, setOutputs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [bt, setBt] = useState(null);          // 🧪 běžící test baterie
  const [bal, setBal] = useState([]);          // ⚖ běžící balancování bloků (podle BMS modulů lokality)
  const [real, setReal] = useState({});        // modul → skutečný výkon baterie z měniče (W, + nabíjení) a jeho stáří
  const key = deviceIds.join(",");
  useEffect(() => {
    if (!deviceIds.length && !localityId) return;
    let alive = true;
    let n = 0;
    const loadBal = async () => {              // BMS moduly lokality → běží u některého balancování?
      try {
        const mods = await api.bmsLocality(localityId);
        const runs = await Promise.all((mods || []).map((m) => api.balActive(m.module_id).then((r) => (r ? { ...r, cells: m.cells } : null)).catch(() => null)));
        if (alive) setBal(runs.filter(Boolean));
      } catch { /* bez BMS nic nezobrazujeme */ }
    };
    const loadReal = () => deviceIds.forEach((id) => api.latest(id).then((l) => {
      const m = l.metrics?.battery_power;
      if (alive && m) setReal((r) => ({ ...r, [id]: { w: Number(m.value), at: new Date(m.time).getTime(),
        packs: [1, 2, 3, 4].filter((k) => Math.abs(Number(l.metrics?.[`battery_power_${k}`]?.value ?? 0)) > 50 || Number(l.metrics?.[`battery_voltage_${k}`]?.value ?? 0) > 100).length } }));
    }).catch(() => {}));
    const load = () => {
      if (n % 2 === 0) loadReal();                         // skutečný výkon baterie à 10 s
      if (localityId && n++ % 3 === 0) loadBal();          // à 15 s
      if (deviceIds.length) api.controlStates(key).then((r) => alive && setStates(r.states || {})).catch(() => {});
      api.listOutputs().then((list) => alive && setOutputs(list || [])).catch(() => {});
      api.spotPlan().then((r) => alive && setPlans(r.plans || [])).catch(() => {});
      if (localityId) api.btCurrent(localityId).then((r) => alive && setBt(r)).catch(() => {});
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [key, localityId]);

  const idset = new Set(deviceIds);
  const myPlans = (plans || []).filter((p) => idset.has(p.module_id) && (p.discharge?.length || p.charge?.length || p.precharge));
  const items = deviceIds.map((id) => ({ id, st: states[id] }))
    .filter(({ st }) => st && st.action && st.action !== "idle");
  const onOutputs = (outputs || []).filter((o) => o.is_on && (localityId == null || o.locality_id === localityId));
  if (!items.length && !onOutputs.length && !myPlans.length && !bt && !bal.length) return null;
  const BAL_PHASE = { charge: "▲ nabíjení", wait: "● čekání na návrat rozpětí", discharge: "▼ vybíjení" };
  const BT_PHASE = { preparing: "Krok 0 · Příprava", discharge0: "Krok 1 · Předvybití na dno", charge: "Krok 2 · Nabíjení", hold: "Krok 3 · Výdrž na stropu", discharge: "Krok 4 · Vybíjení" };
  const btSnap = bt?.snapshots?.length ? bt.snapshots[bt.snapshots.length - 1] : null;

  const fmtT = (iso) => {
    const d = new Date(iso); const now = new Date();
    const hm = d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
    const sameDay = d.toDateString() === now.toDateString();
    const tom = new Date(now); tom.setDate(now.getDate() + 1);
    const isTom = d.toDateString() === tom.toDateString();
    return sameDay ? hm : (isTom ? `zítra ${hm}` : `${d.toLocaleDateString("cs-CZ", { day: "2-digit", month: "2-digit" })} ${hm}`);
  };

  return (
    <div style={{ margin: "0 0 12px" }}>
      {bt && (
        <div style={{ marginBottom: 6, padding: "8px 12px", borderRadius: 10, border: "1px solid var(--amber)",
                      background: "color-mix(in srgb, var(--amber) 10%, transparent)", fontSize: 12.5 }}>
          <span style={{ fontWeight: 700 }}>🧪 Běží test baterie #{bt.id}</span> · {BT_PHASE[bt.status] || bt.status}
          <span className="muted"> · od {new Date(bt.started_at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
          {btSnap && <span> · poslední snímek {btSnap.soc_step} % ({Number(btSnap.e_phase_kwh).toFixed(1)} kWh v kroku)</span>}
          <div style={{ marginTop: 6 }}><StepBar status={bt.status} size={12} /></div>
          <div className="muted" style={{ marginTop: 2 }}>Plánovač, časový plán i ruční řízení baterie jsou pro modul {bt.module_id} zablokované — průběh a přerušení v 🔋 Články baterie → 🧪.</div>
        </div>)}
      {bal.map((r) => (
        <div key={`bal${r.id}`} style={{ marginBottom: 6, padding: "8px 12px", borderRadius: 10, border: "1px solid var(--amber)",
                                         background: "color-mix(in srgb, var(--amber) 10%, transparent)", fontSize: 12.5 }}>
          <span style={{ fontWeight: 700 }}>⚖ Běží balancování baterie B{r.block_idx} #{r.id}</span> · cyklus {r.cycle} · {BAL_PHASE[r.phase] || r.phase}
          {r.state?.p_kw != null && <span> · výkon cyklu {Number(r.state.p_kw).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} kW</span>}
          {r.cells && (r.params.mode === "vmax"
            ? <span> · bod {Number(r.state?.pt ?? 0) + 1} z {(r.params.points || []).length}, nejvyšší článek {(r.cells.max / 1000).toLocaleString("cs-CZ", { minimumFractionDigits: 3 })} V (strop {Number((r.params.points || [])[Math.min(Number(r.state?.pt ?? 0), (r.params.points || []).length - 1)]?.u_max).toLocaleString("cs-CZ", { minimumFractionDigits: 2 })} V)</span>
            : <span> · rozpětí článků {r.cells.delta} mV (mez {Math.round(r.params.delta_stop_v * 1000)} mV)</span>)}
          <span className="muted"> · od {new Date(r.started_at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
          <div className="muted" style={{ marginTop: 2 }}>Řízení baterie je nadřazeno všemu ostatnímu — plánovač, časový plán i ruční povely pro modul {r.inverter_id} jsou pozastavené; při čekání baterie nekryje dům. Průběh a zastavení v 🔋 Články baterie → ⛶ celá obrazovka → ⚖ Balancování.</div>
        </div>))}
      {myPlans.map((p) => (
        <div key={`plan${p.module_id}`} style={{ marginBottom: 6, padding: "8px 12px", borderRadius: 10,
          border: "1px dashed var(--border)", background: "color-mix(in srgb, var(--blue) 8%, transparent)", fontSize: 12.5 }}>
          <span style={{ fontWeight: 700 }}>📅 Spotový plán</span> <span className="muted">({p.module_id})</span>
          {p.discharge?.length > 0 && (
            <div style={{ marginTop: 3 }}>🔻 Vybíjení do sítě: {p.discharge.slice(0, 3).map((w, i) =>
              <span key={i}>{i > 0 ? " · " : " "}{fmtT(w.from)}–{fmtT(w.to)} <span className="muted">(~{w.price} Kč/MWh)</span></span>)}</div>
          )}
          {p.precharge && <div style={{ marginTop: 2 }}>⚡ Předchystání ~od {fmtT(p.precharge.at)} <span className="muted">(nejlevnější {p.precharge.price} Kč/MWh)</span></div>}
          {p.charge?.length > 0 && (
            <div style={{ marginTop: 2 }}>🔋 Nabíjení (levný spot): {p.charge.slice(0, 3).map((w, i) =>
              <span key={i}>{i > 0 ? " · " : " "}{fmtT(w.from)}–{fmtT(w.to)}</span>)}</div>
          )}
        </div>
      ))}
      {items.map(({ id, st }) => {
        const act = CONTROL_ACT[st.action] || { label: st.action, color: "#58a6ff", icon: "⚡" };
        const since = st.since ? new Date(st.since) : null;
        const sinceTxt = since ? since.toLocaleString("cs-CZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
        const actPower = st.params?.power;
        return (
          <div key={id} className="ems-active-bar" style={{ color: act.color, background: `color-mix(in srgb, ${act.color} 14%, transparent)`, marginBottom: 6 }}>
            <span className="ems-pulse" style={{ fontSize: 16 }}>{act.icon}</span>
            <span>{act.label}{actPower != null ? ` · požadováno ${(actPower / 100).toLocaleString("cs-CZ", { maximumFractionDigits: 2 })} kW` : ""}
              {(() => {                              // v1.13.5: vedle povelu i to, co baterie skutečně dělá (z měniče)
                const r = real[id];
                if (!r || !["force_charge", "force_discharge"].includes(st.action)) return null;
                const age = (Date.now() - r.at) / 1000, kw = r.w / 1000, want = (actPower ?? 0) / 100;
                if (age > 180) return <b> · skutečný výkon neznámý (data z měniče stará {Math.round(age / 60)} min)</b>;
                const dirOk = st.action === "force_charge" ? kw > 0.05 : kw < -0.05;
                const pct = want > 0 ? Math.abs(kw) / want : 1;
                const fk = Math.abs(kw).toLocaleString("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                return (<>
                  <b> · skutečně {kw >= 0 ? "nabíjí" : "vybíjí"} {fk} kW</b>
                  {want >= 0.5 && !dirOk && <span> ⚠ baterie povel neplní (jde opačným směrem nebo stojí)</span>}
                  {want >= 0.5 && dirOk && pct < 0.85 && <span> ⚠ jen {Math.round(pct * 100)} % požadavku — výkon omezuje BMS nebo měnič{r.packs ? ` (zapojeno bloků: ${r.packs})` : ""}</span>}
                </>);
              })()}
              {st.params?.power_req != null && st.params.power_req !== actPower ? ` (pravidlo ${(st.params.power_req / 100).toFixed(1)} kW, sníženo stropem exportu)` : ""}
              {st.params?.target_soc != null ? ` · cíl ${st.params.target_soc} %` : ""}</span>
            <span style={{ fontWeight: 400, fontSize: 12, opacity: 0.85, marginLeft: "auto" }}>
              {id} · od {sinceTxt}{st.source && st.source !== "manual" ? ` · ${st.source}` : ""}
            </span>
          </div>
        );
      })}
      {onOutputs.map((o) => {
        const since = o.on_since ? new Date(o.on_since) : null;
        const sinceTxt = since ? since.toLocaleString("cs-CZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
        const col = "#2dd4bf";
        return (
          <div key={`out${o.id}`} className="ems-active-bar" style={{ color: col, background: `color-mix(in srgb, ${col} 14%, transparent)`, marginBottom: 6 }}>
            <span className="ems-pulse" style={{ fontSize: 16 }}>🔌</span>
            <span>{o.name} · sepnuto</span>
            <span style={{ fontWeight: 400, fontSize: 12, opacity: 0.85, marginLeft: "auto" }}>
              {o.output_kind === "ewelink" ? "eWeLink" : "spotřebič"}{sinceTxt ? ` · od ${sinceTxt}` : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// 🔬 Srovnávací graf MPPT: libovolná kombinace napětí/proud/výkon MPPT 1–4 v jednom grafu.
// Výkon (W → kW) na levé ose; napětí/proud na pravé ose (vlastní měřítko, čárkovaně).
const MPPT_COLORS = ["#3fb950", "#58a6ff", "#f0883e", "#d2a8ff"];
const MPPT_KINDS = [["power", "výkon", "W"], ["voltage", "napětí", "V"], ["current", "proud", "A"]];
function MpptChart({ id, present }) {
  // vlastní okno a posun (výchozí 24 h) — nezávislé na grafu modulu níže
  const [win, setWin] = useState(2);
  const [offset, setOffset] = useState(0);
  const step = (dir) => setOffset((o) => Math.max(0, Math.min(525600, o + dir * WIN[win].min)));
  const [sel, setSel] = useState(() => {
    try { const s = localStorage.getItem("mppt_sel_" + id); if (s) return new Set(JSON.parse(s)); } catch (e) { /* */ }
    return new Set(["pv_power_1", "pv_power_2", "pv_power_3", "pv_power_4"]);
  });
  const [hist, setHist] = useState({});
  const toggle = (k) => setSel((s) => {
    const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k);
    try { localStorage.setItem("mppt_sel_" + id, JSON.stringify([...n])); } catch (e) { /* */ }
    return n;
  });
  const keys = [...sel].filter((k) => present.includes(k));
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const out = {};
      await Promise.all(keys.map(async (k) => {
        try { out[k] = (await api.history(id, k, WIN[win].min, offset)).points; } catch (e) { out[k] = []; }
      }));
      if (alive) setHist(out);
    };
    load();
    const t = offset === 0 ? setInterval(load, 60000) : null;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [id, keys.join(","), win, offset]);
  const series = keys.map((k) => {
    const [, kind, n] = k.split("_");
    const kd = MPPT_KINDS.find((x) => x[0] === kind) || MPPT_KINDS[0];
    return { label: `MPPT ${n} ${kd[1]}`, color: MPPT_COLORS[(Number(n) - 1) % 4],
             points: hist[k] || [], ...(kind === "power" ? {} : { unit: kd[2], axis: "right" }) };
  });
  return (
    <div style={{ margin: "4px 0 10px", padding: "8px 10px", border: "1px dashed var(--border, #30363d)", borderRadius: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", fontSize: 12, marginBottom: 6 }}>
        <span className="muted" style={{ marginRight: 4 }}>Období:</span>
        {WIN.map((w, i) => (
          <button key={w.min} className="btn" onClick={() => { setWin(i); setOffset(0); }}
                  style={{ padding: "2px 9px", fontSize: 12, fontWeight: i === win ? 700 : 400,
                           outline: i === win ? "1.5px solid var(--blue, #58a6ff)" : "none" }}>{w.label}</button>))}
        <span style={{ flex: 1 }} />
        {offset > 0 && <button className="btn" style={{ padding: "2px 9px" }} onClick={() => setOffset(0)} title="zpět na teď">teď</button>}
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(1)} title="o úsek zpět">◀</button>
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(-1)} disabled={offset === 0} title="o úsek vpřed">▶</button>
        <span className="muted" style={{ marginLeft: 6 }}>{rangeLabel(WIN[win].min, offset)}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 12, marginBottom: 4 }}>
        <span className="muted">Porovnat v grafu:</span>
        {MPPT_KINDS.map(([kind, lab, unit]) => (
          <span key={kind} style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            <span className="muted">{lab} ({unit}):</span>
            {[1, 2, 3, 4].map((n) => { const k = `pv_${kind}_${n}`; const ok = present.includes(k); return (
              <label key={k} style={{ display: "inline-flex", alignItems: "center", gap: 3, opacity: ok ? 1 : 0.35, cursor: ok ? "pointer" : "default" }}
                     title={ok ? "" : "zatím bez dat"}>
                <input type="checkbox" checked={sel.has(k)} disabled={!ok} onChange={() => toggle(k)} />
                <span style={{ color: MPPT_COLORS[n - 1], fontWeight: 600 }}>{n}</span>
              </label>); })}
          </span>))}
      </div>
      {keys.length
        ? <MultiChart series={series} height={220} name={`${id}-mppt`} />
        : <p className="muted" style={{ fontSize: 12, margin: "6px 0" }}>Zaškrtni, co chceš porovnat.</p>}
      <p className="muted" style={{ fontSize: 11, margin: "4px 0 0" }}>
        Výkon na levé ose (kW), napětí a proud čárkovaně na pravé ose (sdílené měřítko).
      </p>
    </div>
  );
}

// v1.15.3: co má uživatel na úvodní stránce rozbalené. Výchozí je VŠE sbalené; rozbalené klíče se ukládají k účtu
// (ui_prefs.dash_open), takže stav drží napříč zařízeními a prohlížeči.
const FoldCtx = createContext(null);
function useFold() {
  const ctx = useContext(FoldCtx);
  const [local, setLocal] = useState({});
  return ctx || { open: local, toggle: (k) => setLocal((o) => ({ ...o, [k]: !o[k] })), setMany: (m) => setLocal((o) => ({ ...o, ...m })) };
}
function FoldProvider({ children }) {
  const [open, setOpen] = useState(null);            // null = ještě se načítá z účtu
  const timer = useRef(null);
  useEffect(() => { api.getPrefs().then((r) => setOpen(r.prefs?.dash_open || {})).catch(() => setOpen({})); }, []);
  const save = (next) => {
    setOpen(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { api.setPrefs({ dash_open: Object.fromEntries(Object.entries(next).filter(([, v]) => v)) }).catch(() => {}); }, 500);
  };
  if (open === null) return <p className="muted">Načítám rozložení…</p>;
  return <FoldCtx.Provider value={{ open, toggle: (k) => save({ ...open, [k]: !open[k] }), setMany: (m) => save({ ...open, ...m }) }}>{children}</FoldCtx.Provider>;
}
// Sbalovací oblast úvodní stránky: výrazná lišta s názvem; obsah se vykreslí (a začne načítat data) až po rozbalení.
function Fold({ k, title, note, children }) {
  const { open, toggle } = useFold();
  const isOpen = !!open[k];
  return (
    <div style={{ margin: "10px 0" }}>
      <button type="button" className="group-toggle section" aria-expanded={isOpen} onClick={() => toggle(k)} title={isOpen ? "Sbalit" : "Rozbalit"}>
        <span className="group-toggle-arrow">{isOpen ? "▾" : "▸"}</span>
        <span>{title}</span>
        {note && <span className="group-toggle-count">{note}</span>}
        <span className="group-toggle-act" style={note ? undefined : { marginLeft: "auto" }}>{isOpen ? "Sbalit" : "Rozbalit"}</span>
      </button>
      {isOpen && <div style={{ marginTop: 8 }}>{children}</div>}
    </div>
  );
}

function DevicePanel({ id, locality, lastSeen, hidden = [], adapter, control = [] }) {
  const [latest, setLatest] = useState(null);
  const [hist, setHist] = useState([]);
  const [chartMetric, setChartMetric] = useState("pv_power");
  const [gridprot, setGridprot] = useState(false);
  // skupiny boxíků: výchozí sbalené, stav se ukládá k účtu uživatele (v1.15.3; klíč „dev:<zařízení>:<skupina>“)
  const fold = useFold();
  const gk = (gid) => `dev:${id}:${gid}`;
  const toggleGroup = (gid) => fold.toggle(gk(gid));
  const setAllOpen = (v) => fold.setMany(Object.fromEntries(groups.map((g) => [gk(g.id), v])));
  const [win, setWin] = useState(2);   // výchozí 24 h (jednotně se všemi grafy)
  const [offset, setOffset] = useState(0);
  const err = useRef(false);
  const picked = useRef(false);
  const step = (dir) => setOffset((o) => Math.max(0, Math.min(525600, o + dir * WIN[win].min)));

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const l = await api.latest(id);
        if (!alive) return;
        setLatest(l);
        const cm = l.metrics.pv_power ? "pv_power" : (Object.keys(l.metrics)[0] || "pv_power");
        if (!picked.current) setChartMetric(cm);
        err.current = false;
      } catch (e) { err.current = true; }
    };
    tick();
    const t = setInterval(tick, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [id]);

  useEffect(() => {
    let alive = true;
    const fetchHist = async () => {
      try { const h = await api.history(id, chartMetric, WIN[win].min, offset); if (alive) setHist(h.points); }
      catch (e) { /* ignore */ }
    };
    fetchHist();
    const t = offset === 0 ? setInterval(fetchHist, 60000) : null;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [id, chartMetric, win, offset]);

  if (!latest) return (
    <section className="device"><div className="device-head"><span className="id">{id}</span></div>
      <p className="muted">Načítám…</p></section>
  );

  const metrics = latest.metrics;
  const active = latest.active ?? (Object.keys(metrics).length > 0);
  const mode = latest.states?.operation_mode;
  const auto = latest.states?.automation;
  const forcing = (mode && !["GENERAL", "SELF_USE"].includes(mode)) || !!auto;
  const present = Object.keys(metrics).filter((k) => !hidden.includes(k));
  const groups = groupMetrics(present);

  const renderCard = (k) => {
    const f = fmt(k, metrics[k]);
    return (
      <div key={k} className={`card ${ACCENT[k] ? "accent-" + ACCENT[k] : ""}`}
           onClick={() => { picked.current = true; setChartMetric(k); }}
           title="Zobrazit v grafu"
           style={{ cursor: "pointer", outline: k === chartMetric ? "1.5px solid var(--blue, #58a6ff)" : "none", outlineOffset: 1 }}>
        <div className="label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Icon name={iconFor(k)} size={14} style={{ opacity: 0.65 }} />{LABELS[k] || k}
        </div>
        <div className="value">{f.value}<span className="unit">{f.unit}</span></div>
        {k.startsWith("battery_soc") && (
          <div className="soc-bar"><i style={{ width: `${Math.min(100, Math.max(0, metrics[k].value))}%` }} /></div>
        )}
      </div>
    );
  };

  return (
    <section className="device">
      <div className="device-head">
        <span className="dot" title={active ? "aktivní" : "neaktivní"}
              style={{ width: 9, height: 9, borderRadius: "50%", background: active ? "var(--green)" : "#e06c75" }} />
        <h2>{id}</h2>
        {locality && <span className="mode-chip" style={{ textTransform: "none" }}>📍 {locality}</span>}
        {mode && <span className="mode-chip">{mode}</span>}
        {!active && <span className="mode-chip" style={{ color: "#e06c75", borderColor: "#e06c75" }}>neaktivní</span>}
        {adapter === "esit_uf300" && <button className="btn" style={{ marginLeft: "auto", fontWeight: 700 }} onClick={() => setGridprot(true)}>🛡 Detail ochrany</button>}
      </div>
      {gridprot && <GridProtDetail moduleId={id} name={id} onClose={() => setGridprot(false)} />}
      {!active && (
        <p className="muted" style={{ fontSize: 13, marginTop: -4 }}>
          Žádná čerstvá data{lastSeen ? ` — naposledy ${new Date(lastSeen).toLocaleString("cs-CZ")}` : ""}.
        </p>
      )}
      {forcing && (
        <div className="mode-banner charge">
          {(() => {
            const disch = mode === "ECO_DISCHARGE";
            const act = disch ? "vybíjení do sítě" : "nabíjení";
            return auto
              ? `🤖 ŘÍDÍ AUTOMATIZACE „${auto}" → ${act}${mode ? ` (${mode})` : ""}`
              : `⚡ NUCENÉ ${disch ? "VYBÍJENÍ DO SÍTĚ" : "NABÍJENÍ"} (ručně) — režim ${mode}`;
          })()}
        </div>
      )}
      {groups.length > 1 && (
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", margin: "0 0 6px" }}>
          <button className="btn" style={{ padding: "2px 10px", fontSize: 12.5 }} onClick={() => setAllOpen(true)}>▾ rozbalit vše</button>
          <button className="btn" style={{ padding: "2px 10px", fontSize: 12.5 }} onClick={() => setAllOpen(false)}>▸ sbalit vše</button>
        </div>
      )}
      {groups.map((g) => { const isOpen = !!fold.open[gk(g.id)]; return (
        <div key={g.id} style={{ marginBottom: 8 }}>
          <button type="button" className="group-toggle" aria-expanded={isOpen} onClick={() => toggleGroup(g.id)}
                  title={isOpen ? "Sbalit skupinu" : "Rozbalit skupinu"}>
            <span className="group-toggle-arrow">{isOpen ? "▾" : "▸"}</span>
            <Icon name={g.icon} size={16} /> <span>{g.label}</span>
            <span className="group-toggle-count">{g.items.length} {g.items.length === 1 ? "hodnota" : g.items.length < 5 ? "hodnoty" : "hodnot"}</span>
            <span className="group-toggle-act">{isOpen ? "Sbalit" : "Rozbalit"}</span>
          </button>
          {isOpen && <>
            <div className="cards" style={{ marginTop: 8 }}>
              {g.items.map(renderCard)}
            </div>
            {g.id === "mppt" && <MpptChart id={id} present={present} />}
          </>}
        </div>
      ); })}
      {active && (
      <div className="chart-wrap">
        <div className="chart-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span>{LABELS[chartMetric] || chartMetric}</span>
          <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>· {rangeLabel(WIN[win].min, offset)}</span>
          <span style={{ flex: 1 }} />
          {offset > 0 && <button className="btn" style={{ padding: "2px 9px" }} onClick={() => setOffset(0)} title="zpět na teď">teď</button>}
          <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(1)} title="o úsek zpět">◀</button>
          <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(-1)} disabled={offset === 0} title="o úsek vpřed">▶</button>
          <button className="btn" style={{ padding: "2px 11px", fontSize: 16, lineHeight: 1, marginLeft: 6 }}
                  onClick={() => { setWin((w) => Math.max(0, w - 1)); setOffset(0); }} disabled={win === 0} title="kratší okno">−</button>
          <span className="muted" style={{ minWidth: 50, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{WIN[win].label}</span>
          <button className="btn" style={{ padding: "2px 11px", fontSize: 16, lineHeight: 1 }}
                  onClick={() => { setWin((w) => Math.min(WIN.length - 1, w + 1)); setOffset(0); }} disabled={win === WIN.length - 1} title="delší okno (až 30 dní)">+</button>
        </div>
        {hist.length >= 2
          ? <TimeChart points={hist} unit={metrics[chartMetric]?.unit} color={CHART_COLOR[chartMetric] || "#3fb950"}
                       name={`${id}-${chartMetric}`} label={chartMetric} />
          : <p className="muted" style={{ fontSize: 13, padding: "24px 0", textAlign: "center" }}>Pro tuto veličinu zatím není dost dat v tomto okně.</p>}
      </div>
      )}
    </section>
  );
}


// ⚡ Energetický tok lokality — animovaný diagram (FVE / síť / baterie / dům / spotřebiče)
const ACT_CZ = { charge_pv: "nabíjení z FVE", charge_grid: "nabíjení ze sítě", discharge_grid: "vybíjení do sítě",
                 discharge_load: "vybíjení do domu", idle: "self-use", export: "prodej přebytku" };
// ikona (emoji / SVG cesta) vykreslená se středem v (cx, cy) a velikostí size
function Ico({ icon, cx, cy, size }) {
  if (!icon) return null;
  return String(icon).startsWith("/")
    ? <image href={icon} x={cx - size / 2} y={cy - size / 2} width={size} height={size} style={{ pointerEvents: "none" }} />
    : <text x={cx} y={cy + size * 0.36} textAnchor="middle" fontSize={size} style={{ pointerEvents: "none" }}>{icon}</text>;
}
// slunce + mrak: frac 0 = bez mraku, 1 = mrak zakryje celé slunce (roste a posouvá se zprava do středu)
function SunCloud({ cx, cy, base, sun, cloud, frac }) {
  const f = Math.max(0, Math.min(1, frac || 0));
  const size = base * (0.45 + 0.95 * f);
  const x = cx + (1 - f) * base * 0.55;
  return (<>
    <Ico icon={sun} cx={cx} cy={cy} size={base} />
    {cloud && f > 0.04 && <Ico icon={cloud} cx={x} cy={cy} size={size} />}
  </>);
}

// 🚘 Uzel auta: ikona + zástrčka vlevo, texty ve sloupci vpravo (nic se nekříží). Kabel (cable) od wallboxu
// vede po levém okraji boxu a končí v konektoru — kreslí se až po boxu, protíná jen levý rámeček u ikony.
function CarNode({ x, y, w, h, m = 1, title, value, sub, sub2, sub3, accent, plugged, charging, cable }) {
  const cy = y + h / 2;
  const tx = x + 44 * m;                        // začátek textového sloupce
  const g = "#3fb950";
  const px = x + 3 * m, py = cy + 2 * m;        // konec kabelu = konektor
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10 * m} fill="var(--bg)" stroke={accent || "var(--border)"} strokeWidth={1.4 * m} />
      <text x={x + 12 * m} y={cy + 8 * m} fontSize={22 * m}>🚘</text>
      <text x={tx} y={y + 12 * m} fontSize={9 * m} fill="var(--muted)">{title}</text>
      <text x={tx} y={y + 27 * m} fontSize={14 * m} fontWeight="700" fill={accent || "var(--fg)"}>{value}</text>
      {sub && <text x={tx} y={y + 39 * m} fontSize={8.5 * m} fill="var(--muted)">{sub}</text>}
      {sub2 && <text x={tx} y={y + 52 * m} fontSize={7.5 * m} fill="var(--muted)" opacity="0.8">{sub2}</text>}
      {sub3 && <text x={tx} y={y + 63 * m} fontSize={9.5 * m} fontWeight="600" fill="var(--fg)">{sub3}</text>}
      {plugged && (
        <g className={charging ? "plug-blink fast" : undefined}>
          {cable && <path d={cable} fill="none" stroke={g} strokeWidth={4 * m} strokeLinecap="round" />}
          <rect x={px} y={cy - 1 * m} width={7 * m} height={6 * m} rx={1.5 * m} fill={g} />
          <rect x={px + 7 * m} y={cy + 0.2 * m} width={3.2 * m} height={1.3 * m} fill={g} />
          <rect x={px + 7 * m} y={cy + 2.7 * m} width={3.2 * m} height={1.3 * m} fill={g} />
          {charging
            ? <text x={px + 3.5 * m} y={cy - 3 * m} textAnchor="middle" fontSize={8 * m} fill={g}>⚡</text>
            : <g>
                <circle cx={px + 3.5 * m} cy={cy - 6.5 * m} r={5 * m} fill="var(--amber, #d29922)" stroke="var(--bg)" strokeWidth={1 * m} />
                <rect x={px + 1.2 * m} y={cy - 9.3 * m} width={1.6 * m} height={5.6 * m} fill="var(--bg)" />
                <rect x={px + 4.2 * m} y={cy - 9.3 * m} width={1.6 * m} height={5.6 * m} fill="var(--bg)" />
              </g>}
        </g>)}
    </g>
  );
}

function FlowNode({ x, y, w = 150, h = 84, icon, title, value, sub, sub2, sub3, accent, m = 1, overlay, auditKey, onAudit, shape, onClick }) {
  const hov = auditKey && onAudit ? { onMouseEnter: (e) => onAudit(auditKey, e), onMouseLeave: () => onAudit(null),
                                      style: { cursor: "help", textDecoration: "underline dotted" } } : {};
  if (h < 80 * m) {   // kompaktní box (výstupy, TČ v desktop layoutu): ikona vlevo, texty se vejdou DOVNITŘ
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx={10 * m} fill="var(--bg)" stroke={accent || "var(--border)"} strokeWidth={1.4 * m} />
        {String(icon).startsWith("/")
          ? <image href={icon} x={x + 7 * m} y={y + h / 2 - 11 * m} width={22 * m} height={22 * m} />
          : <text x={x + 16 * m} y={y + h / 2 + 7 * m} fontSize={19 * m}>{icon}</text>}
        <text x={x + w / 2 + 10 * m} y={y + 15 * m} textAnchor="middle" fontSize={9.5 * m} fill="var(--muted)">{title}</text>
        <text x={x + w / 2 + 10 * m} y={y + 31 * m} textAnchor="middle" fontSize={12.5 * m} fontWeight="700" fill={accent || "var(--fg)"} {...hov}>{value}</text>
        {sub && <text x={x + w / 2 + 10 * m} y={y + 45 * m} textAnchor="middle" fontSize={9 * m} fill="var(--muted)">{sub}</text>}
        {sub2 && <text x={x + w / 2 + 10 * m} y={y + 57 * m} textAnchor="middle" fontSize={8 * m} fill="var(--muted)" opacity="0.8">{sub2}</text>}
        {sub3 && <text x={x + w / 2 + 10 * m} y={y + 68 * m} textAnchor="middle" fontSize={9.5 * m} fontWeight="600" fill="var(--fg)">{sub3}</text>}
      </g>
    );
  }
  return (
    <g onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      {shape === "ellipse"
        ? <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2 + 6 * m} ry={h / 2 + 4 * m} fill="var(--bg)" stroke={accent || "var(--border)"} strokeWidth={1.4 * m} />
        : <rect x={x} y={y} width={w} height={h} rx={12 * m} fill="var(--bg)" stroke={accent || "var(--border)"} strokeWidth={1.4 * m} />}
      {overlay
        ? <>
            <Ico icon={icon} cx={x + w / 2 - 24 * m} cy={y + 22 * m} size={26 * m} />
            <SunCloud cx={x + w / 2 + 22 * m} cy={y + 22 * m} base={28 * m} sun={overlay.sun} cloud={overlay.cloud} frac={overlay.frac} />
          </>
        : String(icon).startsWith("/")
          ? <image href={icon} x={x + w / 2 - 15 * m} y={y + 7 * m} width={30 * m} height={30 * m} />
          : <text x={x + w / 2} y={y + 30 * m} textAnchor="middle" fontSize={24 * m}>{icon}</text>}
      <text x={x + w / 2} y={y + 48 * m} textAnchor="middle"
            fontSize={(String(title).length > 30 ? 7.6 : String(title).length > 18 ? 9 : 11) * m} fill="var(--muted)">{title}</text>
      <text x={x + w / 2} y={y + 66 * m} textAnchor="middle" fontSize={13.5 * m} fontWeight="700" fill={accent || "var(--fg)"} {...hov}>{value}</text>
      {sub && <text x={x + w / 2} y={y + 79 * m} textAnchor="middle" fontSize={10 * m} fill="var(--muted)">{sub}</text>}
    </g>
  );
}

// ===== volitelné ikonky uzlů (uloženo v prohlížeči) =====
const FLOW_ICON_CHOICES = {
  pv: ["/flow-icons/fve.svg", "🔆", "🔅", "🔋", "🏭"],
  sun: ["☀️", "🌞", "🌤️", "🔆"],
  grid: ["🗼", "⚡", "🔌", "🏭", "🛰️", "/flow-icons/distribuce.svg"],
  home: ["🏠", "🏡", "🏢", "🛖", "🏰", "/flow-icons/dum.svg"],
  hp: ["🌀", "♨️", "❄️", "🌡️", "💨", "/flow-icons/tepelne-cerpadlo.svg"],
  bat: ["🔋", "/flow-icons/baterie.svg"],
  heat: ["♨️", "🔥", "/flow-icons/topeni.svg"],
  cloud: ["☁️", "🌥️", "🌫️", "/flow-icons/mrak.svg"],
};
const FLOW_ICON_DEFAULT = { pv: "/flow-icons/fve.svg", sun: "☀️", grid: "🗼", home: "🏠", hp: "🌀", bat: "🔋", heat: "♨️", cloud: "☁️" };
const FLOW_ICON_LABEL = { pv: "Znak FVE", sun: "Slunce", cloud: "Mrak (oblačnost)", grid: "Distribuce", home: "Dům", hp: "Tep. čerpadlo", bat: "Baterie", heat: "Topné výstupy" };
// pořadí: vestavěné → výchozí pro všechny (server, nastaví admin) → osobní volba (server, per uživatel,
// sleduje tě na všech zařízeních; ukládá se automaticky při kliknutí)
function useFlowIcons() {
  const [srv, setSrv] = useState({});      // výchozí pro všechny (admin)
  const [mine, setMine] = useState({});    // uložené pro tento účet
  const [draft, setDraft] = useState({});  // rozpracovaný výběr (neuložený)
  useEffect(() => {
    api.getUiDefault("flow-icons").then((r) => setSrv(r.value || {})).catch(() => {});
    api.getUiPref("flow-icons").then((r) => setMine(r.value || {})).catch(() => {});
  }, []);
  const ic = { ...FLOW_ICON_DEFAULT, ...srv, ...mine, ...draft };
  const pick = (k, v) => setDraft({ ...draft, [k]: v });
  const saveForMe = async () => { const n = { ...mine, ...draft }; await api.setUiPref("flow-icons", n); setMine(n); setDraft({}); };
  const saveAsDefault = async () => { await api.setUiDefault("flow-icons", ic); setSrv(ic); await api.delUiPref("flow-icons").catch(() => {}); setMine({}); setDraft({}); };
  const resetMine = async () => { await api.delUiPref("flow-icons").catch(() => {}); setMine({}); setDraft({}); };
  return [ic, pick, { saveForMe, saveAsDefault, resetMine, dirty: Object.keys(draft).length > 0, hasMine: Object.keys(mine).length > 0 }];
}
function FlowIconPicker({ ic, pick, onClose, extra }) {
  const { has } = useAuth();
  const [custom, setCustom] = useState({});       // element -> [{id,url,bytes}]
  const [target, setTarget] = useState(null);     // element čekající na Ctrl+V
  const [msg, setMsg] = useState("");
  const [transp, setTransp] = useState(true);
  const [tol, setTol] = useState(40);
  const loadCustom = () => api.listUiIcons().then((rows) => {
    const by = {}; rows.forEach((r) => (by[r.element] = by[r.element] || []).push(r)); setCustom(by);
  }).catch(() => {});
  useEffect(() => { loadCustom(); }, []);
  const upload = async (el, blob) => {
    setMsg("⏳ zpracovávám…");
    try {
      const r = await api.uploadUiIcon(el, blob, { transparent: transp, tol });
      pick(el, r.url); await loadCustom(); setMsg(`✓ uloženo (${r.bytes} B) a přiřazeno k „${FLOW_ICON_LABEL[el]}"`);
    } catch (e) { setMsg("Chyba: " + e.message); }
    setTarget(null);
  };
  const onPaste = (e) => {
    if (!target) return;
    const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (!it) { setMsg("Ve schránce není obrázek (udělej print screen / kopii výřezu a Ctrl+V)."); return; }
    e.preventDefault(); upload(target, it.getAsFile());
  };
  const delIcon = async (el, r) => {
    if (!window.confirm("Smazat tuto vlastní ikonku?")) return;
    try { await api.deleteUiIcon(r.id); if (ic[el] === r.url) pick(el, FLOW_ICON_DEFAULT[el]); await loadCustom(); } catch (e) { setMsg(e.message); }
  };
  return (
    <div tabIndex={0} onPaste={onPaste}
         style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", padding: "6px 10px",
                  background: "var(--bg2, #161b22)", borderRadius: 8, margin: "6px 0", fontSize: 13,
                  outline: target ? "2px dashed var(--blue, #58a6ff)" : "none" }}>
      {target && <div style={{ flexBasis: "100%", color: "var(--blue, #58a6ff)", fontSize: 12.5 }}>
        📋 Vlož obrázek ze schránky pro „{FLOW_ICON_LABEL[target]}": stiskni <b>Ctrl+V</b> (Windows: Win+Shift+S vybere výřez do schránky).
        Server ho zmenší na 64×64 a uloží jako WebP (~1–3 kB). <span style={{ cursor: "pointer" }} onClick={() => setTarget(null)}>✖ zrušit</span>
        <div style={{ marginTop: 4, fontSize: 12 }} className="muted">
          <label style={{ marginRight: 12 }}><input type="checkbox" checked={transp} onChange={(e) => setTransp(e.target.checked)} />{" "}
            🧹 průhledné pozadí (barva okrajů se odebere — vnitřní plochy zůstanou)</label>
          tolerance <input type="range" min="0" max="120" value={tol} onChange={(e) => setTol(Number(e.target.value))} disabled={!transp} style={{ verticalAlign: "middle", width: 110 }} /> {tol}
          <span> · málo = jen přesná barva, hodně = i přechody/šum (JPG)</span>
        </div>
      </div>}
      {msg && <div style={{ flexBasis: "100%", fontSize: 12 }} className="muted">{msg}</div>}
      {Object.keys(FLOW_ICON_CHOICES).map((k) => (
        <span key={k}>
          <span className="muted" style={{ fontSize: 11.5, marginRight: 4 }}>{FLOW_ICON_LABEL[k]}:</span>
          {has("admin") && <span title="vložit vlastní obrázek ze schránky (Ctrl+V)" onClick={() => { setTarget(k); setMsg(""); }}
                                 style={{ cursor: "pointer", fontSize: 13, padding: "1px 4px", borderRadius: 6,
                                          outline: target === k ? "2px solid var(--blue, #58a6ff)" : "1px dashed var(--border)", marginRight: 3 }}>📋</span>}
          {(custom[k] || []).map((r) => (
            <span key={"c" + r.id} style={{ position: "relative", display: "inline-block" }}>
              <span onClick={() => pick(k, r.url)}
                    style={{ cursor: "pointer", padding: "1px 3px", borderRadius: 6, display: "inline-block",
                             outline: ic[k] === r.url ? "2px solid var(--blue, #58a6ff)" : "none" }}>
                <img src={r.url} alt="" title={`vlastní · ${r.bytes} B`} style={{ width: 19, height: 19, verticalAlign: "-3px" }} />
              </span>
              {has("admin") && <span onClick={() => delIcon(k, r)} title="smazat" className="muted"
                                     style={{ cursor: "pointer", fontSize: 9, position: "absolute", top: -6, right: -4 }}>✖</span>}
            </span>))}
          {FLOW_ICON_CHOICES[k].map((e) => (
            <span key={e} onClick={() => pick(k, e)}
                  style={{ cursor: "pointer", fontSize: 17, padding: "1px 3px", borderRadius: 6, display: "inline-block",
                           outline: ic[k] === e ? "2px solid var(--blue, #58a6ff)" : "none" }}>
              {e.startsWith("/") ? <img src={e} alt="" style={{ width: 19, height: 19, verticalAlign: "-3px" }} /> : e}
            </span>
          ))}
        </span>
      ))}
      <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {extra?.dirty && <span style={{ fontSize: 11.5, color: "var(--amber)" }}>● neuložený výběr</span>}
        <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={!extra?.dirty}
                onClick={() => extra.saveForMe().then(() => setMsg("✓ Uloženo jako výchozí pro tento účet (všechna tvá zařízení).")).catch((e) => setMsg(e.message))}
                title="vybrané ikonky uložit jen pro přihlášený účet">💾 nastavit vybrané ikonky jako výchozí pro tento účet</button>
        {has("admin") && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }}
                                 onClick={() => { if (window.confirm("Nastavit vybrané ikonky jako výchozí pro VŠECHNY uživatele?")) extra.saveAsDefault().then(() => setMsg("✓ Uloženo jako výchozí pro všechny uživatele.")).catch((e) => setMsg(e.message)); }}
                                 title="vybrané ikonky uložit jako výchozí pro všechny uživatele (admin)">💾 nastavit vybrané ikonky jako výchozí pro všechny</button>}
        {(extra?.hasMine || extra?.dirty) && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }}
                                   onClick={() => extra.resetMine().then(() => setMsg("Osobní volba zahozena — platí výchozí pro všechny."))}
                                   title="zahodit osobní volbu i neuložený výběr, použít výchozí pro všechny">↩ výchozí</button>}
        <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={onClose}>hotovo</button>
      </span>
    </div>
  );
}
function FlowEdge({ d, kw, color, active, label, lx, ly, m = 1 }) {
  const wdt = Math.min(6, 1.6 + Math.abs(kw) / 2.5) * m;
  return (
    <g>
      <path d={d} fill="none" stroke={active ? color : "var(--border)"} strokeWidth={active ? wdt : 3.6 * m}
            strokeLinecap="round" className={active ? "eflow-anim" : ""}
            strokeDasharray={active ? `${9 * m} ${9 * m}` : `${4 * m} ${7 * m}`} opacity={active ? 0.9 : 0.6}
            markerEnd={active ? `url(#efarr-${color.replace("#", "")})` : undefined} />
      {active && [0, 1].map((i) => {
        const r = Math.max(7.8 * m, wdt * 1.45);
        return (
          <g key={i}>
            <circle r={r} fill={color} stroke="var(--bg)" strokeWidth={1.2 * m} />
            <text x="0" y="0" textAnchor="middle" dominantBaseline="central"
                  fontSize={r * 1.45} style={{ pointerEvents: "none" }}>⚡</text>
            <animateMotion dur="2.2s" begin={`${-1.1 * i}s`} repeatCount="indefinite" path={d} />
          </g>
        );
      })}
      {active && <text x={lx} y={ly} textAnchor="middle" fontSize={11.5 * m} fontWeight="700" fill={color}
                       stroke="var(--bg)" strokeWidth={3 * m} paintOrder="stroke">{label}</text>}
    </g>
  );
}
const CLOUD_WORD = (p) => (p == null ? null : p < 25 ? "slunečno" : p < 50 ? "polojasno" : p < 75 ? "zataženo" : "škaredě zataženo");
function weatherTitle(cd) {
  if (!cd || !cd.length) return "FVE";
  const t = CLOUD_WORD(cd[0]?.cloud_pct), z = CLOUD_WORD(cd[1]?.cloud_pct);
  return `dnes ${t}${z ? ` · zítra ${z}` : ""}`;
}
// ☀️ FVE box ve třech sloupcích: DNES (počasí, plán, vyrobeno) · ZÍTRA (počasí, plán) · TEĎ (výkon). v1.4.1
function PvNode({ x, y, w, h, m = 1, ic, d, pvKw, onAudit, onClick }) {
  const cd = d.cloud_days || [];
  const fc = d.pv_forecast_days || [];
  const frac = (p) => (p == null ? 0 : Math.max(0, Math.min(1, p / 100)));
  const word = (p) => CLOUD_WORD(p) || "—";
  const wfs = (t) => Math.min(8 * ts, (w / 4 - 6) / (Math.max(1, t.length) * 0.56));   // slovo se musí vejít do sloupce
  const hov = onAudit ? { onMouseEnter: (e) => onAudit("pv_w", e), onMouseLeave: () => onAudit(null),
                          style: { cursor: "help", textDecoration: "underline dotted" } } : {};
  const col = w / 4;
  const cx = (i) => x + col * i + col / 2;
  const DAYS = ["ne", "po", "út", "st", "čt", "pá", "so"];
  const hdr = (i, base) => {           // ["DNES", "út 27.10."] — datum z predikce, jinak z kalendáře
    const dd = new Date(); dd.setDate(dd.getDate() + i);
    const dt = fc[i]?.day ? new Date(fc[i].day) : dd;
    return [base, `${DAYS[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}.`];
  };
  const green = "#3fb950", blue = "#58a6ff";   // jednotná logika: modrá = predikce/plán, zelená = skutečnost (vyrobeno, výkon)
  const active = pvKw > 0.05;
  const fs = (v) => v * m;                       // svislé rozložení
  const ts = m * Math.min(1, w / 300);           // velikost písma — v užším boxu (mobil 185) menší, ať se sloupce nepřekrývají
  const plan = (i) => fc[i] ? `${fc[i].corrected ? "≈" : ""}${fc[i].kwh.toFixed(0)} kWh` : "—";   // ≈ = podlaha tmavého dne (korekce Open-Meteo)
  const planTitle = (i) => fc[i]?.corrected
    ? `Open-Meteo hlásil ${fc[i].om_raw_kwh} kWh, podlaha tmavého dne zvedla na ${fc[i].om_corr_kwh} kWh (Lokality → Podlaha tmavého dne)` : null;
  const Col = ({ i, head, color, children }) => (<g>
    <text x={cx(i)} y={y + fs(11)} textAnchor="middle" fontSize={8 * ts} fontWeight="700" fill={color} letterSpacing="0.4">{Array.isArray(head) ? head[0] : head}</text>
    {Array.isArray(head) && head[1] && <text x={cx(i)} y={y + fs(19)} textAnchor="middle" fontSize={6.5 * ts} fill={color}>{head[1]}</text>}
    {children}
  </g>);
  return (
    <g onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      <rect x={x} y={y} width={w} height={h} rx={12 * m} fill="var(--bg)" stroke={active ? green : "var(--border)"} strokeWidth={1.4 * m} />
      {[1, 2, 3].map((i) => <line key={i} x1={x + col * i} y1={y + fs(6)} x2={x + col * i} y2={y + h - fs(6)} stroke="var(--border)" strokeWidth={0.8 * m} opacity="0.7" />)}
      <Col i={0} head={hdr(0, "DNES")} color="var(--muted)">
        <SunCloud cx={cx(0)} cy={y + fs(33)} base={fs(18)} sun={ic.sun} cloud={ic.cloud} frac={frac(cd[0]?.cloud_pct)} />
        <text x={cx(0)} y={y + fs(49)} textAnchor="middle" fontSize={wfs(word(cd[0]?.cloud_pct))} fill="var(--muted)">{word(cd[0]?.cloud_pct)}</text>
        <text x={cx(0)} y={y + fs(60)} textAnchor="middle" fontSize={7 * ts} fill="var(--muted)">plán</text>
        <text x={cx(0)} y={y + fs(70)} textAnchor="middle" fontSize={10 * ts} fontWeight="700" fill={blue}>{planTitle(0) && <title>{planTitle(0)}</title>}{plan(0)}</text>
        <text x={cx(0)} y={y + fs(79)} textAnchor="middle" fontSize={7 * ts} fill="var(--muted)">vyrobeno</text>
        <text x={cx(0)} y={y + fs(89)} textAnchor="middle" fontSize={10 * ts} fontWeight="700" fill={green}>{(d.today_kwh ?? 0).toFixed(1)} kWh</text>
      </Col>
      {[1, 2].map((i) => (
        <Col key={i} i={i} head={hdr(i, i === 1 ? "ZÍTRA" : "POZÍTŘÍ")} color="var(--muted)">
          <SunCloud cx={cx(i)} cy={y + fs(33)} base={fs(18)} sun={ic.sun} cloud={ic.cloud} frac={frac(cd[i]?.cloud_pct)} />
          <text x={cx(i)} y={y + fs(49)} textAnchor="middle" fontSize={wfs(word(cd[i]?.cloud_pct))} fill="var(--muted)">{word(cd[i]?.cloud_pct)}</text>
          <text x={cx(i)} y={y + fs(60)} textAnchor="middle" fontSize={7 * ts} fill="var(--muted)">plán</text>
          <text x={cx(i)} y={y + fs(70)} textAnchor="middle" fontSize={10 * ts} fontWeight="700" fill={blue}>{planTitle(i) && <title>{planTitle(i)}</title>}{plan(i)}</text>
        </Col>))}
      <Col i={3} head="TEĎ" color="var(--muted)">
        <Ico icon={ic.pv} cx={cx(3)} cy={y + fs(33)} size={fs(20)} />
        <text x={cx(3)} y={y + fs(49)} textAnchor="middle" fontSize={8 * ts} fill="var(--muted)">FVE</text>
        <text x={cx(3)} y={y + fs(60)} textAnchor="middle" fontSize={7 * ts} fill="var(--muted)">výkon</text>
        <text x={cx(3)} y={y + fs(76)} textAnchor="middle" fontSize={14 * ts} fontWeight="700" fill={active ? green : "var(--fg)"} {...hov}>{pvKw.toFixed(1)} kW</text>
      </Col>
    </g>
  );
}

// 🔎 Detail uzlu schématu: související hodnoty + nastavení/akce (ruční ovládání baterie je tady, ne pod schématem).
/** ⚡ využitelná energie po blocích podle křivky z testu baterie (null = křivka není aplikovaná) */
function useBatteryEnergy(locId) {
  const [en, setEn] = useState(null);
  useEffect(() => {
    if (!locId) return;
    let alive = true;
    const load = () => api.btEnergy(locId).then((r) => alive && setEn(r)).catch(() => {});
    load(); const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [locId]);
  return en;
}
const kwhOf = (en, idx) => en?.blocks?.find((b) => b.idx === idx)?.kwh_usable;
const fullOf = (en, idx) => en?.blocks?.find((b) => b.idx === idx)?.kwh_full ?? 0;

function NodeDetail({ kind, d, pl, hp, outs, ewDev, locId, onClose, en }) {
  const { has } = useAuth();
  const [spot, setSpot] = useState(null);
  useEffect(() => { if (kind === "grid") api.spot().then(setSpot).catch(() => {}); }, [kind]);
  const kw = (w) => `${Math.abs((w || 0) / 1000).toFixed(1)} kW`;
  const cfg = pl?.config || {};
  const Row = ({ l, v }) => <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "3px 0", borderBottom: "1px dashed var(--border)", fontSize: 13 }}><span className="muted">{l}</span><b>{v}</b></div>;
  const Links = ({ items }) => <p style={{ fontSize: 12, margin: "10px 0 0" }}>{items.filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}<a href={x.to}>{x.l}</a></span>)}</p>;
  let title = "", body = null;
  if (kind === "pv") {
    const fc = d.pv_forecast_days || [];
    title = "☀️ FVE";
    body = <>
      <Row l="výkon teď" v={kw(d.pv_w)} /><Row l="vyrobeno dnes" v={`${(d.today_kwh ?? 0).toFixed(1)} kWh`} />
      {fc.map((f) => <Row key={f.day} l={`plán ${new Date(f.day).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric" })}`} v={`${f.corrected ? "≈" : ""}${f.kwh.toFixed(0)} kWh`} />)}
      {(d.cloud_days || []).map((c) => <Row key={c.day} l={`oblačnost ${c.day.slice(8)}.${c.day.slice(5, 7)}.`} v={`${c.cloud_pct} %`} />)}
      <Links items={[has("admin") && { to: "/localities", l: "⚙ umístění, panely a podlaha predikce (Lokality)" }, { to: "/modules", l: "🧩 moduly" }]} />
    </>;
  } else if (kind === "grid") {
    title = "🗼 Distribuce (síť)";
    const g = d.grid_w || 0;
    body = <>
      <Row l={g >= 0 ? "odběr teď" : "dodávka teď"} v={kw(g)} />
      <Row l="dnes odebráno" v={`${(d.import_kwh ?? 0).toFixed(1)} kWh${d.import_czk != null ? ` · ${d.import_czk.toFixed(0)} Kč` : ""}`} />
      <Row l="dnes dodáno" v={`${(d.export_kwh ?? 0).toFixed(1)} kWh${d.export_czk != null ? ` · ${d.export_czk.toFixed(0)} Kč` : ""}`} />
      {spot?.price != null && <Row l="spot teď" v={`${Math.round(spot.price)} Kč/MWh`} />}
      {cfg.grid_export_limit_kw != null && <Row l="🛡 strop exportu (TERA)" v={`${cfg.grid_export_limit_kw} kW`} />}
      {d.audit?.grid_w?.limits && <Row l="limit měniče (43074)" v={`${d.audit.grid_w.limits.inverter_kw ?? "?"} kW`} />}
      <Row l="režim ceny" v={d.pricing_mode === "tariff" ? "pevný ceník" : "spot (OTE)"} />
      <Links items={[has("admin") && { to: "/localities", l: "⚙ ceník, distribuce, strop přetoků (Lokality)" }, has("admin") && { to: "/automation", l: "⚡ SPOT pravidla" }]} />
    </>;
  } else if (kind === "home") {
    title = "🏠 Dům";
    body = <>
      <Row l="spotřeba teď (bilance)" v={kw(d.load_w)} />
      {(() => {   // rozpis: záloha (33148) · dům dle měniče (33147) · ztráty měniče (DC − AC) · zbytek = mimo zálohu, co vidí jen elektroměr
        const ac = d.xcheck?.inverter_ac_power, dc = (d.pv_w || 0) + Math.max(0, -(d.battery_w || 0)) - Math.max(0, d.battery_w || 0);
        const loss = ac != null ? Math.max(0, dc - ac) : null;
        const inv = d.xcheck?.house_load_inv;
        const rest = inv != null ? Math.max(0, (d.load_w || 0) - inv - (loss || 0)) : null;
        return <>
          {d.backup_w != null && <Row l="  · záložní okruh (33148)" v={kw(d.backup_w)} />}
          {inv != null && <Row l="  · dům dle měniče (33147, vč. zálohy)" v={kw(inv)} />}
          {loss != null && <Row l="  · ztráty měniče (DC − AC)" v={kw(loss)} />}
          {rest != null && rest > 200 && <Row l="  · mimo měnič (vidí jen elektroměr: wallbox, TČ…)" v={kw(rest)} />}
        </>; })()}
      <Row l="spotřeba dnes" v={`${(d.cons_today_kwh ?? 0).toFixed(1)} kWh`} />
      <p className="muted" style={{ fontSize: 11.5, margin: "6px 0 0" }}>Spotřeba = FVE (DC) + odběr − dodávka − baterie (bilance), zahrnuje i ztráty měniče a vše za elektroměrem (wallbox, TČ). Měnič sám vidí jen zátěž na svém výstupu (33147) a na záloze (33148).</p>
      <Links items={[{ to: "/control", l: "🎛 řízení a spotřebiče" }]} />
    </>;
  } else if (kind === "bat") {
    title = "🔋 Baterie";
    const bw = d.battery_w || 0;
    body = <>
      <Row l="nabití celkem" v={`${d.soc != null ? Math.round(d.soc) : "?"} %`} />
      <Row l={bw >= 0 ? "nabíjení" : "vybíjení"} v={Math.abs(bw) > 50 ? kw(bw) : "klid"} />
      {d.battery_soc_1 != null && <Row l="baterie 1" v={`${Math.round(d.battery_soc_1)} % · ${kw(d.battery_w_1)}${kwhOf(en, 1) != null ? ` · ${kwhOf(en, 1).toFixed(1)} kWh` : ""}`} />}
      {d.battery_soc_2 != null && <Row l="baterie 2" v={`${Math.round(d.battery_soc_2)} % · ${kw(d.battery_w_2)}${kwhOf(en, 2) != null ? ` · ${kwhOf(en, 2).toFixed(1)} kWh` : ""}`} />}
      {d.xcheck?.battery_power_inv != null && <Row l="výkon dle měniče (33149 = jen baterie 1)" v={`${kw(d.xcheck.battery_power_inv)} · B1 dle packu ${kw(d.battery_w_1)}`} />}
      {en && <Row l={`⚡ využitelné teď do ${en.floor_pct ?? 10} % (${en.source === "nominal" ? "jmenovitě — test baterie zatím neproběhl / není použit" : en.source === "mixed" ? `zčásti test #${en.test_id}, zčásti jmenovitě` : `test #${en.test_id}`})`} v={`${en.total_usable_kwh.toFixed(2)} kWh`} />}
      {en && en.blocks.map((b) => <Row key={b.idx} l={`  ${b.name}: ${b.soc != null ? Math.round(b.soc) : "?"} % → využitelné / plná${b.source === "nominal" ? " (jmenovitě)" : ` (test #${b.test_id})`}`} v={`${(b.kwh_usable ?? 0).toFixed(2)} / ${(b.kwh_full ?? 0).toFixed(2)} kWh`} />)}
      {en && <Row l={`využitelná kapacita plné baterie (100 → ${en.floor_pct ?? 10} %)`} v={`${en.total_full_kwh.toFixed(2)} kWh z ${en.total_nominal_kwh.toFixed(1)} jmenovitých`} />}
      {en && en.total_capacity_kwh != null && <Row l="celkem v baterii teď / celková kapacita (0–100 %)" v={`${en.total_now_kwh.toFixed(2)} / ${en.total_capacity_kwh.toFixed(2)} kWh`} />}
      {en && en.blocks.filter((b) => b.kwh_total_full != null).map((b) => <Row key={"t" + b.idx} l={`  ${b.name}: celkem teď / kapacita${b.source === "test" ? ` (pod dnem testu ${b.test_floor_pct ?? "?"} % dopočteno ${(b.kwh_below_test_floor ?? 0).toFixed(2)} kWh)` : " (jmenovitě)"}`} v={`${(b.kwh_total_now ?? 0).toFixed(2)} / ${b.kwh_total_full.toFixed(2)} kWh`} />)}
      {en && en.source !== "nominal" && <Row l="jmenovitě by teď bylo nad dnem" v={`${en.total_nominal_linear_kwh.toFixed(2)} kWh`} />}
      {cfg.capacity_kwh != null && <Row l={en ? "kapacita jmenovitá (plánovač)" : "kapacita"} v={`${cfg.capacity_kwh} kWh`} />}
      {cfg.soc_min_pct != null && <Row l="bezpečnostní podlaha SoC" v={`${cfg.soc_min_pct} %`} />}
      {pl?.current && (cfg.enabled
        ? <Row l="🧠 plánovač teď" v={ACT_CZ[pl.current.action] || pl.current.action} />
        : <Row l="🧠 plán (plánovač vypnutý — neřídí)" v={`(${ACT_CZ[pl.current.action] || pl.current.action})`} />)}
      {d.control_module && (
        <div style={{ marginTop: 10, paddingLeft: 8, borderLeft: "3px solid #a371f7" }}>
          <div className="muted" style={{ fontSize: 11.5, marginBottom: 2 }}>Ruční ovládání baterie</div>
          <ForceBtn mode="charge" dev={d.control_module} soc={d.soc} maxKw={d.max_charge_kw} />
          <ForceBtn mode="discharge" dev={d.control_module} soc={d.soc} maxKw={d.max_discharge_kw} />
          <div style={{ marginTop: 6 }}><BatteryTestButton locId={locId} /></div>
        </div>)}
      <BmsCells locId={locId} />
      <Links items={[{ to: "/control", l: "🎛 plánovač, časový plán, spot pravidla" }, has("admin") && { to: "/localities", l: "⚙ hlídání článků (Lokality)" }]} />
    </>;
  } else if (kind === "hp") {
    title = "🌀 Tepelné čerpadlo";
    body = hp ? <>
      <Row l="stav" v={hp.compressor_on ? (HP_MODE_CZ[hp.hp_mode] || hp.hp_mode) : "klid"} />
      <Row l="odhad příkonu" v={kw(hp.power_est_w)} />
      {hp.t_outdoor != null && <Row l="venkovní teplota" v={`${Number(hp.t_outdoor).toFixed(1)} °C`} />}
      {hp.t_tank != null && <Row l="teplota akumulace" v={`${Number(hp.t_tank).toFixed(1)} °C`} />}
      {hp.t_buffer_set != null && <Row l="žádaná teplota" v={`${Number(hp.t_buffer_set).toFixed(1)} °C`} />}
      {hp.el_heating_today_kwh != null && <Row l="el. dnes (topení)" v={`${hp.el_heating_today_kwh} kWh`} />}
      {hp.heat_heating_today_kwh != null && <Row l="teplo dnes (topení)" v={`${hp.heat_heating_today_kwh} kWh`} />}
      {hp.fault ? <Row l="porucha" v={`ano (${hp.error_code})`} /> : null}
      <Links items={[{ to: "/heatpump", l: "🌀 stránka tepelného čerpadla (běhy, COP, denní)" }]} />
    </> : <p className="muted">Bez dat.</p>;
  } else if (kind === "backup") {
    title = "🔌 Záloha (backup výstup měniče)";
    body = <><Row l="zátěž na záloze" v={kw(d.backup_w)} />
      <p className="muted" style={{ fontSize: 11.5, margin: "6px 0 0" }}>Okruhy napájené ze zálohovaného výstupu měniče (při výpadku sítě ostrovní režim). Výstraha „Ostrovní režim" chodí do 🔔.</p></>;
  } else if (kind.startsWith("out:")) {
    const o = outs.find((x) => String(x.id) === kind.slice(4));
    title = `🔌 ${o?.name || "Spotřebič"}`;
    const ew = o ? ewDev[o.target] : null;
    body = o ? <>
      <Row l="stav" v={(ew ? ew.on : o.is_on) ? "zapnuto" : "vypnuto"} />
      {ew?.power_w != null && <Row l="příkon (eWeLink)" v={kw(ew.power_w)} />}
      {ew && <Row l="online" v={ew.online === false ? "ne" : "ano"} />}
      {o.last_decision && <Row l="poslední rozhodnutí" v={o.last_decision} />}
      {o.last_action_at && <Row l="kdy" v={new Date(o.last_action_at).toLocaleString("cs-CZ")} />}
      {pl?.config?.spiral_output_id === o.id && <Row l="role v plánovači" v="♨️ spirála (odložitelná zátěž)" />}
      <Links items={[{ to: "/control", l: "🎛 ruční spínání a časový plán (Řízení)" }, has("admin") && { to: "/ewelink", l: "⚙ eWeLink" }]} />
    </> : <p className="muted">Spotřebič nenalezen.</p>;
  }
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", zIndex: 95, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} className="panel" style={{ width: kind === "bat" ? "min(780px, 96vw)" : "min(560px, 96vw)", maxHeight: "92vh", overflow: "auto", padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <b style={{ fontSize: 15 }}>{title}</b>
          <button className="btn" style={{ marginLeft: "auto", padding: "3px 10px" }} onClick={onClose}>✕</button>
        </div>
        {body}
      </div>
    </div>
  );
}

function cloudOverlay(cd, ic) {
  const p = cd?.[0]?.cloud_pct;
  return { sun: ic.sun, cloud: ic.cloud, frac: p == null ? 0 : Math.max(0, Math.min(1, p / 100)) };
}

// ⚡/🔻 Nucené nabíjení / vybíjení baterie na cílové % — výrazná tlačítka ve schématu (jen s právem control)
const FORCE_MODES = {
  charge: { action: "force_charge", visKey: "dash:forcecharge", defTarget: 100, color: "#3fb950", runColor: "#d29922", fg: "#000",
            btn: "⚡ NABÍT BATERII ze sítě…", verb: "Nabít", run: "NABÍJÍM", dir: "na", ok: (t, soc) => soc == null || t > soc,
            note: "nabíjení začne až po potvrzení a samo skončí při dosažení cíle; energie jde ze sítě",
            confirm: "Nabít baterii ze sítě", maxKey: "max_charge_kw" },
  discharge: { action: "force_discharge", visKey: "dash:forcedischarge", defTarget: 20, color: "#f85149", runColor: "#a371f7", fg: "#fff",
            btn: "🔻 VYBÍT BATERII do sítě…", verb: "Vybít", run: "VYBÍJÍM", dir: "do", ok: (t, soc) => soc == null || t < soc,
            note: "vybíjení začne až po potvrzení a samo skončí při poklesu na cíl; přebytek nad spotřebu domu jde do sítě",
            confirm: "Vybít baterii do sítě", maxKey: "max_discharge_kw",
            guard: "🛡 Strop exportu má přednost: výkon se automaticky ořeže tak, aby dodávka do sítě nepřekročila povolený limit; při FVE nad stropem se vybíjení odmítne." },
};
function ForceBtn({ mode, dev, soc, maxKw }) {
  const M = FORCE_MODES[mode];
  const { has, vis } = useAuth();
  const [target, setTarget] = useState(M.defTarget);
  const [pct, setPct] = useState(100);
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const refresh = () => { if (!dev) return; api.controlStates(dev).then((r) => setSt((r?.states || {})[dev] || null)).catch(() => {}); };
  useEffect(() => { refresh(); const t = setInterval(refresh, 10000); return () => clearInterval(t); }, [dev]);
  if (!dev || !has("control") || !vis(M.visKey)) return null;
  const active = st && st.action === M.action && st.params?.target_soc != null;
  const otherActive = st && st.action !== M.action && ["force_charge", "force_discharge"].includes(st.action) && st.params?.target_soc != null;
  const maxK = Math.max(1, Math.min(50, Number(maxKw) || 10));
  const kwSel = Math.max(0.5, Math.round(maxK * pct / 100 * 10) / 10);
  const go = async () => {
    if (!window.confirm(`${M.confirm} ${M.dir} ${target} %?\n\nVýkon ${kwSel} kW (${pct} % z ${maxK} kW), aktuálně ${soc != null ? Math.round(soc) : "?"} %. ` +
        "Po dosažení cíle se povel sám zastaví. Plánovač a časový plán mezitím baterii neřídí.")) return;
    setBusy(true); setMsg("");
    try { await api.enqueueCommand(dev, M.action, { power: Math.round(kwSel * 100), target_soc: Number(target), source: "manual", reason: `${M.verb.toLowerCase()} ${M.dir} ${target} %` });
          setMsg("odesláno…"); setTimeout(refresh, 4000); setOpen(false); }
    catch (e) { setMsg("Chyba: " + e.message); }
    setBusy(false);
  };
  const stop = async () => {
    if (!window.confirm(`Zastavit nucené ${mode === "charge" ? "nabíjení" : "vybíjení"}?`)) return;
    setBusy(true);
    try { await api.enqueueCommand(dev, "stop", { source: "manual", reason: "ruční zastavení" }); setTimeout(refresh, 4000); }
    catch (e) { setMsg("Chyba: " + e.message); }
    setBusy(false);
  };
  if (otherActive) return null;   // běží opačný povel — jeho tlačítko ukazuje stav, tohle se schová
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "4px 0 6px" }}>
      {active
        ? <button className="btn" disabled={busy} onClick={stop}
                  style={{ background: M.runColor, color: "#000", fontWeight: 800, padding: "8px 14px", fontSize: 14, borderRadius: 10 }}>
            {mode === "charge" ? "⚡" : "🔻"} {M.run} {M.dir} {st.params.target_soc} % {st.params.power ? `· ${(st.params.power / 100).toFixed(1)} kW` : ""}{soc != null ? ` · teď ${Math.round(soc)} %` : ""} — ⏹ zastavit
          </button>
        : !open
          ? <button className="btn" onClick={() => setOpen(true)}
                    title="Otevře volbu cílového stavu a výkonu — nic se neodešle bez potvrzení"
                    style={{ background: M.color, color: M.fg, fontWeight: 800, padding: "8px 14px", fontSize: 14, borderRadius: 10 }}>
              {M.btn} <span style={{ fontWeight: 400, fontSize: 12 }}>(zvolíš cíl % a výkon)</span>
            </button>
          : <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 10px",
                          border: `2px solid ${M.color}`, borderRadius: 10 }}>
              <div style={{ flexBasis: "100%", fontSize: 12.5 }} className="muted">Nastav <b>cíl</b> a <b>výkon</b>; {M.note}.{M.guard && <> <span style={{ color: "var(--amber)" }}>{M.guard}</span></>}</div>
              <b>Cíl</b>
              <input type="range" min="5" max="100" step="5" value={target} onChange={(e) => setTarget(Number(e.target.value))} style={{ width: 150 }} />
              <input type="number" min="5" max="100" value={target} onChange={(e) => setTarget(Math.max(5, Math.min(100, Number(e.target.value) || 5)))} style={{ width: 62 }} /> %
              <span className="muted" style={{ fontSize: 12 }}>(teď {soc != null ? Math.round(soc) : "?"} %)</span>
              <span style={{ flexBasis: "100%" }} />
              <b>Výkon</b>
              <input type="range" min="10" max="100" step="5" value={pct} onChange={(e) => setPct(Number(e.target.value))} style={{ width: 150 }} />
              <input type="number" min="10" max="100" value={pct} onChange={(e) => setPct(Math.max(10, Math.min(100, Number(e.target.value) || 10)))} style={{ width: 62 }} /> %
              <span className="muted" style={{ fontSize: 12 }}>z maxima {maxK} kW = <b>{kwSel} kW</b></span>
              <button className="btn" disabled={busy || !M.ok(target, soc)} onClick={go}
                      style={{ background: M.color, color: M.fg, fontWeight: 800 }}>
                ✅ {M.verb} {M.dir} {target} % výkonem {kwSel} kW
              </button>
              <button className="btn" onClick={() => setOpen(false)}>zrušit</button>
            </div>}
      {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
    </div>
  );
}

function EnergyFlow({ locId, deviceIds, name, onClose, inline = false }) {
  const [ic, pickIcon, icExtra] = useFlowIcons();
  const [icOpen, setIcOpen] = useState(false);
  const [tip, setTip] = useState(null);          // {key, x, y}
  const [snap, setSnap] = useState(null);        // audit snapshot (markdown)
  const onAudit = (key, e) => setTip(key && e ? { key, x: e.clientX, y: e.clientY } : null);
  const takeSnapshot = async () => {
    try { setSnap("⏳ sestavuji audit…"); const r = await api.auditSnapshot(locId); setSnap(r.markdown); }
    catch (e) { setSnap("Chyba: " + e.message); }
  };
  const [d, setD] = useState(null);
  const en = useBatteryEnergy(locId);           // ⚡ kWh po blocích z testu
  const [pl, setPl] = useState(null);
  const [outs, setOuts] = useState([]);
  const [hp, setHp] = useState(null);
  const [ev, setEv] = useState(null);          // 🚗 wallbox (go-e) — stav + module_ids
  const [cars, setCars] = useState([]);        // 🚘 vozy (BMW CarData) této lokality — podboxy pod wallboxem
  const [evOpen, setEvOpen] = useState(false);
  const [node, setNode] = useState(null);      // rozkliknutý uzel: pv | grid | home | bat | hp | backup | out:<id>
  const [mob, setMob] = useState(() => window.innerWidth <= 640);
  const [ewDev, setEwDev] = useState({});     // deviceid -> {on, online, power_w} z eWeLinku
  useEffect(() => {
    // stav z eWeLinku (i sepnutí mimo TERA EMS): hned při otevření/F5, pak po 2 min — jen dokud je schéma vidět
    let alive = true;
    const sync = () => api.syncEwelink().then((r) => { if (alive && r?.devices) setEwDev(r.devices); }).catch(() => {});
    sync();
    const t = setInterval(sync, 120000);
    return () => { alive = false; clearInterval(t); };
  }, [locId]);
  useEffect(() => {
    const upd = () => setMob(window.innerWidth <= 640);
    upd();
    window.addEventListener("resize", upd);
    window.addEventListener("orientationchange", upd);
    return () => { window.removeEventListener("resize", upd); window.removeEventListener("orientationchange", upd); };
  }, []);
  useEffect(() => {
    let alive = true;
    const load = () => {
      api.aggregateNow(deviceIds, locId).then((r) => alive && setD(r)).catch(() => {});
      api.getPlanner(locId).then((r) => alive && setPl(r)).catch(() => {});
      api.listOutputs().then((r) => alive && setOuts((r || []).filter((o) => o.locality_id == null || o.locality_id === locId))).catch(() => {});
      api.hpState(locId).then((r) => alive && setHp(r.state || null)).catch(() => alive && setHp(null));
      api.evState(locId).then((r) => alive && setEv(r)).catch(() => alive && setEv(null));
      api.carsVehicles(locId).then((r) => alive && setCars((r || []).filter((c) => c.enabled !== false))).catch(() => alive && setCars([]));
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [locId, deviceIds.join(",")]);
  const kw = (w) => Math.abs((w || 0) / 1000);
  const f1 = (v) => `${v.toFixed(1)} kW`;
  const evS = ev?.state || null;
  const evKw = evS ? (evS.power_w || 0) / 1000 : 0;
  const evOn = evKw > 0.05;
  const evTitle = evS ? (EV_CAR[evS.car_state] || "wallbox") : "wallbox";
  const evSub = evS ? (evOn ? `${(evS.session_wh / 1000).toFixed(1)} kWh · ${evS.phases_active || "?"}f` : (evS.car_state === "idle" ? "bez auta" : `${((evS.session_wh || 0) / 1000).toFixed(1)} kWh`)) : null;
  const evMod = ev?.module_ids?.[0] ? { id: ev.module_ids[0], name: "wallbox", locality_id: locId } : null;
  const carShown = ev ? cars.slice(0, 2) : [];
  // Který vůz visí na wallboxu: wallbox hlásí kabel (car_state ≠ idle) → vůz s přiřazeným wallboxem, jinak jediný vůz lokality,
  // jinak ten, který sám hlásí CONNECTED. BMW klíč chargingPort.status je jen doplněk (posílá se až při změně).
  const wbPlugged = !!evS && evS.car_state && evS.car_state !== "idle" && evS.car_state !== "unknown" && evS.car_state !== "error";
  const wbCharging = wbPlugged && (evS.car_state === "charging" || evKw > 0.05);
  // Skóre „tohle auto visí na wallboxu“: BMW nabíjí 4 · BMW CONNECTED 3 · přiřazený wallbox 1 · BMW DISCONNECTED −10.
  // Wallbox hlásí kabel → vítěz s nejvyšším kladným skóre (jediný vůz vyhrává i s 0); remíza dvou aut bez důkazu → žádné.
  const wbScore = (c) => (c.charging ? 4 : 0) + (c.plugged_bool === true ? 3 : 0) + (c.plugged_bool === false ? -10 : 0)
    + (c.wallbox_module_id && ev?.module_ids?.includes(c.wallbox_module_id) ? 1 : 0);
  const atWbVin = (() => {
    if (wbPlugged && evS?.car_vin && carShown.some((c) => c.vin === evS.car_vin)) return evS.car_vin;   // z běžící relace (kolektor)
    if (wbPlugged && carShown.length > 1) return null;   // víc aut a kolektor ještě nerozhodl → nehádat (lekce 5. 11.)
    if (!wbPlugged) { const p = carShown.filter((c) => c.plugged_bool === true); return p.length === 1 ? p[0].vin : null; }
    const ranked = carShown.map((c) => [wbScore(c), c]).sort((a, b) => b[0] - a[0]);
    if (!ranked.length || ranked[0][0] < 0) return null;
    if (ranked.length === 1 || ranked[0][0] > ranked[1][0]) return ranked[0][1].vin;
    return null;
  })();
  const carAtWb = (c) => c.vin === atWbVin;
  const carCharging = (c) => carAtWb(c) && (!!c.charging || wbCharging);
  const carVal = (c) => (c.soc != null ? `${Math.round(Number(c.soc))} %` : "—");
  const carSub = (c) => {
    const kwh = c.kwh_now != null
      ? `${Number(c.kwh_now).toFixed(0)}${c.capacity_kwh != null ? ` / ${Number(c.capacity_kwh).toFixed(0)}` : ""} kWh`
      : (c.range_km != null ? `${Math.round(Number(c.range_km))} km` : null);
    const st = carCharging(c) ? "⚡ nabíjí" : carAtWb(c) ? "⏸ pauza" : null;   // zapojený kabel kreslí PlugBadge + propoj
    return [kwh, st].filter(Boolean).join(" · ") || (c.keys_received ? null : "čeká na data");
  };
  const nkm = (v) => Math.round(Number(v)).toLocaleString("cs-CZ");
  const carSub2 = (c) => (c.odometer_km == null ? null : "ujeto dnes / celkem");
  const carSub3 = (c) => (c.odometer_km == null ? null : `${c.km_today != null ? nkm(c.km_today) : "–"} / ${nkm(c.odometer_km)} km`);
  const carAcc = (c) => (carCharging(c) ? "#58a6ff" : carAtWb(c) ? "#3fb950" : c.soc != null && Number(c.soc) < 20 ? "#f85149" : null);
  const carName = (c) => String(c.name || c.model || c.vin.slice(-6)).slice(0, 16);
  const pvKw = d ? kw(d.pv_w) : 0;
  const batW = d?.battery_w || 0;                 // + nabíjení / − vybíjení
  const gridW = d?.grid_w || 0;                   // + import / − export
  const spiralId = pl?.config?.spiral_output_id != null ? Number(pl.config.spiral_output_id) : null;
  const spiralKw = Number(pl?.config?.spiral_power_kw) || 6;
  const cur = pl?.current;
  const outIcon = (o) => (/oh[řr]ev|spir|boiler|vod|top/i.test(o.name) ? ic.heat : "🔌");
  const outKw = (o) => { const p = ewDev[o.target]?.power_w; return p != null && p > 0 ? p / 1000 : (o.id === spiralId ? spiralKw : null); };
  const outLabel = (o) => { const k = outKw(o); return k != null ? f1(k) : "ON"; };
  const outOn = (o) => (ewDev[o.target] ? !!ewDev[o.target].on : !!o.is_on);
  const outSub = (o) => (ewDev[o.target]?.online === false ? "offline" : null);
  // barvy VŠECH hran (39c5cf chyběl → tok byl bez šipky); drženo v jedné množině
  const COLORS = ["3fb950", "58a6ff", "a371f7", "d29922", "39c5cf", "f85149"];
  const body = (
      <div onClick={(e) => e.stopPropagation()} className="panel"
           style={inline ? { padding: 14, marginTop: 8 }
                         : { width: "min(820px, 100%)", maxHeight: "92vh", overflow: "auto", position: "relative", padding: 14 }}>
        <style>{`.eflow-anim{animation:eflowdash 0.9s linear infinite}@keyframes eflowdash{to{stroke-dashoffset:-36}}
.plug-blink{animation:plugblink 1.6s ease-in-out infinite}.plug-blink.fast{animation-duration:0.7s}@keyframes plugblink{0%,100%{opacity:1}50%{opacity:.35}}`}</style>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <b style={{ fontSize: 15 }}>⚡ Energetický tok — {name}</b>
          <span title="vybrat ikonky uzlů" onClick={() => setIcOpen(!icOpen)}
                style={{ cursor: "pointer", marginLeft: 8, fontSize: 14 }}>⚙️</span>
          {d?.audit_mode && <button className="btn" onClick={takeSnapshot} style={{ marginLeft: 8, padding: "2px 8px", fontSize: 12 }}
                                    title="Kompletní soupis hodnot, vzorců, registrů a řídicí logiky k odeslání (režim auditu lokality)">📋 Audit snapshot</button>}
          {!inline && <button className="btn" style={{ marginLeft: "auto", padding: "3px 10px" }} onClick={onClose}>✕</button>}
        </div>
        {pl?.config?.enabled && cur && (
          <div style={{ margin: "8px 0 0", fontSize: 12.5, border: "1px dashed var(--green)", borderRadius: 999,
                        padding: "4px 12px", display: "inline-block" }}>
            🧠 Plánovač řídí: <b>{ACT_CZ[cur.action] || cur.action}</b>
            {cur.deferrable_on ? " · ♨️ spirála ON" : ""} <span className="muted">— {cur.reason}</span>
          </div>
        )}
        {icOpen && <FlowIconPicker ic={ic} pick={pickIcon} extra={icExtra} onClose={() => setIcOpen(false)} />}

        {!d ? <p className="muted" style={{ marginTop: 12 }}>Načítám…</p> : mob ? (
          <svg viewBox={`0 0 400 ${ev ? (carShown.length ? 700 + carShown.length * 118 : 840) : 700}`} style={{ width: "100%", marginTop: 8 }}>
            {/* en = ⚡ využitelná energie z testu → box baterie je vyšší (EX) */}
            <defs>
              {COLORS.map((c) => (
                <marker key={c} id={`efarr-${c}`} viewBox="0 0 16 10" refX="14" refY="5" markerUnits="userSpaceOnUse" markerWidth="19" markerHeight="12" orient="auto-start-reverse">
                  <path d="M0,0 L16,5 L0,10 L4.5,5 z" fill={`#${c}`} stroke="var(--bg)" strokeWidth="0.8" />
                </marker>
              ))}
            </defs>
            {/* FVE → dům */}
            <FlowEdge m={1.5} d="M100,138 C100,165 155,175 178,196" kw={pvKw} active={pvKw > 0.05} color="#3fb950"
                      label={f1(pvKw)} lx={112} ly={172} />
            {/* síť ↔ dům */}
            {gridW >= 0
              ? <FlowEdge m={1.5} d="M300,138 C300,165 245,175 222,196" kw={kw(gridW)} active={kw(gridW) > 0.05} color="#58a6ff"
                          label={f1(kw(gridW))} lx={292} ly={172} />
              : <FlowEdge m={1.5} d="M222,196 C245,175 300,165 300,138" kw={kw(gridW)} active={kw(gridW) > 0.05} color="#3fb950"
                          label={f1(kw(gridW))} lx={292} ly={172} />}
            {/* dům ↔ baterie */}
            {batW >= 0
              ? <FlowEdge m={1.5} d="M160,324 C140,336 122,342 116,354" kw={kw(batW)} active={kw(batW) > 0.05} color="#a371f7"
                          label={f1(kw(batW))} lx={108} ly={340} />
              : <FlowEdge m={1.5} d="M116,354 C122,342 140,336 160,324" kw={kw(batW)} active={kw(batW) > 0.05} color="#a371f7"
                          label={f1(kw(batW))} lx={108} ly={340} />}
            {/* dům → TČ */}
            {hp && (
              <FlowEdge m={1.5} d="M245,324 C275,336 300,342 312,354" kw={(hp.power_est_w || 0) / 1000}
                        active={!!hp.compressor_on} color="#39c5cf"
                        label={`~${((hp.power_est_w || 0) / 1000).toFixed(1)}`} lx={300} ly={340} />)}
            {/* dům → spotřebiče */}
            {outs.slice(0, 2).map((o, i) => (
              <FlowEdge key={o.id} m={1.5} d={i === 0 ? "M170,324 C120,430 90,490 100,556" : "M230,324 C285,430 305,490 300,556"}
                        kw={outKw(o) ?? 1} active={outOn(o)} color="#d29922"
                        label={outLabel(o)} lx={i === 0 ? 92 : 312} ly={470} />
            ))}
            {/* dům → záloha (backup výstup měniče) */}
            {(d.backup_w ?? 0) > 50 && (
              <FlowEdge m={1.5} d="M260,324 C340,360 330,430 320,474" kw={kw(d.backup_w)} active={kw(d.backup_w) > 0.05} color="#39c5cf"
                        label={f1(kw(d.backup_w))} lx={350} ly={420} />)}
            {/* dům → wallbox (hrany jsou vždy POD boxy — kreslí se dřív než uzly) */}
            {ev && (
              <FlowEdge m={1.5} d="M200,324 C200,500 100,620 100,696" kw={evKw} active={evOn} color="#58a6ff" label={f1(evKw)} lx={168} ly={520} />)}
            <PvNode m={1.4} x={10} y={10} w={185} h={128} ic={ic} d={d} pvKw={pvKw} onAudit={onAudit} onClick={() => setNode("pv")} />
            <FlowNode m={1.5} x={205} y={10} w={185} h={128} icon={ic.grid} title="Distribuce" auditKey="grid_w" onAudit={onAudit} onClick={() => setNode("grid")}
                      value={gridW >= 0 ? `odběr ${f1(kw(gridW))}` : `dodávka ${f1(kw(gridW))}`}
                      sub={<><tspan fill="#f85149">▼ dnes {(d.import_kwh ?? 0).toFixed(1)} kWh</tspan> · <tspan fill="#3fb950">▲ {(d.export_kwh ?? 0).toFixed(1)} kWh</tspan></>}
                      accent={kw(gridW) > 0.05 ? (gridW >= 0 ? "#58a6ff" : "#3fb950") : null} />
            <FlowNode m={1.5} shape="ellipse" x={105} y={196} w={190} h={128} icon={ic.home} title="Dům" auditKey="load_w" onAudit={onAudit} onClick={() => setNode("home")} value={`${f1(kw(d.load_w))} / ${(d.cons_today_kwh ?? 0).toFixed(1)} kWh`}
                      sub={d.xcheck?.house_load_inv != null ? `měnič (33147): ${(d.xcheck.house_load_inv / 1000).toFixed(2)} kW · dopočet vs měřeno` : "výkon / dnes celkem"} accent="var(--amber, #d29922)" />
            {/* baterie — velký box s pod-boxy (mobil) */}
            <g onClick={() => setNode("bat")} style={{ cursor: "pointer" }}>
              <rect x={10} y={354} width={230} height={en ? 194 : 176} rx="14" fill="var(--bg)" stroke="#a371f7" strokeWidth="2" />
              {ic.bat.startsWith("/")
                ? <image href={ic.bat} x={106} y={362} width={38} height={38} />
                : <text x={125} y={388} textAnchor="middle" fontSize="30">{ic.bat}</text>}
              <text x={125} y={410} textAnchor="middle" fontSize="15" fill="var(--muted)">Baterie celkem</text>
              <text x={125} y={434} textAnchor="middle" fontSize="19" fontWeight="700" fill="#a371f7" onMouseEnter={(e) => onAudit("battery_w", e)} onMouseLeave={() => onAudit(null)} style={d?.audit_mode ? { cursor: "help", textDecoration: "underline dotted" } : undefined}>
                {d.soc != null ? Math.round(d.soc) : "?"} % · {kw(batW) > 0.05 ? (batW > 0 ? `▲ ${f1(kw(batW))}` : `▼ ${f1(kw(batW))}`) : "klid"}
              </text>
              {en && <text x={125} y={453} textAnchor="middle" fontSize="11" fill="var(--fg)"><tspan fill="var(--muted)">{en.source === "nominal" ? "jmenovitě" : "využitelné"} do {en.floor_pct ?? 10} %: </tspan><tspan fontWeight="700">{en.total_usable_kwh.toFixed(1)}</tspan><tspan fill="var(--muted)"> z {en.total_full_kwh.toFixed(1)} kWh</tspan></text>}
              {d.xcheck?.battery_power_inv != null && <text x={125} y={en ? 543 : 452} textAnchor="middle" fontSize="10" fill="var(--amber)">měnič 33149 (B1): {(d.xcheck.battery_power_inv / 1000).toFixed(2)} kW</text>}
              {d.soc != null && (
                <rect x={25} y={442} width={200 * Math.max(0, Math.min(100, d.soc)) / 100} height={6} rx={3} fill="#a371f7" opacity="0.9" />)}
              {[{ n: 1, soc: d.battery_soc_1, w: d.battery_w_1 }, { n: 2, soc: d.battery_soc_2, w: d.battery_w_2 }]
                .filter((b) => b.soc != null).map((b, i, arr) => {
                  const bw = 100, gap = 10, x0 = 125 - (arr.length * bw + (arr.length - 1) * gap) / 2 + i * (bw + gap);
                  const bkw = (b.w || 0) / 1000;
                  return (
                    <g key={b.n}>
                      <rect x={x0} y={458} width={bw} height={en ? 76 : 64} rx="10" fill="none" stroke="var(--border)" strokeWidth="1.5" />
                      <text x={x0 + bw / 2} y={476} textAnchor="middle" fontSize="12" fill="var(--muted)">B{b.n}</text>
                      <text x={x0 + bw / 2} y={495} textAnchor="middle" fontSize="17" fontWeight="700" fill="#a371f7">{Math.round(b.soc)} %</text>
                      <text x={x0 + bw / 2} y={510} textAnchor="middle" fontSize="11.5" fill="var(--muted)">
                        {Math.abs(bkw) > 0.05 ? `${bkw > 0 ? "▲" : "▼"} ${Math.abs(bkw).toFixed(1)} kW` : "klid"}
                      </text>
                      {kwhOf(en, b.n) != null && <text x={x0 + bw / 2} y={526} textAnchor="middle" fontSize="11" fill="var(--fg)"><tspan fontWeight="700">{kwhOf(en, b.n).toFixed(1)}</tspan><tspan fill="var(--muted)"> z {fullOf(en, b.n).toFixed(1)} kWh</tspan></text>}
                    </g>);
                })}
            </g>
            {(d.backup_w ?? 0) > 50 && (
              <FlowNode m={1.5} x={250} y={474} w={140} h={74} icon="🔌" title="Záloha (backup)" onClick={() => setNode("backup")}
                        value={`${f1(kw(d.backup_w))}`} sub="zálohovaný výstup" accent="#39c5cf" />)}
            {hp && (
              <FlowNode m={1.5} x={250} y={354} w={140} h={110} icon={ic.hp} title="Tep. čerpadlo" onClick={() => setNode("hp")}
                        value={hp.compressor_on ? `~${((hp.power_est_w || 0) / 1000).toFixed(1)} kW` : "klid"}
                        sub={hp.compressor_on ? (HP_MODE_CZ[hp.hp_mode] || hp.hp_mode) : `aku ${hp.t_tank != null ? Number(hp.t_tank).toFixed(0) : "?"}°`}
                        accent={hp.compressor_on ? "#39c5cf" : null} />)}
            {outs.slice(0, 2).map((o, i) => (
              <FlowNode key={o.id} m={1.5} x={i === 0 ? 10 : 205} y={556} w={185} h={128} icon={outIcon(o)} title={o.name} onClick={() => setNode(`out:${o.id}`)}
                        value={outOn(o) ? "zapnuto" : "vypnuto"} sub={outSub(o)} accent={outOn(o) ? "#d29922" : null} />
            ))}
            {ev && (
              <g onClick={() => setEvOpen(true)} style={{ cursor: "pointer" }}>
                <FlowNode m={1.5} x={10} y={696} w={185} h={128} icon="🚗" title={`Wallbox · ${evTitle}`}
                          value={evOn ? f1(evKw) : (evS?.car_state === "idle" ? "bez auta" : "0.0 kW")} sub={evSub} accent={evOn ? "#58a6ff" : null} />
              </g>)}
            {carShown.map((c, i) => (
              <g key={c.vin} onClick={() => setEvOpen(true)} style={{ cursor: "pointer" }}>
                <CarNode m={1.5} x={205} y={696 + i * 118} w={185} h={110} title={carName(c)} value={carVal(c)} sub={carSub(c)} sub2={carSub2(c)} sub3={carSub3(c)}
                         accent={carAcc(c)} plugged={carAtWb(c)} charging={carCharging(c)}
                         cable={`M195,760 C200,760 198,${696 + i * 118 + 55 + 3} 203,${696 + i * 118 + 55 + 3} L${205 + 4.5},${696 + i * 118 + 55 + 3}`} />
              </g>))}
          </svg>
        ) : (
          <svg viewBox={`0 0 760 ${(carShown.length ? 508 : 470) + (en ? 30 : 0)}`} style={{ width: "100%", marginTop: 8 }}>
            <defs>
              {COLORS.map((c) => (
                <marker key={c} id={`efarr-${c}`} viewBox="0 0 16 10" refX="14" refY="5" markerUnits="userSpaceOnUse" markerWidth="19" markerHeight="12" orient="auto-start-reverse">
                  <path d="M0,0 L16,5 L0,10 L4.5,5 z" fill={`#${c}`} stroke="var(--bg)" strokeWidth="0.8" />
                </marker>
              ))}
            </defs>
            {/* FVE → dům */}
            <FlowEdge d="M150,150 C150,200 290,205 330,222" kw={pvKw} active={pvKw > 0.05} color="#3fb950"
                      label={f1(pvKw)} lx={215} ly={192} />
            {/* síť ↔ dům */}
            {gridW >= 0
              ? <FlowEdge d="M610,150 C610,200 470,205 430,222" kw={kw(gridW)} active={kw(gridW) > 0.05} color="#58a6ff"
                          label={f1(kw(gridW))} lx={545} ly={192} />
              : <FlowEdge d="M430,222 C470,205 610,200 610,150" kw={kw(gridW)} active={kw(gridW) > 0.05} color="#3fb950"
                          label={f1(kw(gridW))} lx={545} ly={192} />}
            {/* baterie ↔ dům */}
            {batW >= 0
              ? <FlowEdge d="M335,268 C295,290 185,295 170,330" kw={kw(batW)} active={kw(batW) > 0.05} color="#a371f7"
                          label={f1(kw(batW))} lx={225} ly={305} />
              : <FlowEdge d="M170,330 C185,295 295,290 335,268" kw={kw(batW)} active={kw(batW) > 0.05} color="#a371f7"
                          label={f1(kw(batW))} lx={225} ly={305} />}
            {/* dům → TČ */}
            {hp && (
              <FlowEdge d="M430,250 C470,260 540,275 585,290" kw={(hp.power_est_w || 0) / 1000}
                        active={!!hp.compressor_on} color="#39c5cf"
                        label={`~${((hp.power_est_w || 0) / 1000).toFixed(1)} kW`} lx={500} ly={262} />)}
            {/* dům → spotřebiče */}
            {outs.slice(0, 2).map((o, i) => (
              <FlowEdge key={o.id} d={`M430,258 C480,${285 + i * 20} 540,${356 + i * 62} 585,${374 + i * 62}`}
                        kw={outKw(o) ?? 1} active={outOn(o)} color="#d29922"
                        label={outLabel(o)} lx={505} ly={330 + i * 55} />
            ))}
            {/* dům → záloha */}
            {(d.backup_w ?? 0) > 50 && (
              <FlowEdge d="M395,268 C400,276 400,282 395,290" kw={kw(d.backup_w)} active={kw(d.backup_w) > 0.05} color="#39c5cf"
                        label={f1(kw(d.backup_w))} lx={470} ly={284} />)}
            {/* dům → wallbox (obchází zálohu zleva; hrany vždy POD boxy) */}
            {ev && (
              <FlowEdge d="M340,268 C290,290 272,330 300,362" kw={evKw} active={evOn} color="#58a6ff" label={f1(evKw)} lx={262} ly={325} />)}
            <PvNode x={10} y={48} w={280} h={94} ic={ic} d={d} pvKw={pvKw} onAudit={onAudit} onClick={() => setNode("pv")} />
            <FlowNode x={535} y={55} icon={ic.grid} title="Distribuce" auditKey="grid_w" onAudit={onAudit} onClick={() => setNode("grid")} value={gridW >= 0 ? `odběr ${f1(kw(gridW))}` : `dodávka ${f1(kw(gridW))}`}
                      sub={<><tspan fill="#f85149">▼ dnes {(d.import_kwh ?? 0).toFixed(1)} kWh</tspan> · <tspan fill="#3fb950">▲ {(d.export_kwh ?? 0).toFixed(1)} kWh</tspan></>}
                      accent={kw(gridW) > 0.05 ? (gridW >= 0 ? "#58a6ff" : "#3fb950") : null} />
            <FlowNode shape="ellipse" x={295} y={188} w={170} icon={ic.home} title="Dům" auditKey="load_w" onAudit={onAudit} onClick={() => setNode("home")} value={`${f1(kw(d.load_w))} / ${(d.cons_today_kwh ?? 0).toFixed(1)} kWh`}
                      sub={d.xcheck?.house_load_inv != null ? `měnič (33147): ${(d.xcheck.house_load_inv / 1000).toFixed(2)} kW · dopočet vs měřeno` : "výkon / dnes celkem"} accent="var(--amber, #d29922)" />
            <g onClick={() => setNode("bat")} style={{ cursor: "pointer" }}>
              <rect x={45} y={330} width={200} height={en ? 154 : 124} rx="12" fill="var(--bg)" stroke="#a371f7" strokeWidth="1.4" />
              {ic.bat.startsWith("/")
                ? <image href={ic.bat} x={132} y={334} width={26} height={26} />
                : <text x={145} y={352} textAnchor="middle" fontSize="20">{ic.bat}</text>}
              <text x={145} y={368} textAnchor="middle" fontSize="11" fill="var(--muted)">Baterie celkem</text>
              <text x={145} y={386} textAnchor="middle" fontSize="14" fontWeight="700" fill="#a371f7" onMouseEnter={(e) => onAudit("battery_w", e)} onMouseLeave={() => onAudit(null)} style={d?.audit_mode ? { cursor: "help", textDecoration: "underline dotted" } : undefined}>
                {d.soc != null ? Math.round(d.soc) : "?"} % · {kw(batW) > 0.05 ? (batW > 0 ? `nabíjí ${f1(kw(batW))}` : `vybíjí ${f1(kw(batW))}`) : "klid"}
              </text>
              {en && <text x={145} y={478} textAnchor="middle" fontSize="9.5" fill="var(--fg)"><tspan fill="var(--muted)">{en.source === "nominal" ? "jmenovitě" : "využitelné"} do {en.floor_pct ?? 10} %: </tspan><tspan fontWeight="700">{en.total_usable_kwh.toFixed(1)}</tspan><tspan fill="var(--muted)"> z {en.total_full_kwh.toFixed(1)} kWh</tspan></text>}
              {d.xcheck?.battery_power_inv != null && <text x={145} y={400} textAnchor="middle" fontSize="9.5" fill="var(--amber)">měnič 33149 (B1): {(d.xcheck.battery_power_inv / 1000).toFixed(2)} kW</text>}
              {d.soc != null && (
                <rect x={60} y={392} width={170 * Math.max(0, Math.min(100, d.soc)) / 100} height={4} rx={2} fill="#a371f7" opacity="0.9" />)}
              {[{ n: 1, soc: d.battery_soc_1, w: d.battery_w_1 }, { n: 2, soc: d.battery_soc_2, w: d.battery_w_2 }]
                .filter((b) => b.soc != null).map((b, i, arr) => {
                  const bw = 88, gap = 8, x0 = 145 - (arr.length * bw + (arr.length - 1) * gap) / 2 + i * (bw + gap);
                  const bkw = (b.w || 0) / 1000;
                  return (
                    <g key={b.n}>
                      <rect x={x0} y={402} width={bw} height={en ? 62 : 44} rx="8" fill="none" stroke="var(--border)" />
                      <text x={x0 + bw / 2} y={416} textAnchor="middle" fontSize="10" fill="var(--muted)">B{b.n}</text>
                      <text x={x0 + bw / 2} y={430} textAnchor="middle" fontSize="12" fontWeight="700" fill="#a371f7">{Math.round(b.soc)} %</text>
                      <text x={x0 + bw / 2} y={442} textAnchor="middle" fontSize="9" fill="var(--muted)">
                        {Math.abs(bkw) > 0.05 ? `${bkw > 0 ? "▲" : "▼"} ${Math.abs(bkw).toFixed(1)} kW` : "klid"}
                      </text>
                      {kwhOf(en, b.n) != null && <text x={x0 + bw / 2} y={457} textAnchor="middle" fontSize="9.5" fill="var(--fg)"><tspan fontWeight="700">{kwhOf(en, b.n).toFixed(1)}</tspan><tspan fill="var(--muted)"> z {fullOf(en, b.n).toFixed(1)} kWh</tspan></text>}
                    </g>);
                })}
            </g>
            {(d.backup_w ?? 0) > 50 && (
              <FlowNode x={295} y={290} w={170} h={54} icon="🔌" title="Záloha (backup)" onClick={() => setNode("backup")}
                        value={`${f1(kw(d.backup_w))}`} sub="zálohovaný výstup měniče" accent="#39c5cf" />)}
            {ev && (
              <g onClick={() => setEvOpen(true)} style={{ cursor: "pointer" }}>
                <FlowNode x={295} y={356} w={170} h={54} icon="🚗" title={`Wallbox · ${evTitle}`}
                          value={evOn ? f1(evKw) : (evS?.car_state === "idle" ? "bez auta" : "0.0 kW")} sub={evSub} accent={evOn ? "#58a6ff" : null} />
              </g>)}
            {carShown.map((c, i) => (
              <g key={c.vin} onClick={() => setEvOpen(true)} style={{ cursor: "pointer" }}>
                {(() => { const bx = carShown.length === 1 ? 295 : 295 + i * 150; const bw = carShown.length === 1 ? 170 : 140; const py = 422 + 39 + 2;
                  return <>
                    {!carAtWb(c) && <line x1={380} y1={410} x2={bx + bw / 2} y2={422} stroke="var(--border)" strokeWidth="1.2" />}
                    <CarNode x={bx} y={422} w={bw} h={78} title={carName(c)} value={carVal(c)} sub={carSub(c)} sub2={carSub2(c)} sub3={carSub3(c)}
                             accent={carAcc(c)} plugged={carAtWb(c)} charging={carCharging(c)}
                             cable={`M${bx + 6},410 C${bx + 6},418 ${bx - 8},416 ${bx - 8},${py - 6} L${bx - 8},${py} L${bx + 3},${py}`} />
                  </>; })()}
              </g>))}
            {hp && (
              <FlowNode x={585} y={268} w={150} h={54} icon={ic.hp} title="Tepelné čerpadlo" onClick={() => setNode("hp")}
                        value={hp.compressor_on ? `~${((hp.power_est_w || 0) / 1000).toFixed(1)} kW` : "klid"}
                        sub={hp.compressor_on ? (HP_MODE_CZ[hp.hp_mode] || hp.hp_mode) : `aku ${hp.t_tank != null ? Number(hp.t_tank).toFixed(0) : "?"} °C`}
                        accent={hp.compressor_on ? "#39c5cf" : null} />)}
            {outs.slice(0, 2).map((o, i) => (
              <FlowNode key={o.id} x={585} y={352 + i * 62} w={150} h={54} icon={outIcon(o)} title={o.name} onClick={() => setNode(`out:${o.id}`)}
                        value={outOn(o) ? "zapnuto" : "vypnuto"} sub={outSub(o)} accent={outOn(o) ? "#d29922" : null} />
            ))}
          </svg>
        )}
        {node && d && <NodeDetail kind={node} d={d} pl={pl} hp={hp} outs={outs} ewDev={ewDev} locId={locId} en={en} onClose={() => setNode(null)} />}
        {tip && d?.audit?.[tip.key] && (() => { const a = d.audit[tip.key]; return (
          <div style={{ position: "fixed", left: Math.min(tip.x + 12, window.innerWidth - 420), top: Math.min(tip.y + 12, window.innerHeight - 260),
                        zIndex: 90, width: 400, maxHeight: 250, overflow: "auto", background: "var(--panel)", border: "1px solid var(--border)",
                        borderRadius: 10, padding: "8px 10px", fontSize: 11.5, boxShadow: "0 8px 24px rgba(0,0,0,.4)", pointerEvents: "none" }}>
            <div><b>🔎 {tip.key}</b> = <b>{a.value == null ? "?" : Number(a.value).toFixed(a.unit === "%" ? 0 : 1)} {a.unit}</b></div>
            <div style={{ marginTop: 3 }}><span className="muted">vzorec:</span> <code style={{ fontSize: 11 }}>{a.formula}</code></div>
            {a.limits && <div style={{ marginTop: 3, color: "var(--amber)" }}>
              🛡 strop TERA <b>{a.limits.tera_kw ?? "?"} kW</b> · limit měniče (43074) <b>{a.limits.inverter_kw ?? "?"} kW</b>
              {a.limits.switch_43070 != null && <> · vypínač 43070 = {a.limits.switch_43070}</>}
              {a.limits.ts && <span className="muted"> · čteno {new Date(a.limits.ts).toLocaleTimeString("cs-CZ")}</span>}
            </div>}
            {a.note && !a.limits && <div className="muted" style={{ marginTop: 3 }}>⚠ {a.note}</div>}
            {a.note && a.limits && <div className="muted" style={{ marginTop: 2, fontSize: 11 }}>v nuceném vybíjení limiter měniče neplatí — hlídá TERA (v0.92.0)</div>}
            <div style={{ marginTop: 4 }}>
              {(a.sources || []).map((src, i) => src.derived_from
                ? <div key={i} className="muted">odvozeno z: {src.derived_from.join(", ")}</div>
                : <div key={i}>{src.device} · {src.metric} = <b>{src.value == null ? "?" : src.value}</b>
                    <span className="muted"> @ {src.ts ? new Date(src.ts).toLocaleTimeString("cs-CZ") : "?"} · reg {src.register} · {src.decode}</span></div>)}
            </div>
          </div>); })()}
        {evOpen && <EvPanel locId={locId} mod={evMod} onClose={() => setEvOpen(false)} />}
        {snap != null && (
          <div onClick={() => setSnap(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", zIndex: 95, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div onClick={(e) => e.stopPropagation()} className="panel" style={{ width: "min(960px, 96vw)", height: "min(720px, 90vh)", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <b>📋 Audit snapshot</b>
                <button className="btn" style={{ padding: "3px 10px" }} onClick={() => navigator.clipboard.writeText(snap).then(() => alert("Zkopírováno do schránky."))}>📋 kopírovat</button>
                <button className="btn" style={{ padding: "3px 10px" }} onClick={() => { const b = new Blob([snap], { type: "text/markdown" }); const u = URL.createObjectURL(b);
                  const el = document.createElement("a"); el.href = u; el.download = `tera-audit-${name}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`; el.click(); URL.revokeObjectURL(u); }}>⬇ stáhnout .md</button>
                <button className="btn" style={{ marginLeft: "auto", padding: "3px 10px" }} onClick={() => setSnap(null)}>zavřít</button>
              </div>
              <pre style={{ flex: 1, overflow: "auto", fontSize: 11.5, whiteSpace: "pre-wrap", margin: 0, background: "var(--bg)", padding: 10, borderRadius: 8 }}>{snap}</pre>
            </div>
          </div>)}
        <p className="muted" style={{ fontSize: 11, margin: "6px 0 0" }}>
          Animované čáry = aktuální tok energie (tloušťka ≈ výkon), šipka = směr. Obnovuje se každých 5 s.
          {d?.audit_mode && <> · <b>🔎 režim auditu:</b> najeď na libovolné číslo → vzorec, registry, surová data.</>}
        </p>
      </div>
  );
  if (inline) return body;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 90,
                                    display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      {body}
    </div>
  );
}

function Stat({ icon, iconName, label, value, sub, color, title }) {
  return (
    <div title={title} style={{ border: "1px solid var(--border)", borderRadius: 8, background: "var(--bg)",
                                padding: "6px 10px", minWidth: 118, flex: "0 1 auto" }}>
      <div className="muted" style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
        {iconName ? <Icon name={iconName} size={13} style={{ opacity: 0.85 }} /> : <span>{icon}</span>}
        {label}
      </div>
      <div style={{ fontWeight: 700, fontSize: 14.5, color: color || "var(--fg)" }}>{value}</div>
      {sub && <div className="muted" style={{ fontSize: 11 }}>{sub}</div>}
    </div>
  );
}


// 🌀 Karta tepelného čerpadla (Stiebel ISG) — v0.64.0: stav + teploty + dnešní kWh
const HP_MODE_CZ = { heating: "topí", dhw: "ohřívá TUV", defrost: "odtává", idle: "klid" };
function HeatPumpCard({ locId }) {
  const [st, setSt] = useState(undefined);   // undefined = neptáno/loading, null = lokalita bez TČ
  const [agg, setAgg] = useState(null);      // {month_el, runtime_today_min, n_starts_today, last_start}
  useEffect(() => {
    let alive = true;
    const load = () => api.hpState(locId)
      .then((r) => alive && setSt(r.state || null))
      .catch(() => alive && setSt(null));
    const loadAgg = () => Promise.all([api.hpDaily(locId, 31), api.hpRuns(locId, 1)])
      .then(([days, runs]) => {
        if (!alive) return;
        const now = new Date();
        const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        const todayKey = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
        const month_el = days.filter((d) => d.day.startsWith(monthKey)).reduce((s, d) => s + (d.el_kwh || 0), 0);
        const today = days.find((d) => d.day === todayKey);
        setAgg({ month_el, runtime_today_min: today?.runtime_min || 0, n_starts_today: today?.n_starts || 0,
                 last_start: runs[0]?.started_at || null });
      }).catch(() => {});
    load(); loadAgg();
    const t = setInterval(load, 30000);
    const t2 = setInterval(loadAgg, 120000);
    return () => { alive = false; clearInterval(t); clearInterval(t2); };
  }, [locId]);
  if (!st) return null;
  const run = !!st.compressor_on;
  const mode = HP_MODE_CZ[st.hp_mode] || st.hp_mode || "—";
  const elToday = (st.el_heating_today_kwh ?? 0) + (st.el_dhw_today_kwh ?? 0);
  const heatToday = (st.heat_heating_today_kwh ?? 0) + (st.heat_dhw_today_kwh ?? 0);
  const cop = elToday > 0 ? (heatToday / elToday) : null;
  const warn = st.fault || (st.error_code || 0) !== 0;
  const f1 = (v) => (v == null ? "—" : Number(v).toFixed(1));
  return (
    <div style={{ border: `1px solid ${warn ? "#f85149" : "var(--border)"}`, borderRadius: 8, background: "var(--bg)",
                  padding: "6px 10px", minWidth: 158, flex: "0 1 auto" }}>
      <div className="muted" style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
        <span style={run ? { display: "inline-block", animation: "hpspin 2.2s linear infinite" } : undefined}>🌀</span>
        Tepelné čerpadlo
        {warn && <span title={`porucha (kód ${st.error_code})`} style={{ color: "#f85149" }}>⚠</span>}
        {st.evu_blocked && <span title="blokace HDO/EVU">🔒</span>}
        {run && <style>{`@keyframes hpspin{to{transform:rotate(360deg)}}`}</style>}
      </div>
      <div style={{ fontWeight: 700, fontSize: 14.5, color: run ? "var(--green)" : "var(--fg)" }}>{mode}</div>
      <div className="muted" style={{ fontSize: 11, lineHeight: 1.6 }}>
        aku {f1(st.t_tank)} °C · buffer {f1(st.t_buffer)}/{f1(st.t_buffer_set)} °C · venku {f1(st.t_outdoor)} °C<br />
        dnes ⚡ {elToday.toFixed(0)} kWh · 🔥 {heatToday.toFixed(0)} kWh{cop != null ? ` · COP ${cop.toFixed(1)}` : ""}
        {agg && <><br />měsíc ⚡ {agg.month_el.toFixed(0)} kWh · dnes běh {Math.floor(agg.runtime_today_min / 60)}h{String(Math.round(agg.runtime_today_min % 60)).padStart(2, "0")}m · {agg.n_starts_today}× start
        {agg.last_start ? ` · poslední ${new Date(agg.last_start).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })}` : ""}</>}
      </div>
    </div>
  );
}

function LocalityNow({ deviceIds, localityId }) {
  const [d, setD] = useState(null);
  const [ts, setTs] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.aggregateNow(deviceIds, localityId)
      .then((r) => { if (alive) { setD(r); setTs(new Date()); } }).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [deviceIds.join(","), localityId]);
  if (!d) return null;
  const kw = (d.pv_w / 1000);
  const loadKw = (d.load_w ?? 0) / 1000;
  const gridW = d.grid_w ?? 0;                 // + import / − export (W)
  const impKw = gridW > 0 ? gridW / 1000 : 0;
  const expKw = gridW < 0 ? -gridW / 1000 : 0;
  const fmt = (v, dec = 1) => v.toFixed(dec);
  const czk = (v) => `${v >= 100 ? v.toFixed(0) : v.toFixed(2)} Kč`;
  const fdays = d.pv_forecast_days || [];
  const fLabel = ["dnes", "zítra", "pozítří"];
  const planMain = fdays.length ? `${fdays[0].corrected ? "≈" : ""}${fmt(fdays[0].kwh, 0)} kWh` : null;
  const planSub = fdays.slice(1).map((x, i) => `${fLabel[i + 1]} ${x.corrected ? "≈" : ""}${fmt(x.kwh, 0)}`).join(" · ");
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "stretch", margin: "8px 0 0", fontWeight: 400 }}>
      <Stat icon="🏠" label="Spotřeba" color="var(--amber, #d29922)"
            value={`${fmt(loadKw)} kW`} sub={`dnes ${fmt(d.cons_today_kwh ?? 0)} kWh`}
            title="Okamžitý příkon domu · pod tím součet za dnešní den" />
      <Stat icon="☀️" label="FVE" color="var(--green)"
            value={`${fmt(kw)} kW`} sub={`dnes ${fmt(d.today_kwh)} kWh`}
            title="Okamžitý výkon FVE · pod tím dnešní výroba" />
      {planMain && (
        <Stat icon="🔮" label="Plán FVE dnes" color="var(--green)"
              value={planMain} sub={planSub || null}
              title="Predikovaná výroba (ranní snapshot); zítřek/pozítří dle předpovědi" />)}
      {d.soc != null && (
        <Stat iconName="battery" label="Baterie" color="var(--blue)" value={`${Math.round(d.soc)} %`}
              title="Aktuální nabití baterie" />)}
      {d.import_kwh != null && (
        <Stat iconName="tower" label="Ze sítě" color="var(--blue)"
              value={`${fmt(impKw)} kW`}
              sub={`dnes ${fmt(d.import_kwh)} kWh${d.import_czk != null ? ` · ${czk(d.import_czk)}` : ""}`}
              title="Okamžitý odběr z distribuce · dnešní součet a cena dle sazebníku" />)}
      {d.export_kwh != null && (
        <Stat icon="↗️" label="Do sítě" color="var(--green)"
              value={`${fmt(expKw)} kW`}
              sub={`dnes ${fmt(d.export_kwh)} kWh${d.export_czk != null ? ` · ${czk(d.export_czk)}` : ""}`}
              title="Okamžitý přetok do distribuce · dnešní součet a výnos dle sazebníku" />)}
      {localityId && <HeatPumpCard locId={localityId} />}
      {ts && (
        <div className="muted" style={{ fontSize: 10.5, alignSelf: "flex-end", marginLeft: "auto", textAlign: "right", lineHeight: 1.5 }}
             title="Velké číslo (kW) je okamžitá hodnota, řádek pod ním jsou součty za dnešní den.">
          kW = teď · kWh/Kč = dnes {ts.toLocaleDateString("cs-CZ")}<br />aktualizováno {ts.toLocaleTimeString("cs-CZ")}
        </div>
      )}
    </div>
  );
}

function LocalitySection({ name, devs, open, onToggle }) {
  const { vis } = useAuth();
  const ids = devs.map((d) => d.device_id);
  const locId = devs[0].locality_id;
  const [flow, setFlow] = useState(false);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!locId) return;
    api.getPrefs().then((r) => setPinned(!!(r.prefs?.flow_pinned || {})[locId])).catch(() => {});
  }, [locId]);
  const fk = `loc:${locId || name}`;                                        // klíč sbalovacích oblastí této lokality
  const hasBattery = devs.some((d) => d.adapter === "solis" || d.adapter === "pylontech_sc0500");
  const togglePin = (v) => {
    setPinned(v);
    api.getPrefs().then((r) => {
      const fp = { ...(r.prefs?.flow_pinned || {}), [locId]: v };
      return api.setPrefs({ flow_pinned: fp });
    }).catch(() => {});
  };
  return (
    <section style={{ marginBottom: open ? 26 : 10 }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 18, cursor: "pointer", userSelect: "none" }}
          onClick={onToggle} title={open ? "Sbalit lokalitu" : "Rozbalit lokalitu"}>
        <span style={{ fontSize: 13, marginRight: 6, opacity: 0.7 }}>{open ? "▾" : "▸"}</span>
        {name === "—" ? "Bez lokality" : `📍 ${name}`}
        {locId && (
          <button className="btn" title="Energetický tok lokality (živý diagram)"
                  onClick={(e) => { e.stopPropagation(); setFlow(true); }}
                  style={{ marginLeft: 10, padding: "2px 10px", fontSize: 13, verticalAlign: "2px" }}>⚡ schéma toku energie</button>)}
        {locId && (
          <label onClick={(e) => e.stopPropagation()}
                 title="Zobrazovat schéma trvale na dashboardu (uloženo k tvému účtu)"
                 style={{ marginLeft: 8, fontSize: 13, verticalAlign: "2px", cursor: "pointer",
                          display: "inline-flex", alignItems: "center", gap: 3 }}>
            👁<input type="checkbox" checked={pinned} onChange={(e) => togglePin(e.target.checked)} />
          </label>)}
      </h2>
      {vis("dash:banners") && <ControlBanners deviceIds={ids} localityId={locId} />}
      {vis("dash:flow") && flow && locId && !pinned && <EnergyFlow locId={locId} deviceIds={ids} name={name} onClose={() => setFlow(false)} />}
      {vis("dash:flow") && pinned && locId && (
        <Fold k={`${fk}:flow`} title="⚡ Schéma toku energie"><EnergyFlow inline locId={locId} deviceIds={ids} name={name} onClose={() => {}} /></Fold>)}
      {vis("dash:stats") && <Fold k={`${fk}:stats`} title="📊 Právě teď" note="spotřeba · FVE · baterie · síť"><LocalityNow deviceIds={ids} localityId={locId} /></Fold>}
      {open && (<>
        {vis("dash:chart") && <Fold k={`${fk}:chart`} title="📈 Souhrn lokality" note="graf"><LocalityChart deviceIds={ids} /></Fold>}
        {vis("dash:cells") && hasBattery && <Fold k={`${fk}:cells`} title="🔋 Články baterie (BMS)"><CellsBlock deviceIds={ids} devs={devs} localityId={locId} /></Fold>}
        {vis("dash:forecast") && locId && (
          <Fold k={`${fk}:forecast`} title="🔮 Predikce 24–48 h">
            <div className="card"><ForecastChart localityId={locId} /></div>
          </Fold>
        )}
        {vis("dash:temp") && locId && <Fold k={`${fk}:temp`} title="🌡 Teploty"><TempChart localityId={locId} deviceIds={ids} /></Fold>}
        {vis("dash:devices") && devs.map((d) => (
          <Fold key={d.device_id} k={`dev:${d.device_id}`} title={`🔌 ${d.device_id}`} note={d.adapter || "zařízení"}>
            <DevicePanel id={d.device_id} locality={d.locality} lastSeen={d.last_seen} hidden={d.hidden_metrics || []} adapter={d.adapter} control={d.control_enabled || []} />
          </Fold>))}
        {vis("dash:billing") && locId && <Fold k={`${fk}:billing`} title="💰 Vyúčtování"><BillingTable localityId={locId} /></Fold>}
      </>)}
    </section>
  );
}

const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 1 ? "právě teď" : m < 60 ? `před ${m} min` : m < 1440 ? `před ${Math.floor(m / 60)} h` : `před ${Math.floor(m / 1440)} d`;
};

// 🔋 Články baterie (BMS) — tabulka per box + graf (výchozí 24 h, stejný typ jako Souhrn lokality).
const CELL_ROWS = [
  ["cell_vmin", "Nejnižší napětí článku", (v) => `${v.toFixed(3)} V`],
  ["cell_vmax", "Nejvyšší napětí článku", (v) => `${v.toFixed(3)} V`],
  ["_delta", "Rozptyl článků (max − min)", (v) => `${Math.round(v * 1000)} mV`],
  ["cell_nmin", "Číslo článku s minimem", (v, m) => `${v}${m ? ` (modul ${Math.ceil(v / m)}, pozice ${((v - 1) % m) + 1})` : ""}`],
  ["cell_nmax", "Číslo článku s maximem", (v, m) => `${v}${m ? ` (modul ${Math.ceil(v / m)}, pozice ${((v - 1) % m) + 1})` : ""}`],
  ["cell_tmin", "Nejnižší teplota článku", (v) => `${v.toFixed(1)} °C`],
  ["cell_tmax", "Nejvyšší teplota článku", (v) => `${v.toFixed(1)} °C`],
  ["bms_current", "Hodnota BMS +13 (proud? — drží 14,0/15,5 A, spíš limit)", (v) => `${v.toFixed(1)} A`],
  ["cycles", "Počet cyklů", (v) => `${v}`],
  ["_layout", "Moduly × články", (v) => v],
];
const CELL_SERIES = [
  ["battery_soc", "SoC celkem", "#a371f7", { axis: "pct" }, true],
  ["battery_soc_1", "SoC B1", "#8957e5", { axis: "pct" }, false],
  ["battery_soc_2", "SoC B2", "#d2a8ff", { axis: "pct" }, false],
  ["battery_cell_vmin_1", "B1 článek min", "#3fb950", { unit: "V" }, true],
  ["battery_cell_vmax_1", "B1 článek max", "#56d364", { unit: "V" }, true],
  ["battery_cell_vmin_2", "B2 článek min", "#58a6ff", { unit: "V" }, true],
  ["battery_cell_vmax_2", "B2 článek max", "#79c0ff", { unit: "V" }, true],
  ["battery_cell_tmax_1", "B1 teplota max", "#f0883e", { unit: "°C", axis: "right" }, false],
  ["battery_cell_tmax_2", "B2 teplota max", "#ffa657", { unit: "°C", axis: "right" }, false],
];
function CellsBlock({ deviceIds, devs, localityId }) {
  const solis = (devs || []).filter((d) => d.adapter === "solis").map((d) => d.device_id);
  const id = solis[0];
  const [latest, setLatest] = useState(null);
  const [yr, setYr] = useState([3.2, 3.7]);
  const [rank, setRank] = useState(null);
  const [rankErr, setRankErr] = useState("");
  useEffect(() => {
    if (!localityId) return;
    api.cellAlertGet(localityId).then((c) => {
      const a = Number(c.y_min), b = Number(c.y_max);
      if (isFinite(a) && isFinite(b) && b > a) setYr([a, b]);
    }).catch(() => {});
  }, [localityId]);
  const [win, setWin] = useState(2);
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState(() => {
    try { const s = localStorage.getItem("cells_sel"); if (s) return new Set(JSON.parse(s)); } catch (e) { /* */ }
    return new Set(CELL_SERIES.filter((x) => x[4]).map((x) => x[0]));
  });
  const [hist, setHist] = useState({});
  const step = (dir) => setOffset((o) => Math.max(0, Math.min(525600, o + dir * WIN[win].min)));
  const toggle = (k) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k);
    try { localStorage.setItem("cells_sel", JSON.stringify([...n])); } catch (e) { /* */ } return n; });
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const tick = () => api.latest(id).then((l) => alive && setLatest(l.metrics || {})).catch(() => {});
    tick(); const t = setInterval(tick, 15000); return () => { alive = false; clearInterval(t); };
  }, [id]);
  useEffect(() => {
    if (!localityId) return;
    let alive = true;
    const load = () => api.cellRanking(localityId, WIN[win].min, offset)
      .then((r) => { if (alive) { setRank(r); setRankErr(""); } })
      .catch((e) => alive && setRankErr(e.message || "chyba"));
    load();
    const t = offset === 0 ? setInterval(load, 120000) : null;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [localityId, win, offset]);
  const keys = [...sel];
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const load = async () => {
      const out = {};
      await Promise.all(keys.map(async (k) => {
        try {
          out[k] = k === "battery_soc"
            ? (await api.aggregate(deviceIds, ["battery_soc"], WIN[win].min, offset)).metrics.battery_soc || []
            : (await api.history(id, k, WIN[win].min, offset)).points;
        } catch (e) { out[k] = []; }
      }));
      if (alive) setHist(out);
    };
    load();
    const t = offset === 0 ? setInterval(load, 60000) : null;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [id, keys.join(","), win, offset, deviceIds.join(",")]);
  if (!id) return null;
  const m = latest || {};
  const val = (k, n) => m[`battery_${k}_${n}`]?.value;
  const packs = [1, 2].filter((n) => val("cell_vmin", n) != null);
  if (!packs.length && latest) return null;      // měnič BMS blok nedává (nebo starý agent)
  const cell = (row, n) => {
    const [k, , f] = row;
    const mod = val("bms_cells_per_module", n);
    if (k === "_delta") { const a = val("cell_vmin", n), b = val("cell_vmax", n); return a != null && b != null ? f(b - a) : "—"; }
    if (k === "_layout") { const mo = val("bms_modules", n); return mo != null && mod != null ? `${mo} × ${mod} = ${mo * mod} článků` : "—"; }
    const v = val(k, n); return v == null ? "—" : f(v, mod);
  };
  const weakest = packs.map((n) => ({ n, v: val("cell_vmin", n), c: val("cell_nmin", n), mod: val("bms_cells_per_module", n) }))
    .filter((x) => x.v != null).sort((a, b) => a.v - b.v)[0];
  const spread = packs.map((n) => ({ n, d: (val("cell_vmax", n) ?? 0) - (val("cell_vmin", n) ?? 0) })).sort((a, b) => b.d - a.d)[0];
  const series = keys.map((k) => { const d = CELL_SERIES.find((x) => x[0] === k); return d ? { label: d[1], color: d[2], ...d[3], points: hist[k] || [] } : null; }).filter(Boolean);
  const age = (() => { const t = m[`battery_cell_vmin_${packs[0]}`]?.time; return t ? ago(t) : ""; })();
  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>🔋 Články baterie (BMS)</h3>
        <span className="muted" style={{ fontSize: 12 }}>· {id}{age ? ` · ${age}` : ""}</span>
        {localityId && <BatteryTestButton locId={localityId} compact />}
      </div>
      {weakest && (
        <div style={{ fontSize: 13, marginBottom: 8, padding: "6px 10px", borderRadius: 8, background: "var(--bg2, #161b22)" }}>
          🔻 <b>Nejslabší článek:</b> box {weakest.n}, článek {weakest.c}{weakest.mod ? ` (modul ${Math.ceil(weakest.c / weakest.mod)}, pozice ${((weakest.c - 1) % weakest.mod) + 1})` : ""} — <b>{weakest.v.toFixed(3)} V</b>
          {spread && <span className="muted"> · největší rozptyl: box {spread.n} {Math.round(spread.d * 1000)} mV</span>}
        </div>)}
      <table style={{ fontSize: 12.5, marginBottom: 10 }}>
        <thead><tr><th style={{ textAlign: "left" }}></th>{packs.map((n) => <th key={n}>Baterie {n}</th>)}</tr></thead>
        <tbody>{CELL_ROWS.map((row) => (
          <tr key={row[0]}><td className="muted">{row[1]}</td>{packs.map((n) => {
            const hot = row[0] === "cell_vmin" && weakest && weakest.n === n;
            return <td key={n} style={{ textAlign: "center", fontVariantNumeric: "tabular-nums", fontWeight: hot ? 700 : 400, color: hot ? "var(--amber)" : "inherit" }}>{cell(row, n)}</td>; })}</tr>))}
        </tbody></table>
      {rankErr && <p className="muted" style={{ fontSize: 12 }}>Žebříček článků: chyba — {rankErr}</p>}
      {rank && rank.packs.length === 0 && <p className="muted" style={{ fontSize: 12 }}>Žebříček článků: v tomto okně nejsou data (čísla článků se ukládají od v0.96).</p>}
      {rank && rank.packs.length > 0 && (() => {
        const pos = (c, n) => { const mod = val("bms_cells_per_module", n); return mod ? ` (modul ${Math.ceil(c / mod)}, poz. ${((c - 1) % mod) + 1})` : ""; };
        const list = (items, n, kind) => items.length ? (
          <ol style={{ margin: "2px 0 0 18px", padding: 0, fontSize: 12, lineHeight: 1.5 }}>
            {items.map((e) => (
              <li key={e.cell}><b>{e.cell}</b>{pos(e.cell, n)} — {e.count}× · {kind === "min" ? "min" : "max"} {e.v.toFixed(3)} V
                <span className="muted"> · Δ {e.delta_mv} mV</span></li>))}
          </ol>) : <span className="muted" style={{ fontSize: 12 }}>—</span>;
        return (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
              Nejslabší články za {WIN[win].label} <span className="muted" style={{ fontWeight: 400 }}>(kolikrát byl článek hlášen jako nejnižší; vzorek 1×/min)</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${rank.packs.length}, minmax(200px, 1fr))`, gap: 12 }}>
              {rank.packs.map((p) => (
                <div key={`${p.device}-${p.pack}`} style={{ padding: "6px 10px", borderRadius: 8, background: "var(--bg2, #161b22)" }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>Baterie {p.pack} <span className="muted" style={{ fontWeight: 400 }}>· {p.minutes_total} min dat</span></div>
                  {list(p.worst, p.pack, "min")}
                  <details style={{ marginTop: 4 }}>
                    <summary className="muted" style={{ fontSize: 11.5, cursor: "pointer" }}>nejvyšší články (omezují nabíjení)</summary>
                    {list(p.best, p.pack, "max")}
                  </details>
                </div>))}
            </div>
          </div>);
      })()}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", fontSize: 12, marginBottom: 6 }}>
        <span className="muted" style={{ marginRight: 4 }}>Období:</span>
        {WIN.map((w, i) => (
          <button key={w.min} className="btn" onClick={() => { setWin(i); setOffset(0); }}
                  style={{ padding: "2px 9px", fontSize: 12, fontWeight: i === win ? 700 : 400,
                           outline: i === win ? "1.5px solid var(--blue, #58a6ff)" : "none" }}>{w.label}</button>))}
        <span style={{ flex: 1 }} />
        {offset > 0 && <button className="btn" style={{ padding: "2px 9px" }} onClick={() => setOffset(0)} title="zpět na teď">teď</button>}
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(1)} title="o úsek zpět">◀</button>
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(-1)} disabled={offset === 0} title="o úsek vpřed">▶</button>
        <span className="muted" style={{ marginLeft: 6 }}>{rangeLabel(WIN[win].min, offset)}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", fontSize: 12, marginBottom: 4 }}>
        <span className="muted">V grafu:</span>
        {CELL_SERIES.map(([k, l, c]) => (
          <label key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <input type="checkbox" checked={sel.has(k)} onChange={() => toggle(k)} />
            <span style={{ display: "inline-block", width: 10, height: 3, background: c }} />{l}
          </label>))}
      </div>
      {keys.length ? <MultiChart series={series} name="teraems-clanky" yRange={yr} /> : <p className="muted" style={{ fontSize: 12 }}>Zaškrtni, co chceš vidět.</p>}
      <p className="muted" style={{ fontSize: 11, margin: "4px 0 0" }}>
        Napětí článků na levé ose (V), SoC na pravé (%), teploty čárkovaně. Měnič dává jen extrémy packu (nejnižší/nejvyšší článek), ne všechny články; ukládá se 1× za minutu.
        Přiřazení BMS blok A → Baterie 1 je k ověření (porovnej teploty/proud s kartou baterií).
      </p>
    </div>
  );
}

function LocalityChart({ deviceIds }) {
  const [win, setWin] = useState(2); // default 24 h
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const step = (dir) => setOffset((o) => Math.max(0, Math.min(525600, o + dir * WIN[win].min)));

  useEffect(() => {
    let alive = true;
    const load = () => api.aggregate(deviceIds, ["pv_power", "load", "grid_power", "battery_power", "battery_soc", "backup_load_power"], WIN[win].min, offset)
      .then((r) => alive && setData(r.metrics)).catch(() => {});
    load();
    const t = offset === 0 ? setInterval(load, 60000) : null;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [deviceIds.join(","), win, offset]);

  const series = data ? [
    { label: "Výroba FVE", color: "#3fb950", points: data.pv_power || [] },
    { label: "Spotřeba lokality", color: "#d29922", points: data.load || [] },
    { label: "Síť (odběr +/dodávka −)", color: "#58a6ff", points: data.grid_power || [] },
    { label: "Baterie (+ nabíjení)", color: "#a371f7", points: data.battery_power || [] },
    { label: "Záloha (backup výstup měniče)", color: "#39c5cf", points: data.backup_load_power || [] },
    { label: "SoC baterie", color: "#a371f7", axis: "pct", points: data.battery_soc || [] },
  ].filter((x) => x.points.length >= 2) : [];

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>Souhrn lokality</h3>
        <span className="muted" style={{ fontSize: 12 }}>· {rangeLabel(WIN[win].min, offset)}</span>
        <span style={{ flex: 1 }} />
        {offset > 0 && <button className="btn" style={{ padding: "2px 9px" }} onClick={() => setOffset(0)} title="zpět na teď">teď</button>}
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(1)} title="o úsek zpět">◀</button>
        <button className="btn" style={{ padding: "2px 10px", fontSize: 13, lineHeight: 1 }} onClick={() => step(-1)} disabled={offset === 0} title="o úsek vpřed">▶</button>
        <button className="btn" style={{ padding: "2px 11px", fontSize: 16, lineHeight: 1, marginLeft: 6 }}
                onClick={() => { setWin((w) => Math.max(0, w - 1)); setOffset(0); }} disabled={win === 0}>−</button>
        <span className="muted" style={{ minWidth: 50, textAlign: "center" }}>{WIN[win].label}</span>
        <button className="btn" style={{ padding: "2px 11px", fontSize: 16, lineHeight: 1 }}
                onClick={() => { setWin((w) => Math.min(WIN.length - 1, w + 1)); setOffset(0); }} disabled={win === WIN.length - 1}>+</button>
      </div>
      {!data ? <p className="muted" style={{ fontSize: 12 }}>Načítám…</p>
             : <MultiChart series={series} name="teraems-prehled" />}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [devices, setDevices] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(() => localStorage.getItem("ems.dash.locality") || "");
  const [openMap, setOpenMap] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ems.dash.open") || "{}"); } catch { return {}; }
  });

  useEffect(() => {
    api.devices().then(setDevices).catch((e) => setError(e.message));
  }, []);

  if (error) return <main><p className="muted">Chyba: {error}</p></main>;
  if (!devices) return <main><p className="muted">Načítám zařízení…</p></main>;
  if (!devices.length) return <main><p className="muted">Zatím žádná data. Běží kolektor?</p></main>;

  const groups = {};
  devices.forEach((d) => { const k = d.locality || "—"; (groups[k] = groups[k] || []).push(d); });
  const names = Object.keys(groups).sort((a, b) =>
    a === "—" ? 1 : b === "—" ? -1 : a.localeCompare(b, "cs"));

  // vybraná lokalita: uložená poslední (pokud pořád existuje), jinak první — default rozbalená
  const current = names.includes(selected) ? selected : names[0];
  const isOpen = (n) => (n in openMap ? openMap[n] : (names.length === 1 || n === current));
  const toggle = (n) => setOpenMap((m) => {
    const x = { ...m, [n]: !(n in m ? m[n] : (names.length === 1 || n === current)) };
    localStorage.setItem("ems.dash.open", JSON.stringify(x));
    return x;
  });

  // 📟 rozhraní „Panel měniče (LCD)“ — podle role / vlastní volby ve Vzhledu (v1.10.0)
  if (user?.dashboard_layout === "lcd") {
    return <main>{names.map((n) => <LcdLocality key={n} name={n} devs={groups[n]} />)}</main>;
  }

  return (
    <main>
      {names.length > 1 && (
        <p className="muted" style={{ fontSize: 12, margin: "0 0 10px" }}>
          {names.length} lokalit — klikem na název lokalitu sbalíš / rozbalíš.
        </p>
      )}
      <FoldProvider>
        {names.map((n) => (
          <LocalitySection key={n} name={n} devs={groups[n]} open={isOpen(n)} onToggle={() => toggle(n)} />
        ))}
      </FoldProvider>
    </main>
  );
}
