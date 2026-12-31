import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool, query } from '../db/pool.js';
import { AppError } from '../utils/errors.js';
import { getSettings } from './settingsService.js';
import { toUser } from '../utils/mappers.js';
import { generateRefreshToken, hashToken, signAccessToken } from '../utils/tokens.js';

// Compared against when the email doesn't exist, so response time doesn't reveal valid emails.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.BCRYPT_ROUNDS);

/** A new refresh token (stored as a hash only) and access token. */
async function createSession(user, db = pool) {
  const { token, hash } = generateRefreshToken();
  const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  const { rows } = await db.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id',
    [user.id, hash, expiresAt],
  );
  return {
    id: rows[0].id,
    tokens: {
      accessToken: signAccessToken(user),
      refreshToken: token,
      tokenType: 'Bearer',
      expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
    },
  };
}

export const issueTokens = async (user, db) => (await createSession(user, db)).tokens;

export async function revokeAllTokens(userId, db = pool) {
  await db.query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
}

export async function register({ name, email, password }) {
  // Only self-registration is affected: an admin can still create accounts.
  const { allowRegistration } = await getSettings();
  if (!allowRegistration) throw new AppError(403, 'REGISTRATION_CLOSED', 'Sign-up is closed. Ask an administrator for an account');
  const hash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
  let user;
  try {
    const { rows } = await query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING *',
      [name, email, hash],
    );
    user = rows[0];
  } catch (err) {
    if (err.code === '23505') throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
    throw err;
  }
  return { user: toUser(user), tokens: await issueTokens(user) };
}

export async function login({ email, password }) {
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  if (!user.is_active) throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated');
  return { user: toUser(user), tokens: await issueTokens(user) };
}

/**
 * Refresh-token rotation: every refresh token is single use.
 * Presenting an already-used token means it may have been stolen, so all the
 * user's sessions are revoked. The exception is a token refreshed a moment ago whose replacement is still in
 * use: that is a second tab, or a client that lost the answer, and it gets its own new tokens.
 */
const REUSE_GRACE_MS = 20 * 1000;

export async function refresh(refreshToken) {
  const hash = hashToken(refreshToken);
  const client = await pool.connect();
  let reusedUserId = null;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, user_id, expires_at, revoked_at, replaced_by, rotated_at > now() - ($2 || ' milliseconds')::interval AS just_rotated
       FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
      [hash, String(REUSE_GRACE_MS)],
    );
    const row = rows[0];
    if (!row) throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    if (row.revoked_at && row.just_rotated) {
      // Read after the lock: a request that waited for it must see the replacement the other one just saved.
      const { rows: [next] } = await client.query('SELECT revoked_at, rotated_at FROM refresh_tokens WHERE id = $1', [row.replaced_by]);
      // Signed out or password changed right after the refresh: this session is over, the others are fine.
      if (!next || (next.revoked_at && !next.rotated_at)) throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    } else if (row.revoked_at) {
      reusedUserId = row.user_id;
      throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token was already used, please log in again');
    }
    if (row.expires_at <= new Date()) {
      throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token expired, please log in again');
    }

    const { rows: users } = await client.query('SELECT * FROM users WHERE id = $1', [row.user_id]);
    const user = users[0];
    if (!user) throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    if (!user.is_active) throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated');

    const { id, tokens } = await createSession(user, client);
    if (!row.revoked_at) {
      await client.query('UPDATE refresh_tokens SET revoked_at = now(), rotated_at = now(), replaced_by = $2 WHERE id = $1', [row.id, id]);
    }
    await client.query('COMMIT');
    return { user: toUser(user), tokens };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (reusedUserId) await revokeAllTokens(reusedUserId);
    throw err;
  } finally {
    client.release();
  }
}

export async function logout(refreshToken) {
  await query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
    [hashToken(refreshToken)],
  );
}
