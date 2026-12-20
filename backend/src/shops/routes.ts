import { Router } from 'express';
import { asyncHandler } from '../http/errors';
import { authMiddleware, requireAdmin } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { rateLimit } from '../middleware/rateLimit';
import { requirePet } from '../pets/access';
import { createOffer, demand, getMyOffer, getReach, listMyOffers, listShopOffers, redeemCode, setReach, tapOffer, updateOffer, withdrawOffer } from './offers';
import { createWish, deleteWish, listWishes } from './wishes';
import { adminListShops, adminSetOwner, adminSetStatus, getShop, myShops, registerShop, updateShop } from './shops';

// Under /api/shops
export const shopsRouter = Router();
shopsRouter.use(authMiddleware);
shopsRouter.post('/', asyncHandler(registerShop));
shopsRouter.get('/mine', asyncHandler(myShops));
shopsRouter.get('/:id', validateParam('id', 'uuid'), asyncHandler(getShop));
shopsRouter.put('/:id', validateParam('id', 'uuid'), asyncHandler(updateShop));

// A keeper types codes at the till; nobody needs to try dozens a minute.
const redeemLimit = rateLimit({ name: 'redeem', limit: 30, windowSeconds: 60, key: (req) => (req as any).userId ?? null });
shopsRouter.get('/:id/offers', validateParam('id', 'uuid'), asyncHandler(listShopOffers));
shopsRouter.post('/:id/offers', validateParam('id', 'uuid'), asyncHandler(createOffer));
shopsRouter.post('/:id/redeem', validateParam('id', 'uuid'), redeemLimit, asyncHandler(redeemCode));
shopsRouter.get('/:id/demand', validateParam('id', 'uuid'), asyncHandler(demand));

// Under /api/shop-offers: an offer as its shop manages it.
export const shopOffersRouter = Router();
shopOffersRouter.use(authMiddleware);
shopOffersRouter.put('/:id', validateParam('id', 'uuid'), asyncHandler(updateOffer));
shopOffersRouter.delete('/:id', validateParam('id', 'uuid'), asyncHandler(withdrawOffer));

// Under /api/offers: the offers that answer the signed-in owner's wish lists.
export const offersRouter = Router();
offersRouter.use(authMiddleware);
offersRouter.get('/', asyncHandler(listMyOffers));
offersRouter.get('/:id', validateParam('id', 'uuid'), asyncHandler(getMyOffer));
offersRouter.post('/:id/tap', validateParam('id', 'uuid'), asyncHandler(tapOffer));

// Under /api/pets/:petId
export const petWishesRouter = Router({ mergeParams: true });
petWishesRouter.get('/wishes', requirePet('view'), asyncHandler(listWishes));
petWishesRouter.post('/wishes', requirePet('manage'), asyncHandler(createWish));

// Under /api/wishes
export const wishesRouter = Router();
wishesRouter.delete('/:id', authMiddleware, validateParam('id', 'uuid'), asyncHandler(deleteWish));

// Under /api/users/me/offer-reach
export const reachRouter = Router();
reachRouter.get('/', authMiddleware, asyncHandler(getReach));
reachRouter.put('/', authMiddleware, asyncHandler(setReach));

// Under /api/admin
export const adminShopsRouter = Router();
adminShopsRouter.use(authMiddleware, requireAdmin);
adminShopsRouter.get('/shops', asyncHandler(adminListShops));
adminShopsRouter.put('/shops/:id/status', validateParam('id', 'uuid'), asyncHandler(adminSetStatus));
adminShopsRouter.put('/shops/:id/owner', validateParam('id', 'uuid'), asyncHandler(adminSetOwner));
