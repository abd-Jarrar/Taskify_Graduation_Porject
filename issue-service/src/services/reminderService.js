import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { reminderEvent, todayIn } from '../domain/reminderRules.js';
import { publish } from '../events/publisher.js';
import { logger } from '../logger.js';

const BATCH = 200;
// At the first start after an upgrade the Notification Service must have subscribed to the new events,
// or RabbitMQ would drop them.
const FIRST_CHECK_MS = 30_000;

/**
 * Finds open, assigned issues that are due tomorrow or overdue and were not reminded yet, records them in
 * issue_reminders and publishes one event for each. Record and event are saved in one transaction, and the
 * primary key of issue_reminders lets only one of two running copies of this service send a reminder.
 */
export async function sendDueReminders(today = todayIn(config.REMINDER_TIME_ZONE)) {
  let sent = 0;
  for (;;) {
    const client = await pool.connect();
    let rows;
    try {
      await client.query('BEGIN');
      ({ rows } = await client.query(
        `WITH due AS (
           SELECT i.id, i.key, i.project_id, i.assignee_id, i.due_date, k.kind
           FROM issues i
           CROSS JOIN LATERAL (SELECT CASE WHEN i.due_date < $1::date THEN 'OVERDUE' ELSE 'DUE_TOMORROW' END AS kind) k
           WHERE i.status_category <> 'DONE' AND i.assignee_id IS NOT NULL
             AND (i.due_date < $1::date OR i.due_date = $1::date + 1)
             AND NOT EXISTS (SELECT 1 FROM issue_reminders r
                             WHERE r.issue_id = i.id AND r.user_id = i.assignee_id AND r.kind = k.kind AND r.due_date = i.due_date)
           ORDER BY i.due_date DESC LIMIT ${BATCH}
         ), saved AS (
           INSERT INTO issue_reminders (issue_id, user_id, kind, due_date)
           SELECT id, assignee_id, kind, due_date FROM due
           ON CONFLICT DO NOTHING RETURNING issue_id
         )
         SELECT due.* FROM due JOIN saved ON saved.issue_id = due.id`,
        [today],
      ));
      for (const r of rows) {
        const { event, payload } = reminderEvent(r);
        await publish(event, payload, client);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    sent += rows.length;
    if (rows.length < BATCH) return sent;
  }
}

let timer = null;
let running = false;

/** Checks shortly after the start and then every REMINDER_INTERVAL_MINUTES. */
export function startReminders() {
  if (running) return;
  if (!config.REMINDERS_ENABLED) {
    logger.info('due date reminders are off', { reason: 'REMINDERS_ENABLED=false' });
    return;
  }
  running = true;
  const tick = async () => {
    try {
      const sent = await sendDueReminders();
      if (sent) logger.info('due date reminders sent', { sent });
    } catch (err) {
      logger.error('due date reminders failed', { error: err.message });
    }
    if (running) timer = setTimeout(tick, config.REMINDER_INTERVAL_MINUTES * 60_000);
  };
  timer = setTimeout(tick, FIRST_CHECK_MS);
  logger.info('due date reminders started', { everyMinutes: config.REMINDER_INTERVAL_MINUTES, timeZone: config.REMINDER_TIME_ZONE });
}

export function stopReminders() {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
}
