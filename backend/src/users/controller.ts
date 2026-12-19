import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';

export const getProfile = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, email, role, name, clinic_name, contact_info, created_at FROM users WHERE id = $1',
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
  const { name, clinic_name, contact_info } = req.body;

  try {
    const result = await pool.query(
      `UPDATE users SET name = COALESCE($1, name), clinic_name = COALESCE($2, clinic_name),
       contact_info = COALESCE($3, contact_info), updated_at = NOW() WHERE id = $4
       RETURNING id, email, role, name, clinic_name, contact_info`,
      [name, clinic_name, contact_info, req.userId]
    );

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
};
