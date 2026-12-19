import express from 'express';
import cors from 'cors';

import authRoutes from './auth/routes';
import userRoutes from './users/routes';
import petRoutes from './pets/routes';
import medicalRecordsRoutes from './medical-records/routes';
import reminderRoutes from './reminders/routes';
import storeRoutes from './stores/routes';
import notificationRoutes from './notifications/routes';
import { apiRateLimit } from './middleware/rateLimit';
import { env } from './config/env';

export function createApp(): express.Express {
  const app = express();

  app.use(cors({
    origin: env.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static('uploads'));

  app.use('/api', apiRateLimit);

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/pets', petRoutes);
  app.use('/api/medical', medicalRecordsRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/stores', storeRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
