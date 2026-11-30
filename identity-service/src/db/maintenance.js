import { query } from './pool.js';
import { logger } from '../logger.js';

// Refresh tokens are kept after being revoked (that is how reuse is detected),
// but once expired they are useless, so they are purged a day after expiry.
export async function purgeExpiredRefreshTokens() {
  const { rowCount } = await query(
    "DELETE FROM refresh_tokens WHERE expires_at < now() - interval '1 day'",
  );
  if (rowCount) logger.info('expired refresh tokens purged', { count: rowCount });
  return rowCount;
}

export function startMaintenance() {
  const run = () =>
    purgeExpiredRefreshTokens().catch((err) => logger.error('maintenance failed', { error: err.message }));
  run();
  return setInterval(run, 60 * 60 * 1000).unref();
}
