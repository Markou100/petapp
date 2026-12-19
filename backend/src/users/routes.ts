import { Router } from 'express';
import { getProfile, updateProfile, exportMyAccount, deleteMyAccount } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate } from '../middleware/validate';

const router = Router();

router.get('/me', authMiddleware, getProfile);

router.put(
  '/me',
  authMiddleware,
  validate([
    { field: 'name', type: 'string', maxLength: 100 },
    { field: 'contact_info', type: 'string', maxLength: 500 },
  ]),
  updateProfile
);

router.get('/me/export', authMiddleware, exportMyAccount);

router.delete('/me', authMiddleware, deleteMyAccount);

export default router;
