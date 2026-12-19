import { Router } from 'express';
import { sendMessage, getMessages, getConversations } from './controller';
import { authMiddleware } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';
import multer from 'multer';

const upload = multer({ dest: 'uploads/' });
const router = Router();

router.post(
  '/pets/:petId/messages',
  authMiddleware,
  validateParam('petId', 'uuid'),
  upload.single('image'),
  validate([{ field: 'content', type: 'string', maxLength: 5000 }]),
  sendMessage
);

router.get('/pets/:petId/messages', authMiddleware, validateParam('petId', 'uuid'), getMessages);

router.get('/conversations', authMiddleware, getConversations);

export default router;
