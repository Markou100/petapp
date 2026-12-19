import { Router } from 'express';
import { register, login, forgotPassword } from './controller';
import { validate } from '../middleware/validate';

const router = Router();

router.post(
  '/register',
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string', minLength: 6, maxLength: 100 },
    { field: 'role', type: 'enum', enum: ['owner', 'vet'] },
  ]),
  register
);

router.post(
  '/login',
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string' },
  ]),
  login
);

router.post(
  '/forgot-password',
  validate([{ field: 'email', required: true, type: 'email' }]),
  forgotPassword
);

export default router;
