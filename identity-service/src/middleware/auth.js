import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { AppError } from '../utils/errors.js';

export function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Missing or malformed Authorization header'));
  }
  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: config.JWT_ISSUER,
      algorithms: ['HS256'],
    });
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    next(new AppError(401, code, 'Invalid or expired access token'));
  }
}

export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));

/*
 * Admin routes trust the database, not the token. The JWT role can be up to 15 minutes old,
 * so a demoted or deactivated admin would otherwise keep admin powers until it expires.
 * Sets req.user.email (needed for the audit log). Admin traffic is low, so one query is fine.
 */
export async function requireActiveAdmin(req, res, next) {
  try {
    const { rows } = await query('SELECT email, global_role, is_active FROM users WHERE id = $1', [req.user.id]);
    const u = rows[0];
    if (!u || !u.is_active || u.global_role !== 'ADMIN') {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
    }
    req.user.role = 'ADMIN';
    req.user.email = u.email;
    next();
  } catch (err) {
    next(err);
  }
}

// Service-to-service authentication for /internal/* routes.
export function requireInternalKey(req, res, next) {
  const provided = Buffer.from(String(req.headers['x-internal-api-key'] || ''));
  const expected = Buffer.from(config.INTERNAL_API_KEY);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return next(new AppError(401, 'INVALID_INTERNAL_KEY', 'Invalid internal API key'));
  }
  next();
}
