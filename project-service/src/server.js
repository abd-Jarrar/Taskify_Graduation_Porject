import app from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { closeBroker } from './events/broker.js';
import { startOutboxRelay, stopOutboxRelay } from './events/publisher.js';
import { logger } from './logger.js';

async function main() {
  if (config.AUTO_MIGRATE) await runMigrations();

  startOutboxRelay();

  const server = app.listen(config.PORT, () =>
    logger.info('project-service listening', { port: config.PORT, env: config.NODE_ENV }),
  );

  const shutdown = (signal) => {
    logger.info('shutting down', { signal });
    stopOutboxRelay();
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
