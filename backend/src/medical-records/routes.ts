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
import multer from 'multer';

const upload = multer({ dest: 'uploads/' });
const router = Router();

router.post(
  '/pets/:petId/vaccinations',
  authMiddleware,
  validateParam('petId', 'uuid'),
  validate([
    { field: 'vaccine_name', required: true, type: 'string', minLength: 1, maxLength: 200 },
    { field: 'date_administered', required: true, type: 'date' },
    { field: 'next_due_date', type: 'date' },
  ]),
  createVaccination
);

router.get('/pets/:petId/vaccinations', authMiddleware, validateParam('petId', 'uuid'), getVaccinations);

router.put(
  '/vaccinations/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  validate([
    { field: 'vaccine_name', type: 'string', minLength: 1, maxLength: 200 },
    { field: 'date_administered', type: 'date' },
    { field: 'next_due_date', type: 'date' },
  ]),
  updateVaccination
);

router.delete('/vaccinations/:id', authMiddleware, validateParam('id', 'uuid'), deleteVaccination);

router.post(
  '/pets/:petId/history',
  authMiddleware,
  validateParam('petId', 'uuid'),
  upload.single('attachment'),
  validate([
    { field: 'date', required: true, type: 'date' },
    { field: 'description', required: true, type: 'string', minLength: 1, maxLength: 5000 },
  ]),
  createMedicalEntry
);

router.get('/pets/:petId/history', authMiddleware, validateParam('petId', 'uuid'), getMedicalHistory);

router.delete('/history/:id', authMiddleware, validateParam('id', 'uuid'), deleteMedicalEntry);

export default router;
