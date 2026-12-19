import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { asyncHandler } from '../http/errors';
import { requireEntry, requirePet } from '../pets/access';
import { receiveFile } from '../files/storage';
import {
  attachFile,
  createEntry,
  deleteEntry,
  detachFile,
  listTimeline,
  listWeights,
  updateEntry,
} from './controller';

// Routes under /api/pets/:petId
export const petTimelineRouter = Router({ mergeParams: true });

petTimelineRouter.get('/timeline', requirePet('view'), asyncHandler(listTimeline));
petTimelineRouter.post('/timeline', requirePet('edit'), asyncHandler(createEntry));
petTimelineRouter.get('/weights', requirePet('view'), asyncHandler(listWeights));

// Routes under /api/timeline, addressed by an entry's id
export const timelineRouter = Router();

timelineRouter.put('/:id', authMiddleware, validateParam('id', 'uuid'), requireEntry('edit'), asyncHandler(updateEntry));

timelineRouter.delete('/:id', authMiddleware, validateParam('id', 'uuid'), requireEntry('edit'), asyncHandler(deleteEntry));

timelineRouter.post(
  '/:id/files',
  authMiddleware,
  validateParam('id', 'uuid'),
  requireEntry('edit'),
  receiveFile('file'),
  asyncHandler(attachFile)
);

timelineRouter.delete(
  '/:id/files/:fileId',
  authMiddleware,
  validateParam('id', 'uuid'),
  validateParam('fileId', 'uuid'),
  requireEntry('edit'),
  asyncHandler(detachFile)
);
