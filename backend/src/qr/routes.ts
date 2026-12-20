import express, { Router } from 'express';
import { asyncHandler } from '../http/errors';
import { authMiddleware } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { validateParam } from '../middleware/validate';
import { requirePet } from '../pets/access';
import { collarPage, collarPhoto, foundScript, getCollarCode, listFoundReports, replaceCollarCode, reportFound, setCollarPhone } from './collar';
import { cancelVetCode, createVetCode, listVetCodes, vetFile, vetPage } from './vet';

// Under /api/pets/:petId
export const petQrRouter = Router({ mergeParams: true });
petQrRouter.post('/vet-codes', requirePet('manage'), asyncHandler(createVetCode));
petQrRouter.get('/vet-codes', requirePet('manage'), asyncHandler(listVetCodes));
petQrRouter.get('/collar-code', requirePet('view'), asyncHandler(getCollarCode));
petQrRouter.post('/collar-code/replace', requirePet('manage'), asyncHandler(replaceCollarCode));
petQrRouter.put('/collar-code/phone', requirePet('manage'), asyncHandler(setCollarPhone));
petQrRouter.get('/found-reports', requirePet('view'), asyncHandler(listFoundReports));

// Under /api/vet-codes
export const vetCodesRouter = Router();
vetCodesRouter.delete('/:id', authMiddleware, validateParam('id', 'uuid'), asyncHandler(cancelVetCode));

// Public pages, opened by scanning a code. No account.
const publicLimit = rateLimit({ name: 'public-pages', limit: 120, windowSeconds: 60, key: (req) => req.ip ?? 'unknown' });

export const publicQrRouter = Router();
publicQrRouter.get('/v/:token', publicLimit, asyncHandler(vetPage));
publicQrRouter.get('/v/:token/files/:fileId', publicLimit, asyncHandler(vetFile));

// One address may send a few reports about one pet, not a stream of them.
const foundLimit = rateLimit({ name: 'found-report', limit: 5, windowSeconds: 3600, key: (req) => `${req.ip ?? 'unknown'}:${/^[A-Z2-9]{10}$/.test(String(req.params.code)) ? req.params.code : 'invalid'}` });

publicQrRouter.get('/c/found.js', foundScript);
publicQrRouter.get('/c/:code', publicLimit, asyncHandler(collarPage));
publicQrRouter.get('/c/:code/photo', publicLimit, asyncHandler(collarPhoto));
publicQrRouter.post('/c/:code/found', publicLimit, foundLimit, express.urlencoded({ extended: false, limit: '20kb' }), asyncHandler(reportFound));
