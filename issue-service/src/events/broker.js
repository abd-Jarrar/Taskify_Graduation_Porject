import { config } from '../config.js';
import { logger } from '../logger.js';
import { handleDelivery, toEnvelope } from './core.js';

/*
 * RabbitMQ plumbing. Everything here is optional: when RABBITMQ_URL is not set the service runs
 * exactly as before (events are only logged and no consumer starts).
 *
 * Topology: one durable topic exchange "mini-jira.events"; the routing key is the event name
 * (for example "member.removed"). Each consuming service owns one durable queue bound to the
 * events it cares about, plus a dead-letter queue "<queue>.dead" for messages that keep failing.
 */
export const EXCHANGE = 'mini-jira.events';
const DEAD_EXCHANGE = 'mini-jira.events.dead';

export const brokerEnabled = Boolean(config.RABBITMQ_URL);

let connPromise = null;
let publishChannel = null;
let closing = false;

export async function getConnection() {
  if (connPromise) return connPromise;
  connPromise = (async () => {
    const { default: amqp } = await import('amqplib');
    const conn = await amqp.connect(config.RABBITMQ_URL);
    conn.on('error', (err) => logger.warn('broker connection error', { error: err.message }));
    conn.on('close', () => {
      if (!closing) logger.warn('broker connection closed');
      connPromise = null;
      publishChannel = null;
    });
    return conn;
  })().catch((err) => {
    connPromise = null;
    throw err;
  });
  return connPromise;
}

async function getPublishChannel() {
  if (publishChannel) return publishChannel;
  const conn = await getConnection();
  const ch = await conn.createConfirmChannel();
  ch.on('error', (err) => logger.warn('broker channel error', { error: err.message }));
  ch.on('close', () => {
    if (publishChannel === ch) publishChannel = null;
  });
  await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
  publishChannel = ch;
  return ch;
}

/** Publishes one outbox row and resolves only after the broker confirmed it. */
export async function sendToBroker(row) {
  const ch = await getPublishChannel();
  const body = Buffer.from(JSON.stringify(toEnvelope(row)));
  await new Promise((resolve, reject) => {
    ch.publish(
      EXCHANGE,
      row.event,
      body,
      { persistent: true, contentType: 'application/json', messageId: row.event_id, type: row.event },
      (err) => (err ? reject(err) : resolve()),
    );
  });
}

/**
 * Starts consuming `queue` for the given routing keys; reconnects by itself.
 * `prefetch`: how many messages are handled at the same time; 1 keeps them strictly in order.
 * `handle(envelope)` must be idempotent and must throw on failure.
 * Returns { stop() }.
 */
export function startConsumer({ queue, bindings, handle, prefetch = 10 }) {
  let stopped = false;
  let current = null;

  const run = async () => {
    while (!stopped) {
      try {
        const conn = await getConnection();
        const ch = await conn.createChannel();
        current = ch;
        await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
        await ch.assertExchange(DEAD_EXCHANGE, 'direct', { durable: true });
        await ch.assertQueue(`${queue}.dead`, { durable: true });
        await ch.bindQueue(`${queue}.dead`, DEAD_EXCHANGE, queue);
        await ch.assertQueue(queue, {
          durable: true,
          arguments: { 'x-dead-letter-exchange': DEAD_EXCHANGE, 'x-dead-letter-routing-key': queue },
        });
        for (const key of bindings) await ch.bindQueue(queue, EXCHANGE, key);
        await ch.prefetch(prefetch);
        await ch.consume(queue, (msg) => {
          if (msg) handleDelivery({ channel: ch, msg, handle, log: logger }).catch((e) => logger.error('delivery crashed', { error: e.message }));
        });
        logger.info('event consumer started', { queue, bindings });
        await new Promise((resolve) => {
          ch.once('close', resolve);
          conn.once('close', resolve);
        });
      } catch (err) {
        if (!stopped) logger.warn('event consumer failed, retrying in 5s', { error: err.message });
      }
      if (!stopped) await new Promise((r) => setTimeout(r, 5000));
    }
  };
  run();

  return {
    stop: async () => {
      stopped = true;
      await current?.close().catch(() => {});
    },
  };
}

export async function closeBroker() {
  closing = true;
  try {
    const conn = connPromise ? await connPromise : null;
    await publishChannel?.close().catch(() => {});
    await conn?.close().catch(() => {});
  } catch {
    // already gone
  }
}
