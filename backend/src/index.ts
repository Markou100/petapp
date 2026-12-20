import { env } from './config/env';
import { createApp } from './app';
import { initializeRedis } from './config/redis';
import { pool } from './config/db';
import { startDispatcher } from './push/dispatcher';
import { createFcmSender } from './push/fcm';
import { purgeReportLocations } from './qr/collar';

let stopDispatcher: (() => void) | undefined;
let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;

async function start() {
  try {
    // Redis is optional; the server continues without it
    await initializeRedis();

    server = createApp().listen(env.port, () => {
      console.log(`Server running on port ${env.port}`);
    });

    // Sends queued notifications. Without Firebase settings they wait.
    if (!env.firebase) console.log('Firebase is not configured; notifications wait in the queue and are dropped after two days');
    // Where finders were is removed after 30 days.
    setInterval(() => purgeReportLocations(pool).catch((error) => console.error('Location clean-up failed:', error.message)), 3600_000).unref();
    stopDispatcher = startDispatcher(pool, env.firebase ? createFcmSender(env.firebase) : null);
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
  stopDispatcher?.();
  if (!server) process.exit(0);
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
