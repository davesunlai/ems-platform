import { useState } from "react";
import { api, setToken } from "../api";
import { useAuth } from "../auth";

export default function ChangePassword() {
  const [oldp, setOldp] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { logout } = useAuth();
  const logoutAll = async () => {
    if (!window.confirm("Odhlásit tento účet na všech zařízeních včetně tohoto?")) return;
    try { await api.logoutAll(); logout(); } catch (e) { setErr(e.message || "Nepodařilo se"); }
  };

  const submit = async () => {
    setErr(""); setMsg("");
    if (p1.length < 6) return setErr("Nové heslo musí mít aspoň 6 znaků");
    if (p1 !== p2) return setErr("Nová hesla se neshodují");
    setBusy(true);
    try { const r = await api.changePassword(oldp, p1); if (r?.access_token) setToken(r.access_token);
      setMsg("Heslo změněno. Ostatní zařízení byla odhlášena, tady zůstáváš přihlášený."); setOldp(""); setP1(""); setP2(""); }
    catch (e) { setErr(e.message || "Změna selhala"); }
    finally { setBusy(false); }
  };

  return (
    <main>
      <div className="panel" style={{ maxWidth: 460 }}>
        <h3>Změna hesla</h3>
        <div className="field"><label>Současné heslo</label>
          <input type="password" value={oldp} onChange={(e) => setOldp(e.target.value)} /></div>
        <div className="field"><label>Nové heslo</label>
          <input type="password" value={p1} onChange={(e) => setP1(e.target.value)} /></div>
        <div className="field"><label>Nové heslo znovu</label>
          <input type="password" value={p2} onChange={(e) => setP2(e.target.value)} /></div>
        <button className="btn primary" disabled={busy} onClick={submit}>Změnit heslo</button>
        {msg && <p style={{ color: "var(--green)", marginTop: 10 }}>{msg}</p>}
        {err && <p className="error">{err}</p>}
      </div>
      <div className="panel" style={{ maxWidth: 460, marginTop: 18 }}>
        <h3>Přihlášená zařízení</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: -4 }}>Přihlášení zůstává platné, dokud se neodhlásíš. Když ztratíš telefon nebo počítač, odhlas tady všechna zařízení najednou. Totéž udělá změna hesla.</p>
        <button className="btn" onClick={logoutAll}>Odhlásit všechna zařízení</button>
      </div>
    </main>
  );
}
