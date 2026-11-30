import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../utils/errors.js';

/*
 * The gateway has already verified the token, but this service verifies it again
 * (defence in depth: it must be safe even if reached directly). The caller identity
 * comes from the verified token, never from X-User-* headers; if those headers are
 * present they must agree with the token.
 */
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
    if (!payload.sub || !['ADMIN', 'MEMBER'].includes(payload.role)) throw new Error('bad claims');
    const headerId = req.headers['x-user-id'];
    if (headerId && headerId !== payload.sub) throw new Error('identity header mismatch');
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    next(new AppError(401, code, 'Invalid or expired access token'));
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
