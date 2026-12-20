import { Router } from 'express';
import { createPet, getPets, getPet, updatePet, deletePet, setPhoto, removePhoto } from './controller';
import { receiveFile } from '../files/storage';
import { authMiddleware } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { asyncHandler } from '../http/errors';
import { requirePet } from './access';
import { petSharingRouter } from './sharing-routes';
import { petTimelineRouter } from '../timeline/routes';
import { petRemindersRouter } from '../reminders/routes';
import { petQrRouter } from '../qr/routes';
import { petWishesRouter } from '../shops/routes';
import { petLostRouter } from '../lost/routes';

const router = Router();

router.post('/', authMiddleware, asyncHandler(createPet));

router.get('/', authMiddleware, asyncHandler(getPets));

router.get('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('view', 'id'), asyncHandler(getPet));

router.put('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('edit', 'id'), asyncHandler(updatePet));

router.delete('/:id', authMiddleware, validateParam('id', 'uuid'), requirePet('manage', 'id'), asyncHandler(deletePet));

router.post(
  '/:petId/photo',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('edit'),
  receiveFile('photo'),
  asyncHandler(setPhoto)
);

router.delete(
  '/:petId/photo',
  authMiddleware,
  validateParam('petId', 'uuid'),
  requirePet('edit'),
  asyncHandler(removePhoto)
);

router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petSharingRouter);
router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petTimelineRouter);
router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petRemindersRouter);
router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petQrRouter);
router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petWishesRouter);
router.use('/:petId', authMiddleware, validateParam('petId', 'uuid'), petLostRouter);

export default router;
