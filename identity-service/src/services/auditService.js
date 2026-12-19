import { query } from '../db/pool.js';

export const AUDIT_ACTIONS = [
  'USER_CREATED',
  'ROLE_CHANGED',
  'USER_DEACTIVATED',
  'USER_ACTIVATED',
  'PASSWORD_RESET',
  'USER_DELETED',
  'SETTINGS_UPDATED',
];

/**
 * Records one admin action. Pass the transaction's client as `db` so the log entry
 * is committed or rolled back together with the change it describes.
 * actor / target: { id, email }.
 */
export async function recordAudit(db, { actor, action, target = null, details = {} }) {
  await db.query(
    `INSERT INTO admin_audit_log (actor_id, actor_email, action, target_id, target_email, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actor.id, actor.email, action, target?.id ?? null, target?.email ?? null, JSON.stringify(details)],
  );
}

const toEntry = (r) => ({
  id: Number(r.id),
  action: r.action,
  actor: { id: r.actor_id, email: r.actor_email },
  target: r.target_id || r.target_email ? { id: r.target_id, email: r.target_email } : null,
  details: r.details,
  createdAt: r.created_at,
});

export async function listAudit({ page, pageSize, action, actorId }) {
  const where = [];
  const params = [];
  if (action) {
    params.push(action);
    where.push(`action = $${params.length}`);
  }
  if (actorId) {
    params.push(actorId);
    where.push(`actor_id = $${params.length}`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM admin_audit_log ${clause}`, params);
  const { rows } = await query(
    `SELECT * FROM admin_audit_log ${clause}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  return {
    data: rows.map(toEntry),
    pagination: { page, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

