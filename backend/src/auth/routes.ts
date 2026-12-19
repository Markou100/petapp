import { Router } from 'express';
import { register, login, forgotPassword, registerVet } from './controller';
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

// Vet registration with license verification
router.post(
  '/register/vet',
  validate([
    { field: 'email', required: true, type: 'email' },
    { field: 'password', required: true, type: 'string', minLength: 6, maxLength: 100 },
    { field: 'name', required: true, type: 'string' },
    { field: 'license_number', required: true, type: 'string' },
    { field: 'office_city', required: true, type: 'string' },
    { field: 'office_postal_code', required: true, type: 'string' },
  ]),
  registerVet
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
