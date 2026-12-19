import { Router } from 'express';
import { createReminder, getReminders, deleteReminder, getDueVaccinations } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';

const router = Router();

router.post(
  '/',
  authMiddleware,
  validate([
    { field: 'title', required: true, type: 'string', minLength: 1, maxLength: 200 },
    { field: 'date', required: true, type: 'date' },
    { field: 'pet_id', type: 'uuid' },
  ]),
  createReminder
);

router.get('/', authMiddleware, getReminders);

router.delete('/:id', authMiddleware, validateParam('id', 'uuid'), deleteReminder);

router.get('/due-vaccinations', authMiddleware, getDueVaccinations);

export default router;
