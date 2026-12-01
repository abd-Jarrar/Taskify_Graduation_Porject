import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post, setAuthLostHandler, tokenStore } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  // A failed token refresh anywhere in the app signs the user out.
  useEffect(() => {
    setAuthLostHandler(() => setUser(null));
  }, []);

  // On first load: if tokens exist, find out who they belong to (the client refreshes them if needed).
  useEffect(() => {
    if (!tokenStore.get()) return;
    let alive = true;
    get('/users/me')
      .then((u) => alive && setUser(u))
      .catch(() => {
        tokenStore.clear();
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await post('/auth/login', { email, password }, { auth: false });
    tokenStore.set(data.tokens);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const data = await post('/auth/register', { name, email, password }, { auth: false });
    tokenStore.set(data.tokens);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const t = tokenStore.get();
    tokenStore.clear();
    setUser(null);
    if (t?.refreshToken) post('/auth/logout', { refreshToken: t.refreshToken }, { auth: false }).catch(() => {});
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, login, register, logout }), [user, loading, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
