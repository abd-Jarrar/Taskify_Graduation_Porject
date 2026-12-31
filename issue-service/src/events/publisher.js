import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { logger } from '../logger.js';
import { brokerEnabled, sendToBroker } from './broker.js';
import { drainOutbox } from './core.js';
import { httpSender } from './http.js';

/**
 * Domain event publisher (transactional outbox).
 *
 * publish(event, payload, db) writes the event into this service's own "outbox" table. Pass the
 * transaction client as `db` so the event is saved in the SAME transaction as the data change:
 * either both happen or neither does, so an event can never be lost or announce a rolled-back change.
 * A background relay then sends outbox rows to RabbitMQ and marks them as sent.
 *
 * Without RABBITMQ_URL the relay delivers the same rows straight to the consuming services (./http.js).
 *
 * Events emitted by this service (payloads carry ids only, never emails or names):
 *   - issue.assigned       { issueKey, projectId, assigneeId, assignedBy }
 *   - issue.status_changed { issueKey, projectId, from, to, changedBy, reporterId, assigneeId }
 *   - issue.due_tomorrow   { issueKey, projectId, assigneeId, dueDate }   (services/reminderService.js)
 *   - issue.overdue        { issueKey, projectId, assigneeId, dueDate }
 */

// Who gets which event when there is no broker (with one, each consumer binds its own queue).
const sendOverHttp = httpSender({
  apiKey: config.INTERNAL_API_KEY,
  log: logger,
  targets: [
    {
      name: 'notification', url: config.NOTIFICATION_SERVICE_URL, optional: true,
      events: ['issue.assigned', 'issue.status_changed', 'issue.due_tomorrow', 'issue.overdue', 'comment.created', 'comment.mention_added'],
    },
  ],
});
const send = brokerEnabled ? sendToBroker : sendOverHttp;

export async function publish(event, payload, db = pool) {
  await db.query('INSERT INTO outbox (event, payload) VALUES ($1, $2)', [event, JSON.stringify(payload)]);
}

let timer = null;
let running = false;

/** Starts the loop that sends the outbox rows. */
export function startOutboxRelay({ intervalMs = 1000, retentionDays = 7 } = {}) {
  if (timer) return;
  running = true;
  let failures = 0;
  let lastPurge = 0;

  const tick = async () => {
    if (!running) return;
    let delay = intervalMs;
    try {
      const { sent, remaining, failure } = await drainOutbox({ pool, send });
      if (failure) {
        failures += 1;
        delay = Math.min(30000, intervalMs * 2 ** Math.min(failures, 5));
        if (failures === 1 || failures % 10 === 0) logger.warn('outbox relay cannot deliver events', { error: failure.message, pending: remaining });
      } else {
        failures = 0;
        if (remaining === 0 && sent > 0) delay = 0; // maybe more waiting; check again right away
      }
      if (Date.now() - lastPurge > 3600_000) {
        lastPurge = Date.now();
        await pool.query(`DELETE FROM outbox WHERE published_at IS NOT NULL AND published_at < now() - ($1 || ' days')::interval`, [String(retentionDays)]);
      }
    } catch (err) {
      failures += 1;
      delay = Math.min(30000, intervalMs * 2 ** Math.min(failures, 5));
      logger.error('outbox relay error', { error: err.message });
    }
    if (running) timer = setTimeout(tick, delay);
  };
  timer = setTimeout(tick, 0);
  logger.info('outbox relay started', { via: brokerEnabled ? 'rabbitmq' : 'http' });
}

export function stopOutboxRelay() {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
}
