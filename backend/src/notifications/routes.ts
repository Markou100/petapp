import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import * as controller from './controller';

const router = Router();

router.get('/', authMiddleware, controller.getNotifications);
router.get('/unread-count', authMiddleware, controller.getUnreadCount);
router.put('/:id/read', authMiddleware, controller.markAsRead);
router.put('/read-all', authMiddleware, controller.markAllAsRead);
router.delete('/:id', authMiddleware, controller.deleteNotification);

export default router;
