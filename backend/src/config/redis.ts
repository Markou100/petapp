import Redis from 'ioredis';
import { env } from './env';

let redis: Redis | null = null;

// Redis is optional. With it, limits are shared between server instances.
export async function initializeRedis(): Promise<void> {
  if (!env.redisUrl) {
    console.log('Redis URL not configured; limits are counted in this process');
    return;
  }

  try {
    redis = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    await redis.connect();
    console.log('Redis initialized');

    redis.on('error', (err) => {
      console.error('Redis error:', err);
    });
  } catch (error) {
    console.warn('Redis connection failed; limits are counted in this process:', error);
    redis = null;
  }
}

export function getRedis(): Redis | null {
  return redis;
}
