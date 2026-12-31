import { config } from '../config.js';
import { DEFAULT_MAX_SPRINT_DAYS } from '../domain/sprintRules.js';
import { internalGet } from './serviceHttp.js';

const deletedUser = (id) => ({ id, name: 'Deleted user', email: null, avatarUrl: null, isActive: false, deleted: true });
const unavailableUser = (id) => ({ id, name: null, email: null, avatarUrl: null, isActive: null, unavailable: true });

let lastMaxSprintDays = DEFAULT_MAX_SPRINT_DAYS;

/**
 * The admin's sprint length limit. Read fresh each time (sprints are rarely created), so a change applies at once.
 * Lenient: if Identity is down the last known value is used, so planning still works.
 */
export async function getMaxSprintDays() {
  try {
    const { body } = await internalGet(config.IDENTITY_SERVICE_URL, '/internal/settings', 'identity');
    if (Number.isInteger(body?.maxSprintDays)) lastMaxSprintDays = body.maxSprintDays;
  } catch {
    /* already logged by internalGet */
  }
  return lastMaxSprintDays;
}

// Names and avatars are asked for on almost every request, so found users are kept for a few seconds.
const USER_TTL_MS = 10 * 1000;
const MAX_USERS = 5000;
const userCache = new Map(); // id -> { user, expires }

export const forgetUser = (id) => userCache.delete(id);

/**
 * id -> user summary, to embed names and avatars in responses.
 * Lenient: if Identity is down the response still works, with `name: null` (`unavailable: true`).
 * `fresh` skips the short cache, for decisions that must be exact.
 */
export async function resolveUsers(ids, { fresh = false } = {}) {
  const map = new Map();
  const missing = [];
  const now = Date.now();
  for (const id of new Set(ids.filter(Boolean))) {
    const hit = fresh ? null : userCache.get(id);
    if (hit && hit.expires > now) map.set(id, hit.user);
    else missing.push(id);
  }
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    try {
      const { body } = await internalGet(config.IDENTITY_SERVICE_URL, `/internal/users?ids=${chunk.join(',')}`, 'identity');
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
