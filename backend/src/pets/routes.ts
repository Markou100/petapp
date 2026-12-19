import { Router } from 'express';
import { createPet, getPets, getPet, updatePet, deletePet } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';
import multer from 'multer';

const upload = multer({ dest: 'uploads/' });
const router = Router();

router.post(
  '/',
  authMiddleware,
  upload.single('photo'),
  validate([
    { field: 'name', required: true, type: 'string', minLength: 1, maxLength: 100 },
    { field: 'species', required: true, type: 'enum', enum: ['dog', 'cat', 'other'] },
    { field: 'breed', type: 'string', maxLength: 100 },
    { field: 'date_of_birth', type: 'date' },
    { field: 'weight_kg', type: 'number', min: 0, max: 500 },
    { field: 'notes', type: 'string', maxLength: 2000 },
  ]),
  createPet
);

router.get('/', authMiddleware, getPets);

router.get('/:id', authMiddleware, validateParam('id', 'uuid'), getPet);

router.put(
  '/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  upload.single('photo'),
  validate([
    { field: 'name', type: 'string', minLength: 1, maxLength: 100 },
    { field: 'species', type: 'enum', enum: ['dog', 'cat', 'other'] },
    { field: 'breed', type: 'string', maxLength: 100 },
    { field: 'date_of_birth', type: 'date' },
    { field: 'weight_kg', type: 'number', min: 0, max: 500 },
    { field: 'notes', type: 'string', maxLength: 2000 },
  ]),
  updatePet
);

router.delete('/:id', authMiddleware, validateParam('id', 'uuid'), deletePet);

export default router;
