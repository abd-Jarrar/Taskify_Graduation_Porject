import { config } from '../config.js';
import { logger } from '../logger.js';
import { AppError } from '../utils/errors.js';

/*
 * Calls the Identity Service's /internal API (service key, never through the gateway).
 *  - lookupByEmail: strict. Used when adding a member; failures stop the request (503).
 *  - resolveUsers:  lenient. Used to embed names/avatars in responses; failures never
 *    break the response, they only leave the name empty (`unavailable: true`).
 */
async function get(path) {
  let res;
  try {
    res = await fetch(`${config.IDENTITY_SERVICE_URL}${path}`, {
      headers: { 'x-internal-api-key': config.INTERNAL_API_KEY },
      signal: AbortSignal.timeout(config.IDENTITY_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error('identity unreachable', { error: err.message });
    throw new AppError(503, 'IDENTITY_UNAVAILABLE', 'The identity service is not reachable right now');
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    logger.error('identity error', { status: res.status });
    throw new AppError(502, 'IDENTITY_ERROR', 'The identity service returned an unexpected response');
  }
  return res.json();
}

/** @returns {Promise<{id,name,email,avatarUrl,isActive}|null>} null when no user has that email */
export const lookupByEmail = (email) => get(`/internal/users/lookup?email=${encodeURIComponent(email)}`);

const deletedUser = (id) => ({ id, name: 'Deleted user', email: null, avatarUrl: null, isActive: false, deleted: true });
const unavailableUser = (id) => ({ id, name: null, email: null, avatarUrl: null, isActive: null, unavailable: true });

// Names and avatars are asked for on almost every request, so found users are kept for a few seconds.
const USER_TTL_MS = 10 * 1000;
const MAX_USERS = 5000;
const userCache = new Map(); // id -> { user, expires }

export const forgetUser = (id) => userCache.delete(id);

/** @returns {Promise<Map<string, object>>} id -> user summary (placeholders for deleted / unavailable users) */
export async function resolveUsers(ids) {
  const map = new Map();
  const missing = [];
  const now = Date.now();
  for (const id of new Set(ids.filter(Boolean))) {
    const hit = userCache.get(id);
    if (hit && hit.expires > now) map.set(id, hit.user);
    else missing.push(id);
  }
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    try {
      const body = await get(`/internal/users?ids=${chunk.join(',')}`);
      const found = new Map((body?.data ?? []).map((u) => [u.id, u]));
      if (userCache.size > MAX_USERS) userCache.clear();
      for (const u of found.values()) userCache.set(u.id, { user: u, expires: Date.now() + USER_TTL_MS });
      for (const id of chunk) map.set(id, found.get(id) ?? deletedUser(id));
    } catch {
      for (const id of chunk) map.set(id, unavailableUser(id));
    }
  }
  return map;
}
