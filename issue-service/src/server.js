import app from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { brokerEnabled, closeBroker, startConsumer } from './events/broker.js';
import { dispatch } from './events/handlers.js';
import { startOutboxRelay, stopOutboxRelay } from './events/publisher.js';
import { startReminders, stopReminders } from './services/reminderService.js';
import { logger } from './logger.js';

async function main() {
  if (config.AUTO_MIGRATE) await runMigrations();

  startOutboxRelay();
  startReminders();
  // Reacts to events from the other services (needs RABBITMQ_URL).
  const consumer = brokerEnabled
    ? startConsumer({
        queue: 'issue-service.events',
        bindings: ['member.added', 'member.removed', 'project.deleted', 'user.deactivated', 'user.deleted', 'workflow.updated'],
        prefetch: 1, // two changes of one workflow must be applied in the order they were made
        handle: ({ event, payload, id, occurredAt }) => dispatch(event, payload, { eventId: id, at: occurredAt }),
      })
    : null;

  const server = app.listen(config.PORT, () =>
    logger.info('issue-service listening', { port: config.PORT, env: config.NODE_ENV }),
  );

  const shutdown = (signal) => {
    logger.info('shutting down', { signal });
    stopReminders();
    stopOutboxRelay();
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
