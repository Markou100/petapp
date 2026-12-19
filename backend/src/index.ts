import 'dotenv/config';
import { createApp } from './app';
import { initializeRedis } from './config/redis';

const PORT = process.env.PORT || 3000;

let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;

async function start() {
  try {
    // Redis is optional; the server continues without it
    await initializeRedis();

    server = createApp().listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  if (!server) process.exit(0);
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
