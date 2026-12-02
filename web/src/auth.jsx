import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { applyTheme } from "./theme";
import { api, getToken, setToken, clearToken, setUnauthorizedHandler } from "./api";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => { clearToken(); setUser(null); }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    if (!getToken()) { setLoading(false); return; }
    api.me().then((u) => { setUser(u); if (u) applyTheme(u.theme, u.theme_custom, u.theme_saved); }).catch(() => clearToken()).finally(() => setLoading(false));
  }, []);

  // v1.15.2: přihlášení drží, dokud se uživatel neodhlásí — token si web sám obnovuje (při otevření a pak po 12 h).
  // Chyba sítě nic nemaže; odhlásí jen skutečné odmítnutí serverem (401 řeší api.js).
  useEffect(() => {
    if (!user) return undefined;
    const renew = () => { if (getToken()) api.renewToken().then((r) => { if (r?.access_token) setToken(r.access_token); }).catch(() => {}); };
    renew();
    const t = setInterval(renew, 12 * 3600 * 1000);
    return () => clearInterval(t);
  }, [user?.username]);

  const login = async (username, password) => {
    const res = await api.login(username, password);
    setToken(res.access_token);
    setUser({ username, role: res.role, permissions: res.permissions, hidden: res.hidden || [] });
    // plný profil (motiv, rozhraní dashboardu podle role) hned po přihlášení — ne až po F5
    api.me().then((u) => { if (u) { setUser(u); applyTheme(u.theme, u.theme_custom, u.theme_saved); } }).catch(() => {});
  };
  const refreshUser = () => api.me().then((u) => { if (u) setUser(u); return u; }).catch(() => null);

  const has = (perm) => !!user && user.permissions.includes(perm);
  const vis = (key) => !user || !(user.hidden || []).includes(key);   // viditelnost prvku UI dle role

  return (
    <AuthCtx.Provider value={{ user, loading, login, logout, has, vis, refreshUser }}>
      {children}
    </AuthCtx.Provider>
  );
}
