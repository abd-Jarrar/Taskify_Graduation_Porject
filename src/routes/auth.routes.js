import { Router } from 'express';
import { loginLimiter, refreshLimiter, registerLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as authService from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema, refreshSchema, registerSchema } from '../validation/schemas.js';

const router = Router();

router.post(
  '/register',
  registerLimiter,
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await authService.register(req.body))),
);

router.post(
  '/login',
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => res.json(await authService.login(req.body))),
);

router.post(
  '/refresh',
  refreshLimiter,
  validate({ body: refreshSchema }),
  asyncHandler(async (req, res) => res.json(await authService.refresh(req.body.refreshToken))),
);

router.post(
  '/logout',
  validate({ body: refreshSchema }),
  asyncHandler(async (req, res) => {
    await authService.logout(req.body.refreshToken);
    res.status(204).end();
  }),
);

export default router;
