import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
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
    <div style={{ border: "1px solid var(--border)", borderRadius: 9 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ position: "sticky", top: 0, zIndex: 1, background: "var(--panel, var(--bg))", textAlign: "left" }}>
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

const num = (v) => { const x = Number(String(v).replace(",", ".").trim()); return String(v).trim() === "" || Number.isNaN(x) ? null : x; };

// Úprava nastavení — jen s právem gridprot_write. Zapisuje se rozdíl proti naposledy načtenému stavu; server i box ho znovu ověří.
function Editor({ moduleId, info, onDone }) {
  const p = info.data.params, word = info.confirm_word || "ZAPSAT";
  const init = () => ({ stages: Object.fromEntries(p.stages.map((s) => [s.key, { limit: String(s.limit).replace(".", ","), delay_s: String(s.delay_s).replace(".", ",") }])), reconnect_s: String(p.reconnect_s) });
  const [d, setD] = useState(init), [confirm, setConfirm] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const changes = useMemo(() => {
    const st = {}; const list = []; const bad = [];
    for (const s of p.stages) {
      const lim = num(d.stages[s.key].limit), del = num(d.stages[s.key].delay_s), rng = info.limits?.[s.key];
      if (lim == null || del == null) { bad.push(`${s.key}: vyplň číslo`); continue; }
      if (rng && (lim < rng[0] || lim > rng[1])) bad.push(`${s.key}: mez musí být ${cs(rng[0], 1)}–${cs(rng[1], 1)} ${s.unit}`);
      if (rng && (del < 0 || del > rng[2])) bad.push(`${s.key}: čas musí být 0–${cs(rng[2], 2)} s`);
      const c = {};
      if (lim !== s.limit) { c.limit = lim; list.push(`${s.key} mez ${cs(s.limit, s.unit === "Hz" ? 1 : 0)} → ${cs(lim, s.unit === "Hz" ? 1 : 0)} ${s.unit}`); }
      if (Math.abs(del - s.delay_s) > 1e-9) { c.delay_s = del; list.push(`${s.key} čas vybavení ${cs(s.delay_s, 2)} → ${cs(del, 2)} s`); }
      if (Object.keys(c).length) st[s.key] = c;
    }
    const rec = num(d.reconnect_s), rr = info.reconnect_range; const out = { stages: st };
    if (rec == null) bad.push("čas znovupřipojení: vyplň číslo");
    else { if (rr && (rec < rr[0] || rec > rr[1])) bad.push(`čas znovupřipojení musí být ${rr[0]}–${rr[1]} s`);
      if (rec !== p.reconnect_s) { out.reconnect_s = rec; list.push(`čas znovupřipojení ${cs(p.reconnect_s, 0)} → ${cs(rec, 0)} s`); } }
    return { body: out, list, bad };
  }, [d, p, info.limits, info.reconnect_range]);
  const send = async (same) => {
    setBusy(true); setMsg("");
    try { await api.gridprotWrite(moduleId, { changes: same ? {} : changes.body, expected_raw: p.raw, same, confirm }); setConfirm(""); onDone(same ? "Zkouška zápisu odeslána do ochrany." : "Změna odeslána do ochrany, výsledek se ukáže níže."); }
    catch (e) { setMsg(e.message || "Zápis se nepodařilo odeslat."); }
    setBusy(false);
  };
  const okWord = confirm.trim().toUpperCase() === word;
  const inp = { width: 78, textAlign: "right", background: "var(--bg)", color: "var(--fg)", border: "1px solid var(--border)", borderRadius: 6, padding: "2px 6px" };
  const set = (k, f, v) => setD((x) => ({ ...x, stages: { ...x.stages, [k]: { ...x.stages[k], [f]: v } } }));
  return (<div style={{ border: "1.5px solid var(--amber)", borderRadius: 10, padding: "10px 13px", marginTop: 12 }}>
    <b>✎ Úprava nastavení ochrany</b>
    <p style={{ fontSize: 12.5, margin: "4px 0 8px" }}>Meze síťové ochrany určuje smlouva o připojení a pravidla distributora. Za to, že nové hodnoty distributorovi vyhovují, odpovídá ten, kdo je zapisuje. Každý zápis se zaznamená a oznámí.</p>
    <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
      <thead><tr style={{ textAlign: "left" }}>{["Stupeň", "Mez", "Čas vybavení [s]", "Povoleno"].map((h) => <th key={h} style={{ padding: "3px 9px" }}>{h}</th>)}</tr></thead>
      <tbody>{p.stages.map((s) => { const rng = info.limits?.[s.key]; const ch = changes.body.stages[s.key]; return (<tr key={s.key}>
        <td style={{ padding: "3px 9px" }}><b>{s.key}</b> <span className="muted" style={{ fontSize: 11.5 }}>{s.label}</span></td>
        <td style={{ padding: "3px 9px", whiteSpace: "nowrap" }}><input style={{ ...inp, borderColor: ch?.limit != null ? "var(--amber)" : undefined }} value={d.stages[s.key].limit} onChange={(e) => set(s.key, "limit", e.target.value)} /> {s.unit}</td>
        <td style={{ padding: "3px 9px" }}><input style={{ ...inp, borderColor: ch?.delay_s != null ? "var(--amber)" : undefined }} value={d.stages[s.key].delay_s} onChange={(e) => set(s.key, "delay_s", e.target.value)} /></td>
        <td className="muted" style={{ padding: "3px 9px", fontSize: 11.5, whiteSpace: "nowrap" }}>{rng ? `${cs(rng[0], 1)}–${cs(rng[1], 1)} ${s.unit}, do ${cs(rng[2], 2)} s` : ""}</td></tr>); })}
        <tr><td style={{ padding: "3px 9px" }}><b>Čas znovupřipojení</b></td>
          <td style={{ padding: "3px 9px", whiteSpace: "nowrap" }}><input style={{ ...inp, borderColor: changes.body.reconnect_s != null ? "var(--amber)" : undefined }} value={d.reconnect_s} onChange={(e) => setD({ ...d, reconnect_s: e.target.value })} /> s</td>
          <td /><td className="muted" style={{ padding: "3px 9px", fontSize: 11.5 }}>{info.reconnect_range ? `${info.reconnect_range[0]}–${info.reconnect_range[1]} s` : ""}</td></tr>
      </tbody></table>
    <div style={{ margin: "10px 0 6px", fontSize: 13 }}>
      {changes.bad.length > 0 ? <span style={{ color: "var(--red)" }}>{changes.bad.join(" · ")}</span>
        : changes.list.length ? <><b>Zapíše se:</b> {changes.list.join(" · ")}</> : <span className="muted">Zatím žádná změna. Časy se ukládají po 0,05 s, napětí po 1 V, frekvence po 0,1 Hz.</span>}
    </div>
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <label style={{ fontSize: 13 }}>Pro zápis opiš slovo <b>{word}</b>: <input style={{ ...inp, width: 100, textAlign: "left" }} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
      <button className="btn primary" disabled={busy || !okWord || !changes.list.length || changes.bad.length > 0 || info.write_pending} onClick={() => send(false)}>Zapsat do ochrany</button>
      <button className="btn" disabled={busy || !okWord || info.write_pending} title="Zapíše do ochrany přesně to, co v ní teď je. Ověří cestu zápisu, aniž se nastavení změní." onClick={() => send(true)}>🧪 Zkouška zápisu beze změny</button>
      <button className="btn" disabled={busy} onClick={() => { setD(init()); setMsg(""); }}>Vrátit pole</button>
    </div>
    {msg && <div className="error" style={{ marginTop: 6 }}>{msg}</div>}
  </div>);
}

