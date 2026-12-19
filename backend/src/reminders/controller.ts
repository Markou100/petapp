import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { petRole } from '../pets/access';

export const createReminder = async (req: AuthRequest, res: Response) => {
  const { title, date, pet_id } = req.body;

  if (!title || !date) {
    return res.status(400).json({ error: 'Title and date required' });
  }

  try {
    // A reminder may only point at a pet its author can see.
    if (pet_id && !(await petRole(pool, req.userId!, pet_id))) {
      return sendError(res, 404, 'not_found', 'Not found');
    }

    const result = await pool.query(
      `INSERT INTO reminders (user_id, pet_id, title, date) VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.userId, pet_id, title, date]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create reminder' });
  }
};

export const getReminders = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      // A pet's name is shown only while the person still shares that pet.
      `SELECT r.*, p.name as pet_name FROM reminders r
       LEFT JOIN pets p ON r.pet_id = p.id
         AND EXISTS (SELECT 1 FROM pet_members m WHERE m.pet_id = p.id AND m.user_id = r.user_id)
       WHERE r.user_id = $1
         AND (r.pet_id IS NULL OR p.id IS NOT NULL)
       ORDER BY r.date ASC`,
      [req.userId]
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get reminders' });
  }
};

export const deleteReminder = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query('DELETE FROM reminders WHERE id = $1 AND user_id = $2 RETURNING id', [
      req.params.id,
      req.userId,
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Reminder not found' });
    }

    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete reminder' });
  }
};

export const getDueVaccinations = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT e.id, e.pet_id, e.title AS vaccine_name, e.entry_date AS date_administered, e.next_due_date,
              p.name AS pet_name
       FROM timeline_entries e
       JOIN pets p ON e.pet_id = p.id
       JOIN pet_members m ON m.pet_id = p.id AND m.user_id = $1
       WHERE e.type = 'vaccination' AND e.next_due_date IS NOT NULL
       AND e.next_due_date <= CURRENT_DATE + INTERVAL '30 days'
       ORDER BY e.next_due_date ASC`,
      [req.userId]
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get due vaccinations' });
  }
};
