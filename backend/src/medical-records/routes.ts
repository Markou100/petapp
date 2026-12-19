import { Router } from 'express';
import {
  createVaccination,
  getVaccinations,
  updateVaccination,
  deleteVaccination,
  createMedicalEntry,
  getMedicalHistory,
  deleteMedicalEntry,
} from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';
import { asyncHandler } from '../http/errors';
import { requirePet, requireRecord } from '../pets/access';
import { receiveFile } from '../files/storage';

const router = Router();

router.post(
  '/pets/:petId/vaccinations',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('edit'),
  validate([
    { field: 'vaccine_name', required: true, type: 'string', minLength: 1, maxLength: 200 },
    { field: 'date_administered', required: true, type: 'date' },
    { field: 'next_due_date', type: 'date' },
  ]),
  asyncHandler(createVaccination)
);

router.get(
  '/pets/:petId/vaccinations',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('view'),
  asyncHandler(getVaccinations)
);

router.put(
  '/vaccinations/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  requireRecord('vaccination', 'edit'),
  validate([
    { field: 'vaccine_name', type: 'string', minLength: 1, maxLength: 200 },
    { field: 'date_administered', type: 'date' },
    { field: 'next_due_date', type: 'date' },
  ]),
  asyncHandler(updateVaccination)
);

router.delete(
  '/vaccinations/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  requireRecord('vaccination', 'edit'),
  asyncHandler(deleteVaccination)
);

router.post(
  '/pets/:petId/history',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('edit'),
  receiveFile('attachment'),
  validate([
    { field: 'date', required: true, type: 'date' },
    { field: 'description', required: true, type: 'string', minLength: 1, maxLength: 5000 },
  ]),
  asyncHandler(createMedicalEntry)
);

router.get(
  '/pets/:petId/history',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('view'),
  asyncHandler(getMedicalHistory)
);

router.delete(
  '/history/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  requireRecord('history', 'edit'),
  asyncHandler(deleteMedicalEntry)
);

export default router;
