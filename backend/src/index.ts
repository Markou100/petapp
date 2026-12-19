import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import authRoutes from './auth/routes';
import userRoutes from './users/routes';
import petRoutes from './pets/routes';
import medicalRecordsRoutes from './medical-records/routes';
import reminderRoutes from './reminders/routes';
import storeRoutes from './stores/routes';
import notificationRoutes from './notifications/routes';

import { initializeRedis } from './config/redis';
import { apiRateLimit } from './middleware/rateLimit';

const app = express();

// CORS configuration
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static('uploads'));

// Apply rate limiting to API routes
app.use('/api', apiRateLimit);


app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/pets', petRoutes);
app.use('/api/medical', medicalRecordsRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/notifications', notificationRoutes);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;

let server: ReturnType<typeof app.listen> | undefined;

// Initialize services and start server
async function start() {
  try {
    // Initialize Redis (optional - continues without it)
    await initializeRedis();

    server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  if (!server) process.exit(0);
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
