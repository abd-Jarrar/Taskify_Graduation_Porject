import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { AppError } from '../utils/errors.js';

const make = (limit, windowMs, message, extra = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.NODE_ENV === 'test',
    handler: (req, res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', message)),
    ...extra,
  });

// Brute-force protection: only failed attempts count.
export const loginLimiter = make(10, 15 * 60 * 1000, 'Too many login attempts, try again later', {
  skipSuccessfulRequests: true,
});
export const registerLimiter = make(config.REGISTER_RATE_LIMIT_PER_HOUR, 60 * 60 * 1000, 'Too many registrations from this IP, try again later');
export const refreshLimiter = make(60, 15 * 60 * 1000, 'Too many refresh requests, try again later');
// Per-user throttling of the email lookup belongs in the caller (Project Service / Gateway).
// All services share one address, so this only stops a runaway loop; the key is what protects /internal.
export const internalLimiter = make(config.INTERNAL_RATE_LIMIT_PER_MINUTE, 60 * 1000, 'Too many internal requests');
