import { env } from './config/env';
import { createApp } from './app';
import { initializeRedis } from './config/redis';

let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;

async function start() {
  try {
    // Redis is optional; the server continues without it
    await initializeRedis();

    server = createApp().listen(env.port, () => {
      console.log(`Server running on port ${env.port}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();

// A bug in one request must not stop the server for everyone.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason instanceof Error ? reason.message : reason);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  if (!server) process.exit(0);
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
