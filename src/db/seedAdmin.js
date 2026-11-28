import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { query } from './pool.js';
import { logger } from '../logger.js';

// Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if it doesn't exist yet.
export async function ensureAdmin() {
  if (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD) {
    logger.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin seeded');
    return;
  }
  const email = config.ADMIN_EMAIL.toLowerCase();
  const { rows } = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (rows.length) return;

  const hash = await bcrypt.hash(config.ADMIN_PASSWORD, config.BCRYPT_ROUNDS);
  await query(
    `INSERT INTO users (name, email, password_hash, global_role)
     VALUES ($1, $2, $3, 'ADMIN') ON CONFLICT (email) DO NOTHING`,
    [config.ADMIN_NAME, email, hash],
  );
  logger.info('admin user created', { email });
}
