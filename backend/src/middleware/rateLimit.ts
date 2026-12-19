import { Request, Response, NextFunction } from 'express';
import { checkRateLimit } from '../realtime/cache';

// Rate limit configurations
const LIMITS = {
  // General API calls
  api: { limit: 100, window: 60 },           // 100 requests per minute

  // Posts
  createPost: { limit: 10, window: 3600 },   // 10 posts per hour
  vote: { limit: 60, window: 60 },           // 60 votes per minute

  // Comments
  createComment: { limit: 30, window: 60 },  // 30 comments per minute

  // Auth
  login: { limit: 5, window: 300 },          // 5 login attempts per 5 minutes
  register: { limit: 3, window: 3600 },      // 3 registrations per hour per IP

  // Search
  search: { limit: 30, window: 60 },         // 30 searches per minute

  // Reports
  report: { limit: 10, window: 3600 },       // 10 reports per hour
};

type RateLimitAction = keyof typeof LIMITS;

function getClientIP(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function rateLimit(action: RateLimitAction) {
  const config = LIMITS[action];

  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIP(req);
    const { allowed, remaining, resetIn } = await checkRateLimit(
      ip,
      action,
      config.limit,
      config.window
    );

    // Set rate limit headers
    res.setHeader('X-RateLimit-Limit', config.limit);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + resetIn);

    if (!allowed) {
      return res.status(429).json({
        error: 'Too many requests',
        message: `Rate limit exceeded. Try again in ${resetIn} seconds.`,
        retryAfter: resetIn,
      });
    }

    next();
  };
}

// Specific rate limiters
export const apiRateLimit = rateLimit('api');
export const createPostRateLimit = rateLimit('createPost');
export const voteRateLimit = rateLimit('vote');
export const createCommentRateLimit = rateLimit('createComment');
export const loginRateLimit = rateLimit('login');
export const registerRateLimit = rateLimit('register');
export const searchRateLimit = rateLimit('search');
export const reportRateLimit = rateLimit('report');
