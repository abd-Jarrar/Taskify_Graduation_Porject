import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../utils/errors.js';
import { setIdentityHeaders } from '../utils/headers.js';

const ROLES = new Set(['ADMIN', 'MEMBER']);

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
    if (!payload.sub || !ROLES.has(payload.role)) throw new Error('bad claims');
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    next(new AppError(401, code, 'Invalid or expired access token'));
  }
}

// Coarse role check from the routing table (services still enforce their own rules).
export function enforceRouteRoles(req, res, next) {
  const roles = req.gateway?.rule.roles;
  if (roles && !roles.includes(req.user?.role)) {
    return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
  }
  next();
}

// Tells downstream services who the caller is. They should still verify the JWT
// (the Authorization header is forwarded untouched) as defence in depth.
export function injectIdentityHeaders(req, res, next) {
  if (req.user) setIdentityHeaders(req.headers, req.user);
  next();
}
