import { Router } from 'express';
import { query } from '../db/pool.js';
import { dispatch } from '../events/handlers.js';
import { requireInternalKey } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { internalEventSchema } from '../validation/schemas.js';

/* Service-to-service endpoints (header X-Internal-API-Key). Never routed by the gateway. */
const router = Router();
router.use(requireInternalKey);

// For the admin system dashboard.
router.get('/stats', asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT COUNT(*)::int AS notifications FROM notifications');
  res.json(rows[0]);
}));

// Same entry point the RabbitMQ consumer uses (handy for tests without a broker).
router.post('/events', validate({ body: internalEventSchema }), asyncHandler(async (req, res) => {
  res.json(await dispatch(req.body.event, req.body.payload, req.body.id));
}));

export default router;
