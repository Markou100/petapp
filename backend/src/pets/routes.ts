import { Router } from 'express';
import { createPet, getPets, getPet, updatePet, deletePet } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { asyncHandler } from '../http/errors';
import { requirePet } from './access';
import { petSharingRouter } from './sharing-routes';

const router = Router();

router.post('/', authMiddleware, asyncHandler(createPet));

router.get('/', authMiddleware, asyncHandler(getPets));

router.get('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('view', 'id'), asyncHandler(getPet));

router.put('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('edit', 'id'), asyncHandler(updatePet));

router.delete('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('manage', 'id'), asyncHandler(deletePet));

router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petSharingRouter);

export default router;
