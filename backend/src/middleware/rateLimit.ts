import { Request, Response, NextFunction } from 'express';
import { getRedis } from '../config/redis';
import { sendError } from '../http/errors';

interface Options {
  name: string;
  limit: number;
  windowSeconds: number;
  // What the limit is counted per. Returning null skips the limit for this request.
  key: (req: Request) => string | null;
}

interface Hit {
  allowed: boolean;
  retryAfter: number;
}

const memory = new Map<string, { count: number; resetAt: number }>();

function hitMemory(key: string, limit: number, windowSeconds: number): Hit {
  const now = Date.now();

  if (memory.size > 10000) {
    for (const [k, entry] of memory) {
      if (entry.resetAt <= now) memory.delete(k);
    }
  }

  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSeconds * 1000 };
    memory.set(key, entry);
  }
  entry.count += 1;

  return {
    allowed: entry.count <= limit,
    retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

async function hit(key: string, limit: number, windowSeconds: number): Promise<Hit> {
  const redis = getRedis();
  if (!redis) return hitMemory(key, limit, windowSeconds);

  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);
    const ttl = await redis.ttl(key);
    return { allowed: count <= limit, retryAfter: ttl > 0 ? ttl : windowSeconds };
  } catch (error) {
    console.error('Rate limit store failed, counting in this process:', error);
    return hitMemory(key, limit, windowSeconds);
  }
}

export function rateLimit(options: Options) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const subject = options.key(req);
    if (subject === null) return next();

    const { allowed, retryAfter } = await hit(
      `rate:${options.name}:${subject}`,
      options.limit,
      options.windowSeconds
    );

    if (!allowed) {
      res.setHeader('Retry-After', retryAfter);
      return sendError(res, 429, 'rate_limited', 'Too many requests');
    }

    next();
  };
}

// For tests: forget every count kept in this process.
export async function resetRateLimits(): Promise<void> {
  memory.clear();
}

const byAddress = (req: Request) => req.ip || 'unknown';
const byEmail = (req: Request) =>
  typeof req.body?.email === 'string' && req.body.email.trim() !== ''
    ? req.body.email.trim().toLowerCase()
    : null;

export const apiRateLimit = rateLimit({ name: 'api', limit: 300, windowSeconds: 60, key: byAddress });

export const loginRateLimit = [
  rateLimit({ name: 'login-email', limit: 10, windowSeconds: 900, key: byEmail }),
  rateLimit({ name: 'login-address', limit: 50, windowSeconds: 900, key: byAddress }),
];

export const registerRateLimit = [
  rateLimit({ name: 'register-address', limit: 10, windowSeconds: 3600, key: byAddress }),
];

export const forgotPasswordRateLimit = [
  rateLimit({ name: 'forgot-email', limit: 10, windowSeconds: 3600, key: byEmail }),
  rateLimit({ name: 'forgot-address', limit: 20, windowSeconds: 3600, key: byAddress }),
];

// Guesses are already capped per reset request (5 tries). This only slows one address
// trying many requests, and it shares nothing with sign-in: a flood of wrong
// passwords must not stop the owner from resetting.
export const resetPasswordRateLimit = [
  rateLimit({ name: 'reset-address', limit: 50, windowSeconds: 900, key: byAddress }),
];