function Zapisy({ moduleId, info, onDone }) {
  const word = info.confirm_word || "ZAPSAT";
  const restore = async (w) => {
    const t = window.prompt(`Vrátit nastavení, které v ochraně bylo před zápisem č. ${w.id}?\nPro potvrzení opiš slovo ${word}:`);
    if (t == null) return;
    try { await api.gridprotRestore(moduleId, w.id, { confirm: t }); onDone("Vrácení zálohy odesláno do ochrany."); } catch (e) { onDone(e.message || "Nepodařilo se.", true); }
  };
  if (!info.writes?.length) return null;
  return (<div style={{ marginTop: 14 }}><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Zápisy do ochrany (posledních {info.writes.length})</div>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, border: "1px solid var(--border)" }}><tbody>
      {info.writes.map((w) => { const st = w.status === "pending" ? ["⏳ čeká na box", "var(--muted)"] : w.status === "error" ? ["✕ selhalo", "var(--red)"] : w.verified === false ? ["⚠ nesouhlasí", "var(--red)"] : ["✓ ověřeno", "var(--green)"];
        return (<tr key={w.id} style={{ borderBottom: "1px solid var(--border)" }}>
          <td style={{ padding: "4px 9px", whiteSpace: "nowrap" }}>{dt(w.created_at)}</td><td style={{ padding: "4px 9px" }}>{w.username || "—"}</td>
          <td style={{ padding: "4px 9px", color: st[1], fontWeight: 700, whiteSpace: "nowrap" }}>{st[0]}</td>
          <td style={{ padding: "4px 9px" }}>{w.action === "gridprot_set_clock" ? `Hodiny: ${w.clock?.before ? dt(w.clock.before) : "—"} → ${w.clock?.after ? dt(w.clock.after) : "—"}`
            : w.diff.length ? w.diff.join(" · ") : w.same ? "zkouška zápisu beze změny" : (w.note || "beze změny")}{w.error ? ` — ${w.error}` : ""}</td>
          <td style={{ padding: "4px 9px", textAlign: "right" }}>{info.can_write && w.can_restore && <button className="btn" style={{ padding: "1px 8px" }} disabled={info.write_pending} onClick={() => restore(w)}>↶ vrátit stav před</button>}</td></tr>); })}
    </tbody></table></div>);
}

