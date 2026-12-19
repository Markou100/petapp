import { Router } from 'express';
import { register, login, forgotPassword, resetPassword, googleSignIn, appleSignIn } from './controller';
import { validate } from '../middleware/validate';
import { loginRateLimit, registerRateLimit, forgotPasswordRateLimit, resetPasswordRateLimit } from '../middleware/rateLimit';
import { asyncHandler } from '../http/errors';

const router = Router();

router.post(
  '/register',
  registerRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string', maxLength: 100 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
  ]),
  asyncHandler(register)
);

router.post(
  '/login',
  loginRateLimit,
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string' },
  ]),
  asyncHandler(login)
);

router.post(
  '/forgot-password',
  forgotPasswordRateLimit,
  validate([{ field: 'email', required: true, type: 'email' }]),
  asyncHandler(forgotPassword)
);

router.post(
  '/reset-password',
  resetPasswordRateLimit,
  validate([
    { field: 'reset_id', required: true, type: 'uuid' },
    { field: 'code', required: true, type: 'string', minLength: 6, maxLength: 6 },
    { field: 'password', required: true, type: 'string', maxLength: 100 },
  ]),
  asyncHandler(resetPassword)
);

router.post(
  '/google',
  loginRateLimit,
  validate([
    { field: 'id_token', required: true, type: 'string', maxLength: 5000 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
  ]),
  asyncHandler(googleSignIn)
);

router.post(
  '/apple',
  loginRateLimit,
  validate([
    { field: 'identity_token', required: true, type: 'string', maxLength: 5000 },
    { field: 'locale', type: 'enum', enum: ['el', 'en'] },
  ]),
  asyncHandler(appleSignIn)
);

export default router;
