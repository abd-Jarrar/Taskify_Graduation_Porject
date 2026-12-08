import { query } from '../db/pool.js';

/** Numbers for the admin dashboard: projects and memberships. */
export async function projectStats() {
  const [{ rows: p }, { rows: m }, { rows: top }] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS last30
           FROM projects`),
    query('SELECT COUNT(*)::int AS total FROM project_members'),
    query(`SELECT p.id, p.key, p.name, COUNT(m.user_id)::int AS members
           FROM projects p LEFT JOIN project_members m ON m.project_id = p.id
           GROUP BY p.id ORDER BY members DESC, p.created_at ASC LIMIT 5`),
  ]);
  return {
    projects: p[0].total,
    newLast30Days: p[0].last30,
    memberships: m[0].total,
    averageMembers: p[0].total ? Math.round((m[0].total / p[0].total) * 10) / 10 : 0,
    largest: top,
  };
}
