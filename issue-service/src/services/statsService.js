import { query } from '../db/pool.js';
import { lastDays } from '../domain/statsSeries.js';

/** Numbers for the admin dashboard: issues, sprints, comments, activity. */
export async function issueStats() {
  const [{ rows: status }, { rows: sprints }, { rows: c }, { rows: perDay }] = await Promise.all([
    query('SELECT status_category AS k, COUNT(*)::int AS n FROM issues GROUP BY status_category'),
    query('SELECT status AS k, COUNT(*)::int AS n FROM sprints GROUP BY status'),
    query(`SELECT (SELECT COUNT(*) FROM comments)::int AS comments,
                  (SELECT COUNT(*) FROM activity WHERE created_at >= now() - interval '7 days')::int AS activity7`),
    query(`SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
           FROM issues WHERE created_at >= now() - interval '15 days' GROUP BY 1`),
  ]);
  const count = (rows, keys) => Object.fromEntries(keys.map((k) => [k, rows.find((r) => r.k === k)?.n ?? 0]));
  // Every project has its own statuses, so across projects only the category (To do / In progress / Done) compares.
  const byCategory = count(status, ['TODO', 'IN_PROGRESS', 'DONE']);
  return {
    issues: Object.values(byCategory).reduce((a, b) => a + b, 0),
    byCategory,
    sprints: count(sprints, ['PLANNED', 'ACTIVE', 'COMPLETED']),
    comments: c[0].comments,
    activityLast7Days: c[0].activity7,
    createdPerDay: lastDays(perDay, 14),
  };
}
