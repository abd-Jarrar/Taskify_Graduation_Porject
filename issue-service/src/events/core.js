/*
 * Pure logic of the event plumbing (no imports, so it is unit-tested without a broker or a database).
 *
 * Delivery guarantee: AT LEAST ONCE. An event may be delivered twice (for example when the process
 * dies after the broker confirmed a message but before the outbox row was marked as sent), so every
 * consumer must be idempotent.
 */

/**
 * Sends a batch of unsent outbox rows, oldest first. Rows are locked with SKIP LOCKED so two
 * instances of the same service never send the same row at once. Progress is committed even if a
 * later row fails, so a broker outage never re-sends rows that were already confirmed.
 * `send(row)` must resolve only once the broker confirmed the message.
 */
export async function drainOutbox({ pool, send, batchSize = 50 }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, event_id, event, payload, created_at FROM outbox
       WHERE published_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`,
      [batchSize],
    );
    let sent = 0;
    let failure = null;
    for (const row of rows) {
      try {
        await send(row);
      } catch (err) {
        failure = err;
        break;
      }
      await client.query('UPDATE outbox SET published_at = now() WHERE id = $1', [row.id]);
      sent += 1;
    }
    await client.query('COMMIT');
    return { sent, remaining: rows.length - sent, failure };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** The message body that goes on the wire. */
export function toEnvelope(row) {
  return {
    id: row.event_id,
    event: row.event,
    payload: row.payload,
    occurredAt: new Date(row.created_at).toISOString(),
  };
}

/**
 * Handles one delivered message. Success: ack. A handler error: one immediate retry, then the
 * message goes to the dead-letter queue (so one poisoned message never blocks the queue).
 * A malformed body goes straight to the dead-letter queue.
 */
export async function handleDelivery({ channel, msg, handle, log }) {
  let envelope;
  try {
    envelope = JSON.parse(msg.content.toString('utf8'));
    if (!envelope || typeof envelope.event !== 'string' || typeof envelope.payload !== 'object' || envelope.payload === null) {
      throw new Error('missing event or payload');
    }
  } catch (err) {
    log.error('malformed event message, dead-lettered', { error: err.message });
    channel.nack(msg, false, false);
    return 'dead';
  }
  try {
    await handle(envelope);
    channel.ack(msg);
    return 'acked';
  } catch (err) {
    const retried = Boolean(msg.fields?.redelivered);
    log.error('event handler failed', { event: envelope.event, id: envelope.id, error: err.message, willRetry: !retried });
    channel.nack(msg, false, !retried);
    return retried ? 'dead' : 'retry';
  }
}
