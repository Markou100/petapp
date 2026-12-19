import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';

const canAccessPet = async (petId: string, userId: string): Promise<boolean> => {
  const result = await pool.query(
    `SELECT 1 FROM pets WHERE id = $1 AND (owner_id = $2 OR id IN (SELECT pet_id FROM vet_connections WHERE vet_id = $2))`,
    [petId, userId]
  );
  return result.rows.length > 0;
};

export const createVaccination = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;
  const { vaccine_name, date_administered, next_due_date } = req.body;

  if (!vaccine_name || !date_administered) {
    return res.status(400).json({ error: 'Vaccine name and date required' });
  }

  try {
    if (!(await canAccessPet(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `INSERT INTO vaccinations (pet_id, vaccine_name, date_administered, next_due_date)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [petId, vaccine_name, date_administered, next_due_date]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create vaccination' });
  }
};

export const getVaccinations = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;

  try {
    if (!(await canAccessPet(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      'SELECT * FROM vaccinations WHERE pet_id = $1 ORDER BY date_administered DESC',
      [petId]
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get vaccinations' });
  }
};

export const updateVaccination = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const { vaccine_name, date_administered, next_due_date } = req.body;

  try {
    const result = await pool.query(
      `UPDATE vaccinations SET vaccine_name = COALESCE($1, vaccine_name),
       date_administered = COALESCE($2, date_administered),
       next_due_date = COALESCE($3, next_due_date)
       WHERE id = $4 RETURNING *`,
      [vaccine_name, date_administered, next_due_date, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vaccination not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update vaccination' });
  }
};

export const deleteVaccination = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query('DELETE FROM vaccinations WHERE id = $1 RETURNING id', [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vaccination not found' });
    }

    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete vaccination' });
  }
};

export const createMedicalEntry = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;
  const { date, description } = req.body;
  const attachment_url = req.file?.path;

  if (!date || !description) {
    return res.status(400).json({ error: 'Date and description required' });
  }

  try {
    if (!(await canAccessPet(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `INSERT INTO medical_history (pet_id, date, description, attachment_url, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [petId, date, description, attachment_url, req.userId]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create medical entry' });
  }
};

export const getMedicalHistory = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;

  try {
    if (!(await canAccessPet(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query('SELECT * FROM medical_history WHERE pet_id = $1 ORDER BY date DESC', [petId]);

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get medical history' });
  }
};

export const deleteMedicalEntry = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query('DELETE FROM medical_history WHERE id = $1 RETURNING id', [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete entry' });
  }
};
