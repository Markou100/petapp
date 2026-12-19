import Redis from 'ioredis';
import { pool } from '../config/db';

let redis: Redis | null = null;

// Cache TTLs in seconds
const TTL = {
  HOT_POSTS: 60,           // 1 minute for hot posts
  CATEGORIES: 300,         // 5 minutes for categories
  USER_PROFILE: 120,       // 2 minutes for profiles
  POST_DETAIL: 60,         // 1 minute for post details
  VOTE_COUNTS: 30,         // 30 seconds for vote counts
  TRENDING_TAGS: 300,      // 5 minutes for trending tags
};

// Cache keys
const KEYS = {
  HOT_POSTS: (page: number, category?: string) =>
    `posts:hot:${category || 'all'}:${page}`,
  NEW_POSTS: (page: number, category?: string) =>
    `posts:new:${category || 'all'}:${page}`,
  CATEGORIES: 'categories:all',
  USER_PROFILE: (id: string) => `user:${id}:profile`,
  POST: (id: string) => `post:${id}`,
  POST_VOTES: (id: string) => `post:${id}:votes`,
  TRENDING_TAGS: 'tags:trending',
  RATE_LIMIT: (ip: string, action: string) => `rate:${action}:${ip}`,
};

export async function initializeRedis(): Promise<void> {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    console.log('Redis URL not configured, caching disabled');
    return;
  }

  try {
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    await redis.connect();
    console.log('Redis cache initialized');

    redis.on('error', (err) => {
      console.error('Redis error:', err);
    });

    redis.on('reconnecting', () => {
      console.log('Redis reconnecting...');
    });
  } catch (error) {
    console.warn('Redis connection failed, caching disabled:', error);
    redis = null;
  }
}

export function getRedis(): Redis | null {
  return redis;
}

// Generic cache get/set
export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!redis) return null;

  try {
    const data = await redis.get(key);
    return data ? JSON.parse(data) : null;
  } catch (error) {
    console.error('Cache get error:', error);
    return null;
  }
}

export async function cacheSet(key: string, data: any, ttl: number): Promise<void> {
  if (!redis) return;

  try {
    await redis.setex(key, ttl, JSON.stringify(data));
  } catch (error) {
    console.error('Cache set error:', error);
  }
}

export async function cacheDelete(key: string): Promise<void> {
  if (!redis) return;

  try {
    await redis.del(key);
  } catch (error) {
    console.error('Cache delete error:', error);
  }
}

export async function cacheDeletePattern(pattern: string): Promise<void> {
  if (!redis) return;

  try {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (error) {
    console.error('Cache delete pattern error:', error);
  }
}

// Specific cache functions

export async function getCachedCategories(): Promise<any[] | null> {
  const cached = await cacheGet<any[]>(KEYS.CATEGORIES);
  if (cached) return cached;

  // Fetch from DB and cache
  const result = await pool.query(
    'SELECT * FROM community_categories WHERE is_active = TRUE ORDER BY sort_order ASC'
  );

  await cacheSet(KEYS.CATEGORIES, result.rows, TTL.CATEGORIES);
  return result.rows;
}

export async function getCachedHotPosts(
  page: number,
  categorySlug?: string,
  userId?: string
): Promise<any[] | null> {
  // For authenticated users, don't use cache (need user-specific vote data)
  if (userId) return null;

  return cacheGet<any[]>(KEYS.HOT_POSTS(page, categorySlug));
}

export async function setCachedHotPosts(
  page: number,
  posts: any[],
  categorySlug?: string
): Promise<void> {
  await cacheSet(KEYS.HOT_POSTS(page, categorySlug), posts, TTL.HOT_POSTS);
}

export async function invalidatePostsCache(categorySlug?: string): Promise<void> {
  await cacheDeletePattern(`posts:*:${categorySlug || 'all'}:*`);
  await cacheDeletePattern('posts:*:all:*');
}

export async function getCachedPost(postId: string): Promise<any | null> {
  return cacheGet<any>(KEYS.POST(postId));
}

export async function setCachedPost(postId: string, post: any): Promise<void> {
  await cacheSet(KEYS.POST(postId), post, TTL.POST_DETAIL);
}

export async function invalidatePostCache(postId: string): Promise<void> {
  await cacheDelete(KEYS.POST(postId));
  await cacheDeletePattern('posts:*');
}

// Vote counts cache (updated frequently)
export async function getCachedVoteCounts(
  postId: string
): Promise<{ upvotes: number; downvotes: number } | null> {
  return cacheGet(KEYS.POST_VOTES(postId));
}

export async function updateVoteCountsCache(
  postId: string,
  upvotes: number,
  downvotes: number
): Promise<void> {
  await cacheSet(KEYS.POST_VOTES(postId), { upvotes, downvotes }, TTL.VOTE_COUNTS);
}

// Rate limiting
export async function checkRateLimit(
  ip: string,
  action: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
  if (!redis) {
    return { allowed: true, remaining: limit, resetIn: 0 };
  }

  const key = KEYS.RATE_LIMIT(ip, action);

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

// Atomic vote update with Redis
export async function atomicVoteUpdate(
  postId: string,
  previousVote: string | null,
  newVote: string | null
): Promise<{ upvotes: number; downvotes: number }> {
  if (!redis) {
    // Fallback to direct DB update
    const result = await pool.query(
      'SELECT upvotes, downvotes FROM community_posts WHERE id = $1',
      [postId]
    );
    return result.rows[0];
  }

  const key = KEYS.POST_VOTES(postId);

  // Use Redis transaction for atomic update
  const multi = redis.multi();

  // Remove previous vote effect
  if (previousVote === 'up') {
    multi.hincrby(key, 'upvotes', -1);
  } else if (previousVote === 'down') {
    multi.hincrby(key, 'downvotes', -1);
  }

  // Apply new vote effect
  if (newVote === 'up') {
    multi.hincrby(key, 'upvotes', 1);
  } else if (newVote === 'down') {
    multi.hincrby(key, 'downvotes', 1);
  }

  multi.expire(key, TTL.VOTE_COUNTS);

  await multi.exec();

  // Get current values
  const values = await redis.hgetall(key);
  return {
    upvotes: parseInt(values.upvotes || '0', 10),
    downvotes: parseInt(values.downvotes || '0', 10),
  };
}

// Leaderboard for trending posts
export async function updateTrendingScore(
  postId: string,
  score: number
): Promise<void> {
  if (!redis) return;

  await redis.zadd('posts:trending', score, postId);
  // Keep only top 1000 trending posts
  await redis.zremrangebyrank('posts:trending', 0, -1001);
}

export async function getTrendingPostIds(limit: number = 50): Promise<string[]> {
  if (!redis) return [];

  return redis.zrevrange('posts:trending', 0, limit - 1);
}

// Online users tracking
export async function trackOnlineUser(userId: string): Promise<void> {
  if (!redis) return;

  await redis.zadd('users:online', Date.now(), userId);
  // Remove users inactive for more than 5 minutes
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  await redis.zremrangebyscore('users:online', 0, fiveMinutesAgo);
}

export async function getOnlineUsersCount(): Promise<number> {
  if (!redis) return 0;

  return redis.zcard('users:online');
}

export async function isUserOnline(userId: string): Promise<boolean> {
  if (!redis) return false;

  const score = await redis.zscore('users:online', userId);
  if (!score) return false;

  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  return parseInt(score, 10) > fiveMinutesAgo;
}
