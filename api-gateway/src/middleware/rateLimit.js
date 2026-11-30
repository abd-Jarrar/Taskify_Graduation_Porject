import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { AppError } from '../utils/errors.js';

const make = (limit, message, { skip, keyGenerator } = {}) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    skip: (req, res) => config.NODE_ENV === 'test' || (skip ? skip(req, res) : false),
    handler: (req, res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', message)),
  });

const byUser = (req) => req.user.id;

// 1) Every client IP, before anything else (stops floods).
export const ipLimiter = make(config.GLOBAL_RATE_LIMIT_PER_MIN, 'Too many requests, slow down');

// 2) Public auth endpoints, stricter. The Identity Service adds its own brute-force limits.
export const authLimiter = make(30, 'Too many authentication requests, try again later', {
  skip: (req) => req.gateway?.rule.name !== 'auth',
});

// 3) Per authenticated user.
export const userLimiter = make(config.USER_RATE_LIMIT_PER_MIN, 'Too many requests, slow down', {
  keyGenerator: byUser,
  skip: (req) => !req.user,
});

// 4) Adding a project member starts with an exact-email lookup (preview), then the add.
//    Both are throttled per user (20/min) so nobody can probe which emails exist.
const isMemberLookup = (req) =>
  (req.method === 'POST' && /^\/projects\/[^/]+\/members\/?$/.test(req.path)) ||
  (req.method === 'GET' && /^\/projects\/[^/]+\/members\/lookup\/?$/.test(req.path));

export const memberAddLimiter = make(20, 'Too many member lookups or additions, try again later', {
  keyGenerator: byUser,
  skip: (req) => !(req.user && isMemberLookup(req)),
});
