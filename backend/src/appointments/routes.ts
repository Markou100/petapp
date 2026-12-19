import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import * as controller from './controller';

const router = Router();

// All routes require authentication
router.post('/', authenticate, controller.createAppointment);
router.get('/', authenticate, controller.getAppointments);
router.get('/:id', authenticate, controller.getAppointment);
router.put('/:id/confirm', authenticate, controller.confirmAppointment);
router.put('/:id/cancel', authenticate, controller.cancelAppointment);
router.put('/:id/complete', authenticate, controller.completeAppointment);
router.get('/vet/:vetId/calendar', authenticate, controller.getVetCalendar);

export default router;
