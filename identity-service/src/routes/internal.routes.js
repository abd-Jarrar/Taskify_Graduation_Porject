import { Router } from 'express';
import { requireInternalKey } from '../middleware/auth.js';
import { internalLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { getSettings } from '../services/settingsService.js';
import * as userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toUserSummary } from '../utils/mappers.js';
import { idsQuerySchema, lookupQuerySchema } from '../validation/schemas.js';

/*
 * Service-to-service endpoints. Protected by X-Internal-API-Key and meant to be
 * reachable only from inside the cluster (do NOT route /internal through the gateway).
 * The caller (Project Service) is responsible for checking that the requesting
 * user is a Manager/Admin before calling the lookup.
 */
const router = Router();
router.use(requireInternalKey, internalLimiter);

// Exact-match lookup: returns one user or 404, never a list.
router.get(
  '/users/lookup',
  validate({ query: lookupQuerySchema }),
  asyncHandler(async (req, res) => res.json(toUserSummary(await userService.lookupByEmail(req.query.email)))),
);

// Batch resolve ids -> name/avatar. Unknown (e.g. deleted) ids are simply omitted.
router.get(
  '/users',
  validate({ query: idsQuerySchema }),
  asyncHandler(async (req, res) => {
    const rows = await userService.findByIds(req.query.ids);
    res.json({ data: rows.map(toUserSummary) });
  }),
);

// System settings, for services that apply one of them (Issue Service: maxSprintDays).
router.get('/settings', asyncHandler(async (req, res) => res.json(await getSettings())));

export default router;
