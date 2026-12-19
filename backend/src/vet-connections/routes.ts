import { Router } from 'express';
import { assignVet, removeVet, getAssignedPets, getPetVets } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';

const router = Router();

// Assign vet to pet (allows multiple)
router.post(
  '/pets/:petId/vets',
  authMiddleware,
  validateParam('petId', 'uuid'),
  validate([{ field: 'vet_id', required: true, type: 'uuid' }]),
  assignVet
);

// Get all vets for a pet
router.get('/pets/:petId/vets', authMiddleware, validateParam('petId', 'uuid'), getPetVets);

// Remove specific vet from pet
router.delete('/pets/:petId/vets/:vetId', authMiddleware, validateParam('petId', 'uuid'), removeVet);

// Get all pets assigned to the logged-in vet
router.get('/assigned-pets', authMiddleware, getAssignedPets);

// Legacy endpoint for backwards compatibility
router.post(
  '/pets/:petId/vet',
  authMiddleware,
  validateParam('petId', 'uuid'),
  validate([{ field: 'vet_id', required: true, type: 'uuid' }]),
  assignVet
);

export default router;
