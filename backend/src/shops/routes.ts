import { Router } from 'express';
import { asyncHandler } from '../http/errors';
import { authMiddleware, requireAdmin } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { adminListShops, adminSetOwner, adminSetStatus, getShop, myShops, registerShop, updateShop } from './shops';

// Under /api/shops
export const shopsRouter = Router();
shopsRouter.use(authMiddleware);
shopsRouter.post('/', asyncHandler(registerShop));
shopsRouter.get('/mine', asyncHandler(myShops));
shopsRouter.get('/:id', validateParam('id', 'uuid'), asyncHandler(getShop));
shopsRouter.put('/:id', validateParam('id', 'uuid'), asyncHandler(updateShop));

// Under /api/admin
export const adminShopsRouter = Router();
adminShopsRouter.use(authMiddleware, requireAdmin);
adminShopsRouter.get('/shops', asyncHandler(adminListShops));
adminShopsRouter.put('/shops/:id/status', validateParam('id', 'uuid'), asyncHandler(adminSetStatus));
adminShopsRouter.put('/shops/:id/owner', validateParam('id', 'uuid'), asyncHandler(adminSetOwner));
