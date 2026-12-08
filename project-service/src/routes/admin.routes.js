import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { projectStats } from '../services/statsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden } from '../utils/errors.js';

// Mounted at /admin/stats (the gateway sends /admin/stats/projects here, for global admins only)
const router = Router();
router.use(authenticate, (req, res, next) =>
  (req.user.role === 'ADMIN' ? next() : next(forbidden('FORBIDDEN', 'Admins only'))));

router.get('/projects', asyncHandler(async (req, res) => res.json(await projectStats())));

export default router;
