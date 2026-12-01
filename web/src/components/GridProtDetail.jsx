import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

// 🛡 Detail síťové ochrany (Esit UF300): stav stupňů živě, historie událostí a nastavení z paměti ochrany.
// Všechno jen ke čtení — TERA do ochrany nic nezapisuje.
const STAGES = ["U<", "U<<", "U>>", "U>>>", "f<", "f<<", "f>", "U>", "f>>"];           // pořadí bitů stavového slova
const ORDER = ["U<", "U<<", "U>", "U>>", "U>>>", "f<", "f<<", "f>", "f>>"];            // pořadí zobrazení (jako program výrobce)
const cs = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("cs-CZ", { minimumFractionDigits: d, maximumFractionDigits: d }));
const dt = (iso) => (iso ? new Date(iso).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
const dur = (s) => { const a = Math.abs(Math.round(s)); return a >= 3600 ? `${Math.floor(a / 3600)} h ${Math.floor((a % 3600) / 60)} min` : a >= 60 ? `${Math.floor(a / 60)} min ${a % 60} s` : `${a} s`; };
const EV_COLOR = { 2: "var(--red)", 3: "var(--green)" };

function Stav({ m, params }) {
  const v = (k) => m?.[k]?.value;
  const trip = Math.round(v("gridprot_status") ?? 0), pend = Math.round(v("gridprot_pending") ?? 0), rec = Math.round(v("gridprot_reconnect_s") ?? 0);
  const fresh = m && Object.keys(m).length > 0;
  const verdict = !fresh ? ["Z ochrany zatím nejsou data.", "var(--muted)"]
    : trip ? ["Ochrana vybavila, porucha trvá. Stykač je rozepnutý.", "var(--red)"]
    : rec > 0 ? [`Porucha odezněla, ochrana čeká na připojení: ještě ${dur(rec)}. Stykač je rozepnutý.`, "var(--amber)"]
    : ["Vše v pořádku, stykač drží.", "var(--green)"];
  const lim = Object.fromEntries((params?.stages || []).map((s) => [s.key, s]));
  const Val = ({ l, children }) => <div style={{ minWidth: 104 }}><div className="muted" style={{ fontSize: 11.5 }}>{l}</div><div style={{ fontSize: 19, fontWeight: 700 }}>{children}</div></div>;
  return (<>
    <div style={{ border: `1.5px solid ${verdict[1]}`, borderRadius: 10, padding: "9px 13px", fontWeight: 700, color: verdict[1], margin: "4px 0 12px" }}>{verdict[0]}</div>
    <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 12 }}>
      {[1, 2, 3].map((n) => <Val key={n} l={`Napětí L${n}`}>{cs(v(`gridprot_voltage_l${n}`), 1)} V</Val>)}
      <Val l="Frekvence">{cs(v("gridprot_frequency"), 2)} Hz</Val>
      {[1, 2, 3].map((n) => <Val key={n} l={`Průměr 10 min L${n}`}>{cs(v(`gridprot_avg_l${n}`), 1)} V</Val>)}
      <Val l="Teplota ochrany">{cs(v("gridprot_temp"), 1)} °C</Val>
    </div>
    <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Stupně ochrany</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
      {ORDER.map((k) => { const i = STAGES.indexOf(k), t = (trip >> i) & 1, p = (pend >> i) & 1; const s = lim[k];
        return (<div key={k} title={s?.label || k} style={{ border: `1.5px solid ${t ? "var(--red)" : p ? "var(--amber)" : "var(--border)"}`, borderRadius: 9, padding: "7px 10px", background: t ? "color-mix(in srgb, var(--red) 16%, transparent)" : "transparent" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}><b style={{ fontSize: 16 }}>{k}</b>
            <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: t ? "var(--red)" : p ? "var(--amber)" : "var(--green)" }}>{t ? "⚠ vybavil" : p ? "● mimo mez" : "✓ v mezích"}</span></div>
          <div className="muted" style={{ fontSize: 11.5 }}>{s ? `mez ${cs(s.limit, s.unit === "Hz" ? 1 : 0)} ${s.unit} · ${cs(s.delay_s, 1)} s` : "mez po načtení z ochrany"}</div>
        </div>); })}
    </div>
    <p className="muted" style={{ fontSize: 11.5, margin: "10px 0 0" }}>Stav se obnovuje po 5 s z dat, která ochrana posílá průběžně. „Mimo mez“ = hodnota je za mezí a běží čas do vybavení.</p>
  </>);
}

