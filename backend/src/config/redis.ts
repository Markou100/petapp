import Redis from 'ioredis';
import { env } from './env';

let redis: Redis | null = null;

export async function initializeRedis(): Promise<void> {
  const redisUrl = env.redisUrl;

  if (!redisUrl) {
    console.log('Redis URL not configured, rate limiting disabled');
    return;
  }

  try {
    redis = new Redis(redisUrl, {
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
    console.warn('Redis connection failed, rate limiting disabled:', error);
    redis = null;
  }
}

export async function checkRateLimit(
  ip: string,
  action: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
  if (!redis) {
    return { allowed: true, remaining: limit, resetIn: 0 };
  }

  const key = `rate:${action}:${ip}`;

  try {
    const current = await redis.incr(key);

    if (current === 1) {
      await redis.expire(key, windowSeconds);
    }

    const ttl = await redis.ttl(key);
    const remaining = Math.max(0, limit - current);

    return {
      allowed: current <= limit,
      remaining,
      resetIn: ttl > 0 ? ttl : windowSeconds,
    };
  } catch (error) {
    console.error('Rate limit check error:', error);
    return { allowed: true, remaining: limit, resetIn: 0 };
  }
}
