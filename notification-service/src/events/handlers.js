import { randomUUID } from 'node:crypto';
import { pool } from '../db/pool.js';
import { HANDLED_EVENTS, notificationsFor } from '../domain/rules.js';

/*
 * Reactions to events from other services. A broker delivers at least once, so each event id is
 * recorded in processed_events in the same transaction as the notifications it produced:
 * a second delivery finds the id and does nothing.
 * The RabbitMQ consumer (src/server.js) and POST /internal/events both call dispatch().
 */
export async function dispatch(event, payload, eventId = randomUUID()) {
  if (!HANDLED_EVENTS.includes(event)) return { ignored: true };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const first = await client.query(
      'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING',
      [eventId],
    );
    if (first.rowCount === 0) {
      await client.query('COMMIT');
      return { duplicate: true };
    }

    let result;
    if (event === 'project.deleted') {
      if (!payload.projectId) throw new Error('project.deleted needs projectId');
      const r = await client.query('DELETE FROM notifications WHERE project_id = $1', [payload.projectId]);
      result = { deleted: r.rowCount };
    } else if (event === 'user.deleted') {
      if (!payload.userId) throw new Error('user.deleted needs userId');
      const r = await client.query('DELETE FROM notifications WHERE user_id = $1', [payload.userId]);
      result = { deleted: r.rowCount };
    } else {
      const items = notificationsFor(event, payload);
      for (const n of items) {
        await client.query(
          'INSERT INTO notifications (user_id, type, project_id, message, data) VALUES ($1, $2, $3, $4, $5)',
          [n.userId, n.type, n.projectId, n.message, JSON.stringify(n.data)],
        );
      }
      result = { created: items.length };
    }
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
