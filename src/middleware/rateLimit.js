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

// 4) Adding project members does an exact-email lookup, so it is throttled per user
//    to stop anyone from probing which emails exist.
export const memberAddLimiter = make(20, 'Too many member additions, try again later', {
  keyGenerator: byUser,
  skip: (req) => !(req.user && req.method === 'POST' && /^\/projects\/[^/]+\/members/.test(req.path)),
});
