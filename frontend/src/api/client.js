/*
 * The only place that talks to the backend. Everything goes through the API Gateway under /api.
 * - Sends the access token; on a 401 it refreshes the tokens once (single-flight) and retries the request.
 * - If the refresh fails the user is signed out (see setAuthLostHandler).
 *
 * Tokens live in localStorage. That is simple and survives reloads, but any script injected into the page
 * could read them, so keep the app free of untrusted HTML (React escapes everything by default).
 */
const BASE = (import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '');
const KEY = 'mj.tokens';

export const tokenStore = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(KEY));
    } catch {
      return null;
    }
  },
  set(tokens) {
    localStorage.setItem(KEY, JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }));
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let authLostHandler = () => {};
export const setAuthLostHandler = (fn) => {
  authLostHandler = fn;
};

export function queryString(query) {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

let refreshing = null;
function refreshTokens() {
  if (refreshing) return refreshing;
  const stored = tokenStore.get();
  if (!stored?.refreshToken) return Promise.resolve(false);
  refreshing = (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: stored.refreshToken }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      tokenStore.set(data.tokens);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api(method, path, { body, query, auth = true } = {}) {
  const url = `${BASE}${path}${queryString(query)}`;
  const send = () => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const t = auth ? tokenStore.get() : null;
    if (t?.accessToken) headers.Authorization = `Bearer ${t.accessToken}`;
    return fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  };

  let res;
  try {
    res = await send();
    if (res.status === 401 && auth && tokenStore.get()?.refreshToken) {
      if (await refreshTokens()) {
        res = await send();
      } else {
        tokenStore.clear();
        authLostHandler();
      }
    }
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
  }

  if (res.status === 204) return null;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code || 'HTTP_ERROR', e?.message || `Request failed (${res.status})`, e?.details);
  }
  return json;
}

export const get = (path, query) => api('GET', path, { query });
export const post = (path, body, opts) => api('POST', path, { body: body ?? {}, ...opts });
export const patch = (path, body) => api('PATCH', path, { body });
export const put = (path, body) => api('PUT', path, { body });
export const del = (path, query) => api('DELETE', path, { query });
