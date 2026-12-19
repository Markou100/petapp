import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';

import authRoutes from './auth/routes';
import userRoutes from './users/routes';
import petRoutes from './pets/routes';
import medicalRecordsRoutes from './medical-records/routes';
import reminderRoutes from './reminders/routes';
import vetConnectionRoutes from './vet-connections/routes';
import chatRoutes from './chat/routes';
import storeRoutes from './stores/routes';
import vetRoutes from './vets/routes';
import appointmentRoutes from './appointments/routes';
import notificationRoutes from './notifications/routes';
import communityRoutes from './community/routes';

import { initializeSocket, getConnectedClientsCount } from './realtime/socket';
import { initializeRedis, getOnlineUsersCount } from './realtime/cache';
import { apiRateLimit } from './middleware/rateLimit';

const app = express();
const server = http.createServer(app);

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

// Health check endpoint
app.get('/health', async (req, res) => {
  const onlineUsers = await getOnlineUsersCount();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    connections: getConnectedClientsCount(),
    onlineUsers,
  });
});

// Stats endpoint for monitoring
app.get('/stats', async (req, res) => {
  const onlineUsers = await getOnlineUsersCount();
  res.json({
    websocketConnections: getConnectedClientsCount(),
    onlineUsers,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/pets', petRoutes);
app.use('/api/medical', medicalRecordsRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/vet', vetConnectionRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/vets', vetRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/community', communityRoutes);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;

// Initialize services and start server
async function start() {
  try {
    // Initialize Redis (optional - continues without it)
    await initializeRedis();

    // Initialize Socket.io
    await initializeSocket(server);

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`WebSocket server ready`);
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
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
