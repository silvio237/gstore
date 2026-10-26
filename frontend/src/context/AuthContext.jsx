import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, refreshSession, tokens } from "../lib/api";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = checking, false = guest

  const checkAuth = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data);
    } catch {
      try {
        await refreshSession();
        const { data } = await api.get("/auth/me");
        setUser(data);
      } catch {
        tokens.clear();
        setUser(false);
      }
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => refreshSession().catch(() => {}), 10 * 60 * 1000);
    return () => clearInterval(t);
  }, [user]);

  const logout = async () => {
    await api.post("/auth/logout").catch(() => {});
    tokens.clear();
    setUser(false);
  };

  const isPro = !!user && user.pro_status === "approved";
  const isAdmin = !!user && user.role === "admin";

  return <AuthCtx.Provider value={{ user, setUser, checkAuth, logout, isPro, isAdmin }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
