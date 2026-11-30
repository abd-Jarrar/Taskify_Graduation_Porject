import app from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { brokerEnabled, closeBroker, startConsumer } from './events/broker.js';
import { dispatch } from './events/handlers.js';
import { HANDLED_EVENTS } from './domain/rules.js';
import { logger } from './logger.js';

async function cleanup() {
  try {
    const old = await pool.query("DELETE FROM notifications WHERE created_at < now() - ($1 || ' days')::interval", [String(config.RETENTION_DAYS)]);
    const ids = await pool.query("DELETE FROM processed_events WHERE processed_at < now() - interval '14 days'");
    if (old.rowCount || ids.rowCount) logger.info('cleanup', { notifications: old.rowCount, processedEvents: ids.rowCount });
  } catch (err) {
    logger.error('cleanup failed', { error: err.message });
  }
}

async function main() {
  if (config.AUTO_MIGRATE) await runMigrations();

  const consumer = brokerEnabled
    ? startConsumer({
        queue: 'notification-service.events',
        bindings: HANDLED_EVENTS,
        handle: ({ id, event, payload }) => dispatch(event, payload, id),
      })
    : null;
  if (!brokerEnabled) logger.warn('RABBITMQ_URL is not set: no events will be received, so no notifications will be created');

  cleanup();
  const timer = setInterval(cleanup, 3600_000);
  timer.unref();

  const server = app.listen(config.PORT, () =>
    logger.info('notification-service listening', { port: config.PORT, env: config.NODE_ENV }),
  );

  const shutdown = (signal) => {
    logger.info('shutting down', { signal });
    clearInterval(timer);
    consumer?.stop();
    server.close(async () => {
      await closeBroker();
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error('startup failed', { error: err.message, stack: err.stack });
  process.exit(1);
});