function Nastaveni({ moduleId, info, onDone }) {
  const data = info?.data;
  const [edit, setEdit] = useState(false);
  if (!data) return <p className="muted">Nastavení zatím nebylo načteno. Použij tlačítko „Načíst z ochrany“.</p>;
  const p = data.params, c = data.clock || {};
  const clock = async () => { if (!window.confirm("Seřídit hodiny ochrany podle času EMSBOXu?")) return;
    try { await api.gridprotClock(moduleId); onDone("Seřízení hodin odesláno do ochrany."); } catch (e) { onDone(e.message || "Nepodařilo se.", true); } };
  const Row = ({ l, children }) => <tr style={{ borderBottom: "1px solid var(--border)" }}><td className="muted" style={{ padding: "5px 9px" }}>{l}</td><td style={{ padding: "5px 9px", fontWeight: 600 }}>{children}</td></tr>;
  return (<><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
    <div><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Stupně ochrany</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, border: "1px solid var(--border)" }}>
        <thead><tr style={{ textAlign: "left" }}>{["Stupeň", "Mez", "Čas vybavení"].map((h) => <th key={h} style={{ padding: "5px 9px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}</tr></thead>
        <tbody>{p.stages.map((s) => <tr key={s.key} style={{ borderBottom: "1px solid var(--border)" }}>
          <td style={{ padding: "5px 9px" }}><b>{s.key}</b> <span className="muted" style={{ fontSize: 11.5 }}>{s.label}</span></td>
          <td style={{ padding: "5px 9px", whiteSpace: "nowrap" }}>{cs(s.limit, s.unit === "Hz" ? 1 : 0)} {s.unit}{s.unit === "V" ? ` (${cs((s.limit / 230) * 100, 0)} %)` : ""}</td>
          <td style={{ padding: "5px 9px", whiteSpace: "nowrap" }}>{cs(s.delay_s, 2)} s</td></tr>)}</tbody>
      </table></div>
    <div><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Přístroj</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, border: "1px solid var(--border)" }}><tbody>
        <Row l="Provoz">{p.three_phase ? "třífázový" : "jednofázový"}</Row>
        <Row l="Čas znovupřipojení">{cs(p.reconnect_s, 0)} s ({dur(p.reconnect_s)})</Row>
        <Row l="Identifikace">{data.ident || "nepodařilo se přečíst"}</Row>
        <Row l="Hodiny ochrany">{dt(c.device)}</Row>
        <Row l="Odchylka hodin">{c.drift_s == null ? "—" : Math.abs(c.drift_s) < 5 ? "přesné" : `${dur(c.drift_s)} ${c.drift_s > 0 ? "napřed" : "pozadu"}`}</Row>
      </tbody></table>
      {info.can_write ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn" disabled={info.write_pending || info.pending} onClick={() => setEdit((e) => !e)}>{edit ? "Zavřít úpravu" : "✎ Upravit nastavení"}</button>
        <button className="btn" disabled={info.write_pending} onClick={clock}>🕒 Seřídit hodiny</button></div>
        : <p className="muted" style={{ fontSize: 11.5 }}>Nastavení je jen ke čtení. Měnit ho smí uživatel s právem „Měnit nastavení síťové ochrany“, které přiděluje správce v Uživatelích.</p>}
      {info.write_pending && <p style={{ fontSize: 12.5, color: "var(--amber)" }}>⏳ Zápis do ochrany právě probíhá…</p>}</div>
  </div>
  {edit && info.can_write && <Editor key={info.fetched_at} moduleId={moduleId} info={info} onDone={(m) => { setEdit(false); onDone(m); }} />}
  <Zapisy moduleId={moduleId} info={info} onDone={onDone} /></>);
}

