import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { deleteNotification, listNotifications, markAllRead, markRead, unreadCount } from '../services/notificationService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema, listQuerySchema } from '../validation/schemas.js';

/*
 * Everything here is about the caller's OWN notifications; the user id always comes from the
 * verified token, so one user can never read or change another user's notifications.
 */
const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listQuerySchema }), asyncHandler(async (req, res) => res.json(await listNotifications(req.user.id, req.query))));

// For the bell icon. Declared before '/:id' routes so "unread-count" is never taken as an id.
router.get('/unread-count', asyncHandler(async (req, res) => res.json({ unreadCount: await unreadCount(req.user.id) })));

router.post('/read-all', asyncHandler(async (req, res) => res.json(await markAllRead(req.user.id))));

router.patch('/:id/read', validate({ params: idParamSchema }), asyncHandler(async (req, res) => res.json(await markRead(req.user.id, req.params.id))));

router.delete('/:id', validate({ params: idParamSchema }), asyncHandler(async (req, res) => {
  await deleteNotification(req.user.id, req.params.id);
  res.status(204).end();
}));

export default router;
