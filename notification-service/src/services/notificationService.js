import { query } from '../db/pool.js';
import { notFound } from '../utils/errors.js';

const toNotification = (r) => ({
  id: r.id,
  type: r.type,
  message: r.message,
  projectId: r.project_id,
  data: r.data,
  isRead: r.read_at !== null,
  readAt: r.read_at,
  createdAt: r.created_at,
});

export async function unreadCount(userId) {
  const { rows } = await query('SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [userId]);
  return rows[0].n;
}

export async function listNotifications(userId, { unread, page, pageSize }) {
  const where = unread ? 'user_id = $1 AND read_at IS NULL' : 'user_id = $1';
  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM notifications WHERE ${where}`, [userId]);
  const { rows } = await query(
    `SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return {
    data: rows.map(toNotification),
    unreadCount: await unreadCount(userId),
    pagination: { page, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

/** Marking an already-read notification again is fine (idempotent). Someone else's id looks like "not found". */
export async function markRead(userId, id) {
  const { rows } = await query(
    `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, userId],
  );
  if (!rows[0]) throw notFound('NOTIFICATION_NOT_FOUND', 'Notification not found');
  return { notification: toNotification(rows[0]), unreadCount: await unreadCount(userId) };
}

export async function markAllRead(userId) {
  const { rowCount } = await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
  return { updated: rowCount, unreadCount: 0 };
}

export async function deleteNotification(userId, id) {
  const { rowCount } = await query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!rowCount) throw notFound('NOTIFICATION_NOT_FOUND', 'Notification not found');
}
