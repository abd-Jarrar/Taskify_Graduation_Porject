/*
 * The only place that talks to the backend. Everything goes through the API Gateway under /api.
 * - Sends the access token; on a 401 it refreshes the tokens once (single-flight) and retries the request.
 * - If the server refuses the refresh the user is signed out (see setAuthLostHandler).
 *
 * Tokens live in localStorage. That is simple and survives reloads, but any script injected into the page
 * could read them, so keep the app free of untrusted HTML (React escapes everything by default).
 */
import { toDayString } from '../lib/dates.js';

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

// Answers that mean the session is really over. Anything else (no network, 429, 5xx) keeps the user signed in.
const SESSION_OVER = [400, 401, 403];

async function fetchTokens(usedToken) {
  const stored = tokenStore.get();
  if (!stored?.refreshToken) return false;
  // Another tab refreshed while this one waited for the lock: its tokens are already stored.
  if (stored.accessToken !== usedToken) return true;
  const res = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: stored.refreshToken }),
  });
  if (SESSION_OVER.includes(res.status)) return false;
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.tokens) throw new ApiError(res.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? 'Cannot refresh the session');
  if (!tokenStore.get()) return false; // signed out meanwhile
  tokenStore.set(data.tokens);
  return true;
}

let refreshing = null;
/** One refresh at a time, in this tab and (Web Locks) in all tabs. True: new tokens are stored. False: signed out. */
function refreshTokens(usedToken) {
  if (!refreshing) {
    const run = () => fetchTokens(usedToken);
    const locks = globalThis.navigator?.locks;
    refreshing = (locks ? locks.request('mj.refresh', run) : run()).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function api(method, path, { body, query, auth = true, as = 'json' } = {}) {
  const url = `${BASE}${path}${queryString(query)}`;
  const isFile = typeof FormData !== 'undefined' && body instanceof FormData; // the browser sets its Content-Type
  let usedToken = null;
  const send = () => {
    const headers = { 'X-Client-Day': toDayString() }; // "today" for the person, so the server agrees on what is overdue
    if (body !== undefined && !isFile) headers['Content-Type'] = 'application/json';
    const t = auth ? tokenStore.get() : null;
    usedToken = t?.accessToken ?? null;
    if (t?.accessToken) headers.Authorization = `Bearer ${t.accessToken}`;
    return fetch(url, { method, headers, body: body === undefined || isFile ? body : JSON.stringify(body) });
  };

  let res;
  try {
    res = await send();
    if (res.status === 401 && auth && tokenStore.get()?.refreshToken) {
      if (await refreshTokens(usedToken)) {
        res = await send();
      } else {
        tokenStore.clear();
        authLostHandler();
      }
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
  }

  if (res.status === 204) return null;
  if (res.ok && as === 'blob') return res.blob();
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

/** Every page of a list endpoint in one array. */
export async function getAll(path, query) {
  const out = [];
  for (let page = 1; ; page += 1) {
    const { data, pagination } = await get(path, { ...query, page, pageSize: 100 });
    out.push(...data);
    if (page >= pagination.totalPages) return out;
  }
}

/** Fetches a file (a plain link could not send the access token) and hands it to the browser to save. */
export async function download(path, query, filename) {
  const url = URL.createObjectURL(await api('GET', path, { query, as: 'blob' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
