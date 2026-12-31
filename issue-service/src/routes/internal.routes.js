import { Router } from 'express';
import { query } from '../db/pool.js';
import { dispatch } from '../events/handlers.js';
import { requireInternalKey } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { internalEventSchema, internalMemberParamSchema } from '../validation/schemas.js';

/*
 * Service-to-service endpoints (header X-Internal-API-Key). Never routed by the gateway.
 */
const router = Router();
router.use(requireInternalKey);

// The Project Service asks this before removing a member, to warn the Manager.
router.get(
  '/projects/:id/members/:userId/open-issues',
  validate({ params: internalMemberParamSchema }),
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      "SELECT COUNT(*)::int AS count FROM issues WHERE project_id = $1 AND assignee_id = $2 AND status_category <> 'DONE'",
      [req.params.id, req.params.userId],
    );
    res.json({ projectId: req.params.id, userId: req.params.userId, count: rows[0].count });
  }),
);

// For the admin system dashboard.
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT COUNT(*)::int AS issues FROM issues');
    res.json(rows[0]);
  }),
);

// Same entry point as the RabbitMQ consumer; the other services call it when there is no broker.
router.post(
  '/events',
  validate({ body: internalEventSchema }),
  asyncHandler(async (req, res) => res.json(await dispatch(req.body.event, req.body.payload, { eventId: req.body.id, at: req.body.occurredAt }))),
);

export default router;
