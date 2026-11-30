import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signAccessToken(user) {
  return jwt.sign({ role: user.global_role }, config.JWT_ACCESS_SECRET, {
    subject: user.id,
    issuer: config.JWT_ISSUER,
    expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });
}

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Refresh tokens are opaque random strings; only their SHA-256 hash is stored.
export function generateRefreshToken() {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, hash: hashToken(token) };
}
