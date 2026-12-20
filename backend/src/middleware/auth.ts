import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';

export interface AuthRequest extends Request {
  userId?: string;
  userRole?: string;
  user?: {
    id: string;
    email: string;
    role: string;
    store_id?: string;
  };
}

interface Session {
  id: string;
  email: string;
  role: string;
}

// Checks the token and the account behind it. Returns null for anything not acceptable:
// a bad or expired token, a deleted account, or a session ended by a password change.
async function readSession(req: Request): Promise<Session | null> {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return null;

  let decoded: { userId: string; iat?: number };
  try {
    decoded = jwt.verify(token, env.jwtSecret) as { userId: string; iat?: number };
  } catch {
    return null;
  }

  const result = await pool.query(
    'SELECT id, email, role, tokens_valid_after FROM users WHERE id = $1',
    [decoded.userId]
  );
  const user = result.rows[0];
  if (!user) return null;

  const issuedAt = (decoded.iat || 0) * 1000;
  if (issuedAt < user.tokens_valid_after.getTime()) return null;

  return { id: user.id, email: user.email, role: user.role };
}

function attach(req: AuthRequest, session: Session, storeId?: string) {
  req.userId = session.id;
  req.userRole = session.role;
  req.user = { id: session.id, email: session.email, role: session.role, store_id: storeId };
}

// Requires a signed-in user.
export const authMiddleware = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const session = await readSession(req);
    if (!session) return sendError(res, 401, 'invalid_token', 'Invalid token');
    attach(req, session);
    next();
  } catch (error) {
    next(error);
  }
};

// Require admin role
export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== 'admin') {
    return sendError(res, 403, 'forbidden', 'Admin access required');
  }
  next();
};


// Adds the user when a valid token is present; continues without one otherwise.
export const optionalAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const session = await readSession(req);
    if (session) attach(req, session);
    next();
  } catch (error) {
    next(error);
  }
};