function Historie({ data }) {
  const [only, setOnly] = useState(false);
  const rows = useMemo(() => (data?.history || []).filter((e) => !only || e.code === 2 || e.code === 3), [data, only]);
  const drift = data?.clock?.drift_s;
  const csv = () => {
    const lines = ["cas_ochrany;udalost;frekvence_Hz;U1_V;U2_V;U3_V", ...(data?.history || []).map((e) => `${e.t.replace("T", " ")};${e.event};${String(e.f).replace(".", ",")};${e.u.join(";")}`)];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "uf300_historie.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  if (!data) return <p className="muted">Historie zatím nebyla načtena. Použij tlačítko „Načíst z ochrany“.</p>;
  return (<>
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
      <span><b>{rows.length}</b> <span className="muted">z {data.history.length} událostí (paměť ochrany pojme 480)</span></span>
      <label style={{ fontSize: 13, display: "flex", gap: 5, alignItems: "center", cursor: "pointer" }}><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> jen odpojení a připojení</label>
      <button className="btn" style={{ marginLeft: "auto" }} onClick={csv}>⬇ CSV</button>
    </div>
    {drift != null && Math.abs(drift) > 90 && <div style={{ border: "1.5px solid var(--amber)", borderRadius: 9, padding: "7px 11px", fontSize: 13, marginBottom: 8 }}>
      Hodiny ochrany jdou o <b>{dur(drift)}</b> {drift > 0 ? "napřed" : "pozadu"}. Časy v tabulce jsou podle hodin ochrany; sloupec „skutečný čas“ je přepočtený.</div>}
    <div style={{ maxHeight: "52vh", overflow: "auto", border: "1px solid var(--border)", borderRadius: 9 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ position: "sticky", top: 0, background: "var(--panel, var(--bg))", textAlign: "left" }}>
          {["Čas ochrany", ...(drift != null && Math.abs(drift) > 90 ? ["Skutečný čas"] : []), "Událost", "f [Hz]", "U1 [V]", "U2 [V]", "U3 [V]"].map((h) => <th key={h} style={{ padding: "6px 9px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((e, i) => (<tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
          <td style={{ padding: "4px 9px", whiteSpace: "nowrap" }}>{dt(e.t)}</td>
          {drift != null && Math.abs(drift) > 90 && <td style={{ padding: "4px 9px", whiteSpace: "nowrap" }} className="muted">{dt(new Date(new Date(e.t).getTime() - drift * 1000).toISOString())}</td>}
          <td style={{ padding: "4px 9px", fontWeight: e.code === 2 || e.code === 3 ? 700 : 400, color: EV_COLOR[e.code] || "inherit" }}>{e.event}</td>
          <td style={{ padding: "4px 9px" }}>{cs(e.f, 2)}</td>{e.u.map((u, k) => <td key={k} style={{ padding: "4px 9px" }}>{u}</td>)}
        </tr>))}</tbody>
      </table>
      {rows.length === 0 && <p className="muted" style={{ padding: 12, margin: 0 }}>Žádná událost.</p>}
    </div>
  </>);
}

function Nastaveni({ data }) {
  if (!data) return <p className="muted">Nastavení zatím nebylo načteno. Použij tlačítko „Načíst z ochrany“.</p>;
  const p = data.params, c = data.clock || {};
  const Row = ({ l, children }) => <tr style={{ borderBottom: "1px solid var(--border)" }}><td className="muted" style={{ padding: "5px 9px" }}>{l}</td><td style={{ padding: "5px 9px", fontWeight: 600 }}>{children}</td></tr>;
  return (<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
    <div><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Stupně ochrany</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, border: "1px solid var(--border)" }}>
        <thead><tr style={{ textAlign: "left" }}>{["Stupeň", "Mez", "Čas vybavení"].map((h) => <th key={h} style={{ padding: "5px 9px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}</tr></thead>
        <tbody>{p.stages.map((s) => <tr key={s.key} style={{ borderBottom: "1px solid var(--border)" }}>
          <td style={{ padding: "5px 9px" }}><b>{s.key}</b> <span className="muted" style={{ fontSize: 11.5 }}>{s.label}</span></td>
          <td style={{ padding: "5px 9px", whiteSpace: "nowrap" }}>{cs(s.limit, s.unit === "Hz" ? 1 : 0)} {s.unit}{s.unit === "V" ? ` (${cs((s.limit / 230) * 100, 0)} %)` : ""}</td>
          <td style={{ padding: "5px 9px", whiteSpace: "nowrap" }}>{cs(s.delay_s, 1)} s</td></tr>)}</tbody>
      </table></div>
    <div><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Přístroj</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, border: "1px solid var(--border)" }}><tbody>
        <Row l="Provoz">{p.three_phase ? "třífázový" : "jednofázový"}</Row>
        <Row l="Čas znovupřipojení">{cs(p.reconnect_s, 0)} s ({dur(p.reconnect_s)})</Row>
        <Row l="Identifikace">{data.ident || "nepodařilo se přečíst"}</Row>
        <Row l="Hodiny ochrany">{dt(c.device)}</Row>
        <Row l="Odchylka hodin">{c.drift_s == null ? "—" : Math.abs(c.drift_s) < 5 ? "přesné" : `${dur(c.drift_s)} ${c.drift_s > 0 ? "napřed" : "pozadu"}`}</Row>
      </tbody></table>
      <p className="muted" style={{ fontSize: 11.5 }}>Nastavení je jen ke čtení. Měnit ho lze pouze programem výrobce a podle požadavků distributora.</p></div>
  </div>);
}

export default function GridProtDetail({ moduleId, name, onClose }) {
  const [tab, setTab] = useState("stav");
  const [info, setInfo] = useState(null), [latest, setLatest] = useState(null), [msg, setMsg] = useState("");
  useEffect(() => { const h = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try { const [d, l] = await Promise.all([api.gridprot(moduleId), api.latest(moduleId)]); if (alive) { setInfo(d); setLatest(l.metrics || {}); } } catch (e) { /* další pokus za 5 s */ }
    };
    tick(); const t = setInterval(tick, 5000); return () => { alive = false; clearInterval(t); };
  }, [moduleId]);
  const refresh = async () => {
    setMsg("");
    try { const r = await api.gridprotRefresh(moduleId); setInfo((i) => ({ ...(i || {}), pending: true, error: null })); if (!r.queued) setMsg("Načítání už běží."); }
    catch (e) { setMsg(e.message || "Požadavek se nepodařilo odeslat."); }
  };
  const data = info?.data;
  const TABS = [["stav", "Stav"], ["historie", `Historie${data ? ` (${data.history.length})` : ""}`], ["nastaveni", "Nastavení"]];
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 300, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "5vh 16px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "min(980px, 100%)", background: "var(--panel, var(--bg))", color: "var(--fg)", border: "1px solid var(--border)", borderRadius: 14, padding: "14px 18px", boxShadow: "0 12px 40px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <b style={{ fontSize: 18 }}>🛡 Síťová ochrana</b><span className="muted">{name || moduleId}</span>
          <button className="btn" onClick={onClose} style={{ marginLeft: "auto", fontWeight: 700 }}>✕ Zavřít (Esc)</button>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "10px 0 12px" }}>
          {TABS.map(([k, l]) => <button key={k} className="btn" onClick={() => setTab(k)} style={{ fontWeight: tab === k ? 800 : 400, borderColor: tab === k ? "var(--green)" : undefined }}>{l}</button>)}
          <span style={{ marginLeft: "auto", fontSize: 12.5 }} className="muted">{info?.pending ? "⏳ Načítám z ochrany, trvá asi půl minuty…" : info?.fetched_at ? `Historie a nastavení načteny ${dt(info.fetched_at)}` : "Historie a nastavení ještě nebyly načteny"}</span>
          <button className="btn primary" disabled={!!info?.pending} onClick={refresh}>⟳ Načíst z ochrany</button>
        </div>
        {(msg || info?.error) && <div className="error" style={{ margin: "0 0 10px" }}>{msg || `Poslední načtení selhalo: ${info.error}`}</div>}
        {tab === "stav" && <Stav m={latest} params={data?.params} />}
        {tab === "historie" && <Historie data={data} />}
        {tab === "nastaveni" && <Nastaveni data={data} />}
      </div>
    </div>
  );
}
