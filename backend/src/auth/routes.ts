import { Router } from 'express';
import { register, login, forgotPassword } from './controller';
import { validate } from '../middleware/validate';
import { loginRateLimit, registerRateLimit, forgotPasswordRateLimit } from '../middleware/rateLimit';

const router = Router();

router.post(
  '/register',
  registerRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string', minLength: 6, maxLength: 100 },
  ]),
  register
);

router.post(
  '/login',
  loginRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string' },
  ]),
  login
);

router.post(
  '/forgot-password',
  forgotPasswordRateLimit,
  validate([{ field: 'email', required: true, type: 'email' }]),
  forgotPassword
);

export default router;
