/*
 * Event delivery WITHOUT RabbitMQ. When RABBITMQ_URL is not set, the outbox relay (publisher.js) hands each
 * event straight to POST /internal/events of the services that consume it, so nothing is only logged.
 * Same guarantee as the broker: at least once and in order, so consumers stay idempotent.
 *
 * targets: [{ name, url, events: [...], optional? }]
 *   optional: the event is not held back when this service is not running (notifications)
 */
const MAX_ATTEMPTS = 5; // answers with an error, like a message that ends in the dead-letter queue

export function httpSender({ targets, apiKey, log, timeoutMs = 5000, fetchFn = fetch }) {
  const attempts = new Map(); // `${event id}:${service}` -> failed attempts

  async function deliver(target, row) {
    const id = `${row.event_id}:${target.name}`;
    let res;
    try {
      res = await fetchFn(`${target.url}/internal/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-api-key': apiKey },
        body: JSON.stringify({
          id: row.event_id, event: row.event, payload: row.payload, occurredAt: new Date(row.created_at).toISOString(),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (!target.optional) throw new Error(`${target.name} is not reachable: ${err.message}`);
      log.warn('event not delivered, service is not reachable', { event: row.event, service: target.name });
      return;
    }
    if (res.ok) {
      attempts.delete(id);
      return;
    }
    const n = (attempts.get(id) ?? 0) + 1;
    if (n < MAX_ATTEMPTS) {
      attempts.set(id, n);
      throw new Error(`${target.name} answered ${res.status}`);
    }
    attempts.delete(id);
    log.error('event dropped after repeated failures', { event: row.event, id: row.event_id, service: target.name, status: res.status });
  }

  /** Resolves once every consumer has the event; throws when the relay must try this event again later. */
  return async (row) => {
    for (const target of targets) if (target.events.includes(row.event)) await deliver(target, row);
  };
}
