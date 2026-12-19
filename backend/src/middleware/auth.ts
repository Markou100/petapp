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

// Requires a signed-in user and also notes the approved store they own, if any.
export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const session = await readSession(req);
    if (!session) return sendError(res, 401, 'invalid_token', 'Invalid token');

    const storeResult = await pool.query(
      'SELECT id FROM stores WHERE owner_id = $1 AND status = $2',
      [session.id, 'approved']
    );
    attach(req, session, storeResult.rows[0]?.id);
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

// Require store owner (either owns a store or is admin)
export const requireStoreOwner = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return sendError(res, 401, 'invalid_token', 'Not authenticated');
  }

  // Admins can manage any store
  if (req.user.role === 'admin') {
    return next();
  }

  // Check if user owns any store
  const storeId = req.body.store_id || req.params.store_id;

  if (storeId) {
    const storeResult = await pool.query(
      'SELECT owner_id FROM stores WHERE id = $1',
      [storeId]
    );

    if (storeResult.rows.length > 0 && storeResult.rows[0].owner_id === req.user.id) {
      return next();
    }
  }

  // For product operations, check if user owns the product's store
  const productId = req.params.id;
  if (productId && req.path.includes('/products')) {
    const productResult = await pool.query(
      `SELECT s.owner_id FROM products p
       JOIN stores s ON p.store_id = s.id
       WHERE p.id = $1`,
      [productId]
    );

    if (productResult.rows.length > 0 && productResult.rows[0].owner_id === req.user.id) {
      return next();
    }
  }

  // If user owns any approved store, allow creating products
  if (req.user.store_id) {
    return next();
  }

  return sendError(res, 403, 'forbidden', 'Store owner access required');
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
