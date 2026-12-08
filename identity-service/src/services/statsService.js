import { query } from '../db/pool.js';
import { lastDays } from '../domain/statsSeries.js';

/** Numbers for the admin dashboard: accounts and sign-ups. */
export async function userStats() {
  const [{ rows: t }, { rows: perDay }] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE is_active)::int AS active,
                  COUNT(*) FILTER (WHERE NOT is_active)::int AS inactive,
                  COUNT(*) FILTER (WHERE global_role = 'ADMIN')::int AS admins,
                  COUNT(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS last7
           FROM users`),
    query(`SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
           FROM users WHERE created_at >= now() - interval '15 days' GROUP BY 1`),
  ]);
  return {
    total: t[0].total,
    active: t[0].active,
    inactive: t[0].inactive,
    admins: t[0].admins,
    newLast7Days: t[0].last7,
    registrationsPerDay: lastDays(perDay, 14),
  };
}
