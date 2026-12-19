import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';

export function signToken(user: { id: string; role: string }): string {
  return jwt.sign({ userId: user.id, role: user.role }, env.jwtSecret, { expiresIn: '7d' });
}

export const MIN_PASSWORD_LENGTH = 8;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const register = async (req: Request, res: Response) => {
  const email = normaliseEmail(req.body.email);
  const { password, locale } = req.body;

  if (req.body.accepted_terms !== true) {
    return sendError(res, 400, 'terms_required', 'The privacy terms must be accepted');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return sendError(res, 400, 'weak_password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [email]);
    if (existing.rows.length > 0) {
      return sendError(res, 400, 'email_taken', 'Email already registered');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (email, password, role, terms_accepted_at, terms_version, locale)
       VALUES ($1, $2, 'owner', NOW(), $3, $4) RETURNING id, email, role`,
      [email, hashedPassword, env.termsVersion, locale || null]
    );

    const user = result.rows[0];
    res.status(201).json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    console.error('Registration failed:', error);
    sendError(res, 500, 'server_error', 'Registration failed');
  }
};

export const login = async (req: Request, res: Response) => {
  const email = normaliseEmail(req.body.email);
  const { password } = req.body;

  try {
    const result = await pool.query('SELECT id, email, password, role FROM users WHERE lower(email) = $1', [email]);
    const user = result.rows[0];

    const valid = user && user.password ? await bcrypt.compare(password, user.password) : false;
    if (!valid) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid credentials');
    }

    res.json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    console.error('Login failed:', error);
    sendError(res, 500, 'server_error', 'Login failed');
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  res.json({ message: 'If the email exists, a reset link will be sent' });
};
