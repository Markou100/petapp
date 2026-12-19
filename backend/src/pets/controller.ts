import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';

export const createPet = async (req: AuthRequest, res: Response) => {
  const { name, species, breed, date_of_birth, weight_kg, notes } = req.body;
  const photo_url = req.file?.path;

  if (!name || !species) {
    return res.status(400).json({ error: 'Name and species required' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO pets (owner_id, name, species, breed, date_of_birth, weight_kg, photo_url, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [req.userId, name, species, breed, date_of_birth, weight_kg, photo_url, notes]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create pet' });
  }
};

export const getPets = async (req: AuthRequest, res: Response) => {
  try {
    let result;
    if (req.userRole === 'vet') {
      result = await pool.query(
        `SELECT p.* FROM pets p
         JOIN vet_connections vc ON p.id = vc.pet_id
         WHERE vc.vet_id = $1`,
        [req.userId]
      );
    } else {
      result = await pool.query('SELECT * FROM pets WHERE owner_id = $1 ORDER BY created_at DESC', [req.userId]);
    }
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get pets' });
  }
};

export const getPet = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT * FROM pets WHERE id = $1 AND (owner_id = $2 OR id IN (SELECT pet_id FROM vet_connections WHERE vet_id = $2))`,
      [req.params.id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pet not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get pet' });
  }
};

export const updatePet = async (req: AuthRequest, res: Response) => {
  const { name, species, breed, date_of_birth, weight_kg, notes } = req.body;
  const photo_url = req.file?.path;

  try {
    const result = await pool.query(
      `UPDATE pets SET name = COALESCE($1, name), species = COALESCE($2, species),
       breed = COALESCE($3, breed), date_of_birth = COALESCE($4, date_of_birth),
       weight_kg = COALESCE($5, weight_kg), photo_url = COALESCE($6, photo_url),
       notes = COALESCE($7, notes), updated_at = NOW()
       WHERE id = $8 AND owner_id = $9 RETURNING *`,
      [name, species, breed, date_of_birth, weight_kg, photo_url, notes, req.params.id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pet not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update pet' });
  }
};

export const deletePet = async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query('DELETE FROM pets WHERE id = $1 AND owner_id = $2 RETURNING id', [
      req.params.id,
      req.userId,
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pet not found' });
    }

    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete pet' });
  }
};
