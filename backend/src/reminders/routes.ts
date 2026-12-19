import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { asyncHandler } from '../http/errors';
import { requirePet, requireReminder } from '../pets/access';
import { createReminder, deleteReminder, listReminders, markDone, updateReminder } from './controller';

// Routes under /api/pets/:petId
export const petRemindersRouter = Router({ mergeParams: true });

petRemindersRouter.post('/reminders', requirePet('edit'), asyncHandler(createReminder));

// Routes under /api/reminders
const router = Router();

router.get('/', authMiddleware, asyncHandler(listReminders));

router.put('/:id', authMiddleware, validateParam('id', 'uuid'), requireReminder('edit'), asyncHandler(updateReminder));

router.delete('/:id', authMiddleware, validateParam('id', 'uuid'), requireReminder('edit'), asyncHandler(deleteReminder));

router.post('/:id/done', authMiddleware, validateParam('id', 'uuid'), requireReminder('view'), asyncHandler(markDone));

export default router;
