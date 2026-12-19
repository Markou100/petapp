import { Router } from 'express';
import { register, login, forgotPassword, resetPassword, googleSignIn, appleSignIn } from './controller';
import { validate } from '../middleware/validate';
import { loginRateLimit, registerRateLimit, forgotPasswordRateLimit } from '../middleware/rateLimit';

const router = Router();

router.post(
  '/register',
  registerRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string', maxLength: 100 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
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

router.post(
  '/reset-password',
  loginRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'code', required: true, type: 'string', minLength: 6, maxLength: 6 },
    { field: 'password', required: true, type: 'string', maxLength: 100 },
  ]),
  resetPassword
);

router.post(
  '/google',
  loginRateLimit,
  validate([
    { field: 'id_token', required: true, type: 'string', maxLength: 5000 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
  ]),
  googleSignIn
);

router.post(
  '/apple',
  loginRateLimit,
  validate([
    { field: 'identity_token', required: true, type: 'string', maxLength: 5000 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
  ]),
  appleSignIn
);

export default router;
