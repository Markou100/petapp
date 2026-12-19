import { Router } from 'express';
import { getProfile, updateProfile } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate } from '../middleware/validate';

const router = Router();

router.get('/me', authMiddleware, getProfile);

router.put(
  '/me',
  authMiddleware,
  validate([
    { field: 'name', type: 'string', maxLength: 100 },
    { field: 'clinic_name', type: 'string', maxLength: 200 },
    { field: 'contact_info', type: 'string', maxLength: 500 },
  ]),
  updateProfile
);

export default router;
