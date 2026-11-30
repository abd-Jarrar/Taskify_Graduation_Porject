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

/** @returns {Promise<Map<string, object>>} id -> user summary (placeholders for deleted / unavailable users) */
export async function resolveUsers(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map();
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    try {
      const body = await get(`/internal/users?ids=${chunk.join(',')}`);
      const found = new Map((body?.data ?? []).map((u) => [u.id, u]));
      for (const id of chunk) map.set(id, found.get(id) ?? deletedUser(id));
    } catch {
      for (const id of chunk) map.set(id, unavailableUser(id));
    }
  }
  return map;
}
