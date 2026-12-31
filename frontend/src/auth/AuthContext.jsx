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

  const [startError, setStartError] = useState(null); // signed in, but the server did not answer
  const [attempt, setAttempt] = useState(0);

  // On first load: if tokens exist, find out who they belong to (the client refreshes them if needed).
  useEffect(() => {
    if (!tokenStore.get()) return;
    let alive = true;
    get('/users/me')
      .then((u) => alive && setUser(u))
      .catch((err) => {
        if (!alive) return;
        if ([401, 403, 404].includes(err.status)) tokenStore.clear();
        else setStartError(err);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retryStart = useCallback(() => {
    setStartError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await post('/auth/login', { email, password }, { auth: false });
    tokenStore.set(data.tokens);
    setStartError(null);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const data = await post('/auth/register', { name, email, password }, { auth: false });
    tokenStore.set(data.tokens);
    setStartError(null);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const t = tokenStore.get();
    tokenStore.clear();
    setUser(null);
    if (t?.refreshToken) post('/auth/logout', { refreshToken: t.refreshToken }, { auth: false }).catch(() => {});
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, startError, retryStart, login, register, logout }), [user, loading, startError, retryStart, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
