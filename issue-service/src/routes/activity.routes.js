import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as activity from '../services/activityService.js';
import * as dashboard from '../services/dashboardService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { activityQuerySchema, projectParamSchema } from '../validation/schemas.js';

// Mounted at /projects/:projectId  (the gateway sends /dashboard and /activity here)
const router = Router({ mergeParams: true });
router.use(authenticate);

router.get('/dashboard', validate({ params: projectParamSchema }),
  asyncHandler(async (req, res) => res.json(await dashboard.getDashboard(req.user, req.params.projectId))));

router.get('/activity', validate({ params: projectParamSchema, query: activityQuerySchema }),
  asyncHandler(async (req, res) => res.json(await activity.listProjectActivity(req.user, req.params.projectId, req.query))));

export default router;
