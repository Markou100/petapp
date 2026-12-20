import { Router } from 'express';
import { asyncHandler } from '../http/errors';
import { authMiddleware, requireAdmin } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { validateParam } from '../middleware/validate';
import { adminFlagged, checkIn, getPoints, giveFeedback } from './checkins';
import { getMedia, mayEditListing, receivePhoto, removeListingPhoto, setListingPhoto } from './photos';
import { adminCreatePlace, adminListPlaces, adminSetHidden, adminUpdatePlace, getMap } from './places';
import { adminListReports, adminResolveReport, reportListing } from './reports';
import { getSticker, getStickerImage, replaceSticker, stickerPage } from './stickers';

const perPerson = (name: string, limit: number, windowSeconds: number) =>
  rateLimit({ name, limit, windowSeconds, key: (req) => (req as any).userId ?? null });

// Under /api/admin
export const adminPlacesRouter = Router();
adminPlacesRouter.use(authMiddleware, requireAdmin);
adminPlacesRouter.get('/places', asyncHandler(adminListPlaces));
adminPlacesRouter.post('/places', asyncHandler(adminCreatePlace));
adminPlacesRouter.put('/places/:id', validateParam('id', 'uuid'), asyncHandler(adminUpdatePlace));
adminPlacesRouter.put('/places/:id/hidden', validateParam('id', 'uuid'), asyncHandler(adminSetHidden));
adminPlacesRouter.get('/reports', asyncHandler(adminListReports));
adminPlacesRouter.put('/reports/:id/resolve', validateParam('id', 'uuid'), asyncHandler(adminResolveReport));
adminPlacesRouter.get('/flagged', asyncHandler(adminFlagged));

// Under /api/listings: what shops and places have in common.
export const listingsRouter = Router();
listingsRouter.use(authMiddleware);
listingsRouter.get('/:type/:id/sticker', validateParam('id', 'uuid'), asyncHandler(getSticker));
listingsRouter.get('/:type/:id/sticker.svg', validateParam('id', 'uuid'), asyncHandler(getStickerImage));
listingsRouter.post('/:type/:id/sticker', validateParam('id', 'uuid'), requireAdmin, asyncHandler(replaceSticker));
listingsRouter.post('/:type/:id/photo', validateParam('id', 'uuid'), perPerson('listing-photo', 20, 3600), asyncHandler(mayEditListing), receivePhoto, asyncHandler(setListingPhoto));
listingsRouter.delete('/:type/:id/photo', validateParam('id', 'uuid'), requireAdmin, asyncHandler(removeListingPhoto));
listingsRouter.post('/:type/:id/reports', validateParam('id', 'uuid'), perPerson('listing-report', 10, 3600), asyncHandler(reportListing));

// Under /api/map
export const mapRouter = Router();
mapRouter.get('/', authMiddleware, asyncHandler(getMap));

// Under /api/checkins
export const checkinsRouter = Router();
checkinsRouter.use(authMiddleware);
checkinsRouter.post('/', perPerson('checkin', 20, 60), asyncHandler(checkIn));
checkinsRouter.post('/:id/feedback', validateParam('id', 'uuid'), asyncHandler(giveFeedback));

// Under /api/users/me/points
export const pointsRouter = Router();
pointsRouter.get('/', authMiddleware, asyncHandler(getPoints));

// Public: photos of shops and places, and the page behind a door sticker.
const publicLimit = rateLimit({ name: 'public-places', limit: 120, windowSeconds: 60, key: (req) => req.ip ?? 'unknown' });
export const publicPlacesRouter = Router();
publicPlacesRouter.get('/media/:name', asyncHandler(getMedia));
publicPlacesRouter.get('/p/:code', publicLimit, asyncHandler(stickerPage));
