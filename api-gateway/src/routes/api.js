import { Router } from 'express';
import { config } from '../config.js';
import { authenticate, enforceRouteRoles, injectIdentityHeaders } from '../middleware/auth.js';
import { apiProxy } from '../middleware/proxy.js';
import { authLimiter, memberAddLimiter, userLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../utils/errors.js';
import { isSafePath, matchRoute } from './table.js';

const router = Router();

// 1) Which service owns this path?
router.use((req, res, next) => {
  if (!isSafePath(req.path)) return next(new AppError(400, 'INVALID_PATH', 'Invalid request path'));
  const rule = matchRoute(req.path);
  if (!rule) {
    return next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl.split('?')[0]} not found`));
  }
  req.gateway = {
    rule,
    service: rule.service,
    target: config.services[rule.service].url,
    upstreamPath: req.originalUrl.slice('/api'.length), // "/users/me?x=1"
  };
  next();
});

// 2) Public auth endpoints get their own IP limit.
router.use(authLimiter);

// 3) Everything else needs a valid access token (and the right global role, if the rule has one).
router.use((req, res, next) => (req.gateway.rule.public ? next() : authenticate(req, res, next)));
router.use(enforceRouteRoles);

// 4) Per-user rate limits.
router.use(userLimiter);
router.use(memberAddLimiter);

// 5) Tell the service who is calling, then forward.
router.use(injectIdentityHeaders);
router.use(apiProxy);

export default router;
