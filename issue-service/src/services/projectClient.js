import { config } from '../config.js';
import { notFound } from '../utils/errors.js';
import { internalGet } from './serviceHttp.js';

/*
 * Asks the Project Service (the owner of membership, roles and issue types).
 *  - getMembership: { projectId, projectKey, isMember, role }. Only POSITIVE answers are cached
 *    (MEMBERSHIP_CACHE_TTL_SECONDS), so a user who was just added never waits, and a removal or role change
 *    reaches this service within the TTL. Callers that must be exact pass { fresh: true }.
 *  - getIssueTypes: a project's issue types never change after creation, so they are cached for an hour.
 */
const MAX_ENTRIES = 5000;
const membershipCache = new Map(); // `${projectId}:${userId}` -> { value, expires }
const typesCache = new Map(); // projectId -> { types, expires }

const projectNotFound = () => notFound('PROJECT_NOT_FOUND', 'Project not found');

export async function getMembership(projectId, userId, { fresh = false } = {}) {
  const ttl = config.MEMBERSHIP_CACHE_TTL_SECONDS * 1000;
  const cacheKey = `${projectId}:${userId}`;
  if (!fresh && ttl > 0) {
    const hit = membershipCache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return hit.value;
  }

  const { body } = await internalGet(config.PROJECT_SERVICE_URL, `/internal/projects/${projectId}/members/${userId}`, 'project');
  if (!body) throw projectNotFound();

  if (body.isMember && ttl > 0) {
    if (membershipCache.size >= MAX_ENTRIES) membershipCache.clear();
    membershipCache.set(cacheKey, { value: body, expires: Date.now() + ttl });
  } else {
    membershipCache.delete(cacheKey);
  }
  return body;
}

export async function getIssueTypes(projectId) {
  const hit = typesCache.get(projectId);
  if (hit && hit.expires > Date.now()) return hit.types;

  const { body } = await internalGet(config.PROJECT_SERVICE_URL, `/internal/projects/${projectId}/issue-types`, 'project');
  if (!body) throw projectNotFound();

  if (typesCache.size >= 500) typesCache.clear();
  typesCache.set(projectId, { types: body.data, expires: Date.now() + 60 * 60 * 1000 });
  return body.data;
}

export const forgetProject = (projectId) => typesCache.delete(projectId);
