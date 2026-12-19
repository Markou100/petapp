import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';

let io: Server;

// Room types for subscriptions
export const ROOMS = {
  FEED: 'feed',
  CATEGORY: (id: string) => `category:${id}`,
  POST: (id: string) => `post:${id}`,
  USER: (id: string) => `user:${id}`,
  FOLLOWING: (id: string) => `following:${id}`,
};

// Event types
export const EVENTS = {
  // Posts
  NEW_POST: 'new_post',
  POST_UPDATED: 'post_updated',
  POST_DELETED: 'post_deleted',
  POST_VOTE_UPDATE: 'post_vote_update',

  // Comments
  NEW_COMMENT: 'new_comment',
  COMMENT_UPDATED: 'comment_updated',
  COMMENT_DELETED: 'comment_deleted',
  COMMENT_VOTE_UPDATE: 'comment_vote_update',

  // User
  NEW_FOLLOWER: 'new_follower',
  KARMA_UPDATE: 'karma_update',

  // Notifications
  NOTIFICATION: 'notification',
};

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userName?: string;
}

export async function initializeSocket(httpServer: HttpServer): Promise<Server> {
  // Create Socket.io server with CORS
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    transports: ['websocket', 'polling'],
  });

  // Setup Redis adapter for horizontal scaling (if Redis is available)
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    try {
      const pubClient = createClient({ url: redisUrl });
      const subClient = pubClient.duplicate();

      await Promise.all([pubClient.connect(), subClient.connect()]);

      io.adapter(createAdapter(pubClient, subClient));
      console.log('Socket.io Redis adapter initialized');
    } catch (error) {
      console.warn('Redis not available, running in single-instance mode:', error);
    }
  } else {
    console.log('Socket.io running in single-instance mode (no Redis URL)');
  }

  // Authentication middleware
  io.use(async (socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;

    if (!token) {
      // Allow anonymous connections for public feed
      return next();
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key') as any;
      socket.userId = decoded.id;
      socket.userName = decoded.name;
      next();
    } catch (error) {
      // Allow connection but without auth
      next();
    }
  });

  // Connection handler
  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log(`Client connected: ${socket.id}, userId: ${socket.userId || 'anonymous'}`);

    // Auto-join the main feed room
    socket.join(ROOMS.FEED);

    // Join user-specific room if authenticated
    if (socket.userId) {
      socket.join(ROOMS.USER(socket.userId));

      // Join following feed room
      socket.join(ROOMS.FOLLOWING(socket.userId));
    }

    // Subscribe to a category
    socket.on('subscribe:category', (categoryId: string) => {
      socket.join(ROOMS.CATEGORY(categoryId));
      console.log(`${socket.id} subscribed to category ${categoryId}`);
    });

    // Unsubscribe from a category
    socket.on('unsubscribe:category', (categoryId: string) => {
      socket.leave(ROOMS.CATEGORY(categoryId));
    });

    // Subscribe to a post (for real-time comments)
    socket.on('subscribe:post', (postId: string) => {
      socket.join(ROOMS.POST(postId));
      console.log(`${socket.id} subscribed to post ${postId}`);
    });

    // Unsubscribe from a post
    socket.on('unsubscribe:post', (postId: string) => {
      socket.leave(ROOMS.POST(postId));
    });

    // Handle typing indicator (for comments)
    socket.on('typing:start', (postId: string) => {
      if (socket.userId) {
        socket.to(ROOMS.POST(postId)).emit('user_typing', {
          userId: socket.userId,
          userName: socket.userName,
          postId,
        });
      }
    });

    socket.on('typing:stop', (postId: string) => {
      if (socket.userId) {
        socket.to(ROOMS.POST(postId)).emit('user_stopped_typing', {
          userId: socket.userId,
          postId,
        });
      }
    });

    // Disconnect handler
    socket.on('disconnect', (reason) => {
      console.log(`Client disconnected: ${socket.id}, reason: ${reason}`);
    });
  });

  return io;
}

// Get the Socket.io instance
export function getIO(): Server {
  if (!io) {
    throw new Error('Socket.io not initialized');
  }
  return io;
}

// Emit to the main feed
export function emitToFeed(event: string, data: any) {
  if (io) {
    io.to(ROOMS.FEED).emit(event, data);
  }
}

// Emit to a specific category
export function emitToCategory(categoryId: string, event: string, data: any) {
  if (io) {
    io.to(ROOMS.CATEGORY(categoryId)).emit(event, data);
  }
}

// Emit to a specific post room
export function emitToPost(postId: string, event: string, data: any) {
  if (io) {
    io.to(ROOMS.POST(postId)).emit(event, data);
  }
}

// Emit to a specific user
export function emitToUser(userId: string, event: string, data: any) {
  if (io) {
    io.to(ROOMS.USER(userId)).emit(event, data);
  }
}

// Emit to followers of a user
export async function emitToFollowers(userId: string, event: string, data: any) {
  if (io) {
    // Get all followers
    const result = await pool.query(
      'SELECT follower_id FROM user_follows WHERE following_id = $1',
      [userId]
    );

    result.rows.forEach((row) => {
      io.to(ROOMS.USER(row.follower_id)).emit(event, data);
    });
  }
}

// Broadcast vote update (optimized for high traffic)
export function broadcastVoteUpdate(
  type: 'post' | 'comment',
  id: string,
  upvotes: number,
  downvotes: number,
  postId?: string
) {
  if (io) {
    const event = type === 'post' ? EVENTS.POST_VOTE_UPDATE : EVENTS.COMMENT_VOTE_UPDATE;
    const data = { id, upvotes, downvotes, score: upvotes - downvotes };

    if (type === 'post') {
      emitToFeed(event, data);
    } else if (postId) {
      emitToPost(postId, event, data);
    }
  }
}

// Get connected clients count
export function getConnectedClientsCount(): number {
  if (io) {
    return io.engine.clientsCount;
  }
  return 0;
}

// Get room size
export async function getRoomSize(room: string): Promise<number> {
  if (io) {
    const sockets = await io.in(room).fetchSockets();
    return sockets.length;
  }
  return 0;
}
