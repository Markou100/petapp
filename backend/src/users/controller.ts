import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { deleteAccount, exportAccount } from './account';

export const getProfile = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, email, role, name, contact_info, created_at, password IS NOT NULL AS has_password FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get profile' });
  }
};

export const updateProfile = async (req: AuthRequest, res: Response) => {
  const { name, contact_info } = req.body;

  try {
    const result = await pool.query(
      `UPDATE users SET name = COALESCE($1, name),
       contact_info = COALESCE($2, contact_info), updated_at = NOW() WHERE id = $3
       RETURNING id, email, role, name, contact_info`,
      [name, contact_info, req.userId]
    );

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
};

export const exportMyAccount = async (req: AuthRequest, res: Response) => {
  try {
    const data = await exportAccount(pool, req.userId!);
    res.setHeader('Content-Disposition', 'attachment; filename="petapp-export.json"');
    res.json(data);
  } catch (error) {
    console.error('Account export failed:', (error as Error).message);
    sendError(res, 500, 'server_error', 'Failed to export account');
  }
};

export const deleteMyAccount = async (req: AuthRequest, res: Response) => {
  try {
    const found = await pool.query('SELECT email, password, role FROM users WHERE id = $1', [req.userId]);
    const user = found.rows[0];

    if (user.role === 'admin') {
      return sendError(res, 403, 'forbidden', 'An admin account cannot be deleted here');
    }

    if (user.password) {
      const given = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!(await bcrypt.compare(given, user.password))) {
        return sendError(res, 401, 'invalid_credentials', 'Invalid credentials');
      }
    } else {
      const confirm = typeof req.body?.confirm_email === 'string' ? req.body.confirm_email.trim().toLowerCase() : '';
      if (confirm !== user.email.toLowerCase()) {
        return sendError(res, 400, 'validation_failed', 'confirm_email must match the account email');
      }
    }

    await deleteAccount(pool, req.userId!);
    res.status(204).send();
  } catch (error) {
    console.error('Account deletion failed:', (error as Error).message);
    sendError(res, 500, 'server_error', 'Failed to delete account');
  }
};
