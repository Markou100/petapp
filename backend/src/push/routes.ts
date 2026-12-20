import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../http/errors';
import { getSettings, registerDevice, unregisterDevice, updateSettings } from './devices';

// Routes under /api/devices
export const devicesRouter = Router();
devicesRouter.post('/', authMiddleware, asyncHandler(registerDevice));
devicesRouter.delete('/', authMiddleware, asyncHandler(unregisterDevice));

// Routes under /api/notification-settings
export const notificationSettingsRouter = Router();
notificationSettingsRouter.get('/', authMiddleware, asyncHandler(getSettings));
notificationSettingsRouter.put('/', authMiddleware, asyncHandler(updateSettings));
