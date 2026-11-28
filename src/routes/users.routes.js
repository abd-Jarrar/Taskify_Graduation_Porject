import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { avatarUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import * as userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { changePasswordSchema, updateProfileSchema } from '../validation/schemas.js';

const router = Router();
router.use(authenticate);

router.get('/me', asyncHandler(async (req, res) => res.json(await userService.getById(req.user.id))));

router.patch(
  '/me',
  validate({ body: updateProfileSchema }),
  asyncHandler(async (req, res) => res.json(await userService.updateProfile(req.user.id, req.body))),
);

router.put(
  '/me/password',
  validate({ body: changePasswordSchema }),
  asyncHandler(async (req, res) => res.json(await userService.changePassword(req.user.id, req.body))),
);

router.post(
  '/me/avatar',
  avatarUpload,
  asyncHandler(async (req, res) => res.json(await userService.setAvatar(req.user.id, req.file))),
);

router.delete('/me/avatar', asyncHandler(async (req, res) => res.json(await userService.removeAvatar(req.user.id))));

export default router;
