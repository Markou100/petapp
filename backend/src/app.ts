import express from 'express';
import cors from 'cors';
import compression from 'compression';

import authRoutes from './auth/routes';
import userRoutes from './users/routes';
import petRoutes from './pets/routes';
import { invitationsRouter } from './pets/sharing-routes';
import fileRoutes from './files/routes';
import { devicesRouter, notificationSettingsRouter } from './push/routes';
import { timelineRouter } from './timeline/routes';
import reminderRoutes from './reminders/routes';
import { publicQrRouter, vetCodesRouter } from './qr/routes';
import { sendUnavailable } from './qr/pages';
import { adminShopsRouter, offersRouter, reachRouter, shopOffersRouter, shopsRouter, wishesRouter } from './shops/routes';
import notificationRoutes from './notifications/routes';
import { adminPlacesRouter, checkinsRouter, listingsRouter, mapRouter, pointsRouter, publicPlacesRouter } from './places/routes';
import { helpRouter, lostRouter, publicLostRouter } from './lost/routes';
import { adminFoundPostsRouter, foundPostsRouter } from './lost/found-posts';
import { apiRateLimit } from './middleware/rateLimit';
import { env } from './config/env';
import { sendError } from './http/errors';

export function createApp(): express.Express {
  const app = express();

  // How many proxies sit in front of the server; decides which address req.ip reports.
  app.set('trust proxy', env.trustProxy);

  app.use(cors({
    origin: env.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  // Large answers (a long timeline, the map) travel compressed: on a phone network the
  // data in flight is most of the wait. Pictures and PDFs are already compressed.
  app.use(compression({ threshold: 1024, filter: (req, res) => /json|text|javascript|svg/.test(String(res.getHeader('Content-Type') ?? '')) }));

  app.use(express.json({ limit: '10mb' }));

  app.use('/api', apiRateLimit);

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users/me/offer-reach', reachRouter);
  app.use('/api/users/me/points', pointsRouter);
  app.use('/api/users/me/help', helpRouter);
  app.use('/api/lost', lostRouter);
  app.use('/api/found-posts', foundPostsRouter);
  app.use('/api/admin', adminFoundPostsRouter);
  app.use('/api/users', userRoutes);
  app.use('/api/pets', petRoutes);
  app.use('/api/invitations', invitationsRouter);
  app.use('/api/files', fileRoutes);
  app.use('/api/devices', devicesRouter);
  app.use('/api/notification-settings', notificationSettingsRouter);
  app.use('/api/timeline', timelineRouter);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/vet-codes', vetCodesRouter);
  app.use('/api/shops', shopsRouter);
  app.use('/api/admin', adminShopsRouter);
  app.use('/api/admin', adminPlacesRouter);
  app.use('/api/listings', listingsRouter);
  app.use('/api/map', mapRouter);
  app.use('/api/checkins', checkinsRouter);
  app.use('/api/shop-offers', shopOffersRouter);
  app.use('/api/offers', offersRouter);
  app.use('/api/wishes', wishesRouter);
  app.use('/api/notifications', notificationRoutes);

  app.use('/api', (req, res) => {
    sendError(res, 404, 'not_found', 'Not found');
  });

  // Pages opened by scanning a code. Anything else under them is simply not available.
  app.use(publicQrRouter);
  app.use(publicPlacesRouter);
  app.use(publicLostRouter);
  app.use(['/v', '/c', '/p', '/l', '/media'], (req, res) => sendUnavailable(req, res));

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    sendError(res, 500, 'server_error', 'Internal server error');
  });

  return app;
}
