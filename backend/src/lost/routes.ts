import express, { Router } from 'express';
import { asyncHandler } from '../http/errors';
import { rateLimit } from '../middleware/rateLimit';
import { requirePet } from '../pets/access';
import { lostPage, lostPhoto, lostPoster, reportSighting } from './page';
import { getLost, markFound, markLost } from './reports';

// Under /api/pets/:petId
export const petLostRouter = Router({ mergeParams: true });
petLostRouter.get('/lost', requirePet('view'), asyncHandler(getLost));
petLostRouter.post('/lost', requirePet('manage'), asyncHandler(markLost));
petLostRouter.post('/lost/found', requirePet('manage'), asyncHandler(markFound));

const shaped = (token: unknown) => (/^[A-Za-z0-9_-]{22}$/.test(String(token)) ? String(token) : 'invalid');
const publicLimit = rateLimit({ name: 'public-lost', limit: 120, windowSeconds: 60, key: (req) => req.ip ?? 'unknown' });
// One address may send a few sightings of one pet, not a stream of them.
const sightingLimit = rateLimit({ name: 'sighting', limit: 5, windowSeconds: 3600, key: (req) => `${req.ip ?? 'unknown'}:${shaped(req.params.token)}` });

// Public: the page behind a poster or a post.
export const publicLostRouter = Router();
publicLostRouter.get('/l/:token', publicLimit, asyncHandler(lostPage));
publicLostRouter.get('/l/:token/photo', publicLimit, asyncHandler(lostPhoto));
publicLostRouter.get('/l/:token/poster', publicLimit, asyncHandler(lostPoster));
publicLostRouter.post('/l/:token/sighting', publicLimit, sightingLimit, express.urlencoded({ extended: false, limit: '20kb' }), asyncHandler(reportSighting));
