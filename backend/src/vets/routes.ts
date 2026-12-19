import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { authenticate } from '../middleware/auth';
import * as controller from './controller';

const router = Router();

// Configure multer for photo uploads
const storage = multer.diskStorage({
  destination: 'uploads/vets',
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'vet-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Public routes (require auth but any role)
router.get('/', authenticate, controller.searchVets);
router.get('/:id', authenticate, controller.getVetProfile);
router.get('/:id/availability', authenticate, controller.getVetAvailability);
router.get('/:id/slots', authenticate, controller.getAvailableSlots);

// Vet-only routes
router.put('/profile', authenticate, controller.updateVetProfile);
router.post('/photo', authenticate, upload.single('photo'), controller.uploadPhoto);
router.post('/availability', authenticate, controller.addAvailability);
router.put('/availability/:id', authenticate, controller.updateAvailability);
router.delete('/availability/:id', authenticate, controller.deleteAvailability);

export default router;
