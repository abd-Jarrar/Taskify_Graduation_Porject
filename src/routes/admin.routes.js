import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as adminService from '../services/adminService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adminChangeRoleSchema,
  adminCreateUserSchema,
  adminListUsersQuerySchema,
  adminResetPasswordSchema,
  adminSetStatusSchema,
  idParamSchema,
} from '../validation/schemas.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get(
  '/users',
  validate({ query: adminListUsersQuerySchema }),
  asyncHandler(async (req, res) => res.json(await adminService.listUsers(req.query))),
);

router.post(
  '/users',
  validate({ body: adminCreateUserSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await adminService.createUser(req.body))),
);

router.patch(
  '/users/:id/role',
  validate({ params: idParamSchema, body: adminChangeRoleSchema }),
  asyncHandler(async (req, res) =>
    res.json(await adminService.changeRole(req.user.id, req.params.id, req.body.role)),
  ),
);

router.patch(
  '/users/:id/status',
  validate({ params: idParamSchema, body: adminSetStatusSchema }),
  asyncHandler(async (req, res) =>
    res.json(await adminService.setStatus(req.user.id, req.params.id, req.body.isActive)),
  ),
);

router.post(
  '/users/:id/reset-password',
  validate({ params: idParamSchema, body: adminResetPasswordSchema }),
  asyncHandler(async (req, res) => {
    await adminService.resetPassword(req.params.id, req.body.newPassword);
    res.status(204).end();
  }),
);

router.delete(
  '/users/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await adminService.deleteUser(req.user.id, req.params.id);
    res.status(204).end();
  }),
);

export default router;
