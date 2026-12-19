import { Router } from 'express';
import { authenticate, requireActiveAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as adminService from '../services/adminService.js';
import * as auditService from '../services/auditService.js';
import { getSettings, updateSettings } from '../services/settingsService.js';
import { userStats } from '../services/statsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adminChangeRoleSchema,
  auditLogQuerySchema,
  adminCreateUserSchema,
  adminListUsersQuerySchema,
  adminResetPasswordSchema,
  adminSetStatusSchema,
  idParamSchema,
  updateSettingsSchema,
} from '../validation/schemas.js';

const router = Router();
router.use(authenticate, requireActiveAdmin);

router.get(
  '/users',
  validate({ query: adminListUsersQuerySchema }),
  asyncHandler(async (req, res) => res.json(await adminService.listUsers(req.query))),
);

router.post(
  '/users',
  validate({ body: adminCreateUserSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await adminService.createUser(req.user, req.body))),
);

router.patch(
  '/users/:id/role',
  validate({ params: idParamSchema, body: adminChangeRoleSchema }),
  asyncHandler(async (req, res) =>
    res.json(await adminService.changeRole(req.user, req.params.id, req.body.role)),
  ),
);

router.patch(
  '/users/:id/status',
  validate({ params: idParamSchema, body: adminSetStatusSchema }),
  asyncHandler(async (req, res) =>
    res.json(await adminService.setStatus(req.user, req.params.id, req.body.isActive)),
  ),
);

router.post(
  '/users/:id/reset-password',
  validate({ params: idParamSchema, body: adminResetPasswordSchema }),
  asyncHandler(async (req, res) => {
    await adminService.resetPassword(req.user, req.params.id, req.body.newPassword);
    res.status(204).end();
  }),
);

router.delete(
  '/users/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await adminService.deleteUser(req.user, req.params.id);
    res.status(204).end();
  }),
);

router.get(
  '/stats',
  asyncHandler(async (req, res) => res.json(await userStats())),
);

router.get(
  '/settings',
  asyncHandler(async (req, res) => res.json(await getSettings())),
);

router.patch(
  '/settings',
  validate({ body: updateSettingsSchema }),
  asyncHandler(async (req, res) => res.json(await updateSettings(req.user, req.body))),
);

router.get(
  '/audit-log',
  validate({ query: auditLogQuerySchema }),
  asyncHandler(async (req, res) => res.json(await auditService.listAudit(req.query))),
);

export default router;
