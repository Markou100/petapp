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

// Basic authentication middleware
export const authMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return sendError(res, 401, 'invalid_token', 'No token provided');
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string; role: string };
    req.userId = decoded.userId;
    req.userRole = decoded.role;
    next();
  } catch {
    return sendError(res, 401, 'invalid_token', 'Invalid token');
  }
};

// Enhanced authenticate middleware with full user object
export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return sendError(res, 401, 'invalid_token', 'No token provided');
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string; role: string };

    // Get user details
    const userResult = await pool.query(
      'SELECT id, email, role FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0) {
      return sendError(res, 401, 'invalid_token', 'Invalid token');
    }

    // Check if user owns a store
    const storeResult = await pool.query(
      'SELECT id FROM stores WHERE owner_id = $1 AND status = $2',
      [decoded.userId, 'approved']
    );

    req.userId = decoded.userId;
    req.userRole = decoded.role;
    req.user = {
      id: userResult.rows[0].id,
      email: userResult.rows[0].email,
      role: userResult.rows[0].role || decoded.role,
      store_id: storeResult.rows.length > 0 ? storeResult.rows[0].id : undefined
    };

    next();
  } catch (error) {
    console.error('Auth error:', error);
    return sendError(res, 401, 'invalid_token', 'Invalid token');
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

// Optional auth - doesn't fail if no token, but adds user if present
export const optionalAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string; role: string };
    req.userId = decoded.userId;
    req.userRole = decoded.role;
    req.user = {
      id: decoded.userId,
      email: '',
      role: decoded.role
    };
  } catch {
    // Token invalid, continue without auth
  }

  next();
};
