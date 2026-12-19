import { Router } from 'express';
import { getSettings } from '../services/settingsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Public and read-only: the login page needs these values before anyone is signed in.
// Changing them is PATCH /admin/settings.
const router = Router();

router.get('/', asyncHandler(async (req, res) => res.json(await getSettings())));

export default router;
