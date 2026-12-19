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

/**
 * id -> user summary, to embed names and avatars in responses.
 * Lenient: if Identity is down the response still works, with `name: null` (`unavailable: true`).
 */
export async function resolveUsers(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map();
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    try {
      const { body } = await internalGet(config.IDENTITY_SERVICE_URL, `/internal/users?ids=${chunk.join(',')}`, 'identity');
      const found = new Map((body?.data ?? []).map((u) => [u.id, u]));
      for (const id of chunk) map.set(id, found.get(id) ?? deletedUser(id));
    } catch {
      for (const id of chunk) map.set(id, unavailableUser(id));
    }
  }
  return map;
}
