/*
 * THE routing table of the whole system.
 * Clients call  /api/<path>  and the gateway forwards  /<path>  to the owning service.
 * Order matters: the first matching rule wins, so specific rules come before general ones.
 *
 *   public: no token needed
 *   roles : global roles allowed (checked here AND again inside the service)
 *   name  : used for logging and for rate-limit groups
 */
export const RULES = [
  // Identity Service
  { name: 'auth', pattern: /^\/auth\/(register|login|refresh|logout)\/?$/, service: 'identity', public: true },
  { name: 'settings', pattern: /^\/settings\/?$/, service: 'identity', public: true }, // read-only there; changes go through /admin/settings
  { name: 'users', pattern: /^\/users(\/|$)/, service: 'identity' },
  // Admin dashboard numbers come from three services (these come before the general /admin rule)
  { name: 'admin-stats-projects', pattern: /^\/admin\/stats\/projects\/?$/, service: 'project', roles: ['ADMIN'] },
  { name: 'admin-stats-issues', pattern: /^\/admin\/stats\/issues\/?$/, service: 'issue', roles: ['ADMIN'] },
  { name: 'admin', pattern: /^\/admin(\/|$)/, service: 'identity', roles: ['ADMIN'] },

  // Issue Service (must come BEFORE the generic /projects rule)
  { name: 'project-issues', pattern: /^\/projects\/[^/]+\/issues(\/|$)/, service: 'issue' },
  { name: 'project-sprints', pattern: /^\/projects\/[^/]+\/(sprints|dashboard|activity|workload|reports)(\/|$)/, service: 'issue' },

  // Project Service (projects, members, issue types)
  { name: 'projects', pattern: /^\/projects(\/|$)/, service: 'project' },

  // Issue Service (by id/key, subtasks, ...)
  { name: 'issues', pattern: /^\/issues(\/|$)/, service: 'issue' },

  // Notification Service
  { name: 'notifications', pattern: /^\/notifications(\/|$)/, service: 'notification' },
];

export function matchRoute(path) {
  return RULES.find((r) => r.pattern.test(path)) ?? null;
}

/**
 * Rejects path-traversal tricks (/users/../admin, %2e%2e, backslashes, double slashes)
 * so nothing can reach a service under a path the table did not approve.
 */
export function isSafePath(rawPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  if (decoded.includes('\\') || decoded.includes('\0')) return false;
  if (decoded.includes('//')) return false;
  if (decoded.split('/').some((seg) => seg === '..' || seg === '.')) return false;
  return true;
}