export default function GridProtDetail({ moduleId, name, onClose }) {
  const [tab, setTab] = useState("stav");
  const [info, setInfo] = useState(null), [latest, setLatest] = useState(null), [msg, setMsg] = useState("");
  const [top] = useState(() => window.scrollY + 24);      // okno se otevře tam, kde uživatel právě je, a dál roluje s celou stránkou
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
  // Celé okno leží nad stránkou a nemá vlastní posuvník: dlouhá historie roluje celou stránku (portál do <body>).
  return createPortal(
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 300, background: "rgba(0,0,0,.6)" }} />
      <div style={{ position: "absolute", top, left: 0, right: 0, zIndex: 301, display: "flex", justifyContent: "center", padding: "0 16px 48px", pointerEvents: "none" }}>
      <div style={{ pointerEvents: "auto", width: "min(1040px, 100%)", background: "var(--panel, var(--bg))", color: "var(--fg)", border: "1px solid var(--border)", borderRadius: 14, padding: "14px 18px", boxShadow: "0 12px 40px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <b style={{ fontSize: 18 }}>🛡 Síťová ochrana</b><span className="muted">{name || moduleId}</span>
          <button className="btn" onClick={onClose} style={{ marginLeft: "auto", fontWeight: 700 }}>✕ Zavřít (Esc)</button>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "10px 0 12px" }}>
          {TABS.map(([k, l]) => <button key={k} className="btn" onClick={() => setTab(k)} style={{ fontWeight: tab === k ? 800 : 400, borderColor: tab === k ? "var(--green)" : undefined }}>{l}</button>)}
          <span style={{ marginLeft: "auto", fontSize: 12.5 }} className="muted">{info?.pending ? "⏳ Načítám z ochrany, trvá asi půl minuty…" : info?.fetched_at ? `Historie a nastavení načteny ${dt(info.fetched_at)}` : "Historie a nastavení ještě nebyly načteny"}</span>
          <button className="btn primary" disabled={!!info?.pending} onClick={refresh}>⟳ Načíst z ochrany</button>
        </div>
        {msg && <div style={{ margin: "0 0 10px", fontSize: 13 }}>{msg}</div>}
        {info?.error && <div className="error" style={{ margin: "0 0 10px" }}>Poslední načtení selhalo: {info.error}</div>}
        {tab === "stav" && <Stav m={latest} params={data?.params} />}
        {tab === "historie" && <Historie data={data} />}
        {tab === "nastaveni" && <Nastaveni moduleId={moduleId} info={info} onDone={(m) => { setMsg(m); setInfo((i) => ({ ...(i || {}), write_pending: true })); }} />}
      </div>
      </div>
    </>, document.body);
}
