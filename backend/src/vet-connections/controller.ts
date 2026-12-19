import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';
import { createNotification } from '../notifications/controller';

// Assign a vet to a pet (allows multiple vets per pet)
export const assignVet = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;
  const { vet_id } = req.body;

  if (!vet_id) {
    return res.status(400).json({ error: 'Vet ID required' });
  }

  try {
    // Verify pet belongs to user
    const petCheck = await pool.query('SELECT id, name FROM pets WHERE id = $1 AND owner_id = $2', [petId, req.userId]);
    if (petCheck.rows.length === 0) {
      return res.status(403).json({ error: 'Not your pet' });
    }

    // Verify vet exists
    const vetCheck = await pool.query("SELECT id, name FROM users WHERE id = $1 AND role = 'vet'", [vet_id]);
    if (vetCheck.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid vet' });
    }

    // Add vet connection (no longer deletes existing ones)
    const result = await pool.query(
      'INSERT INTO vet_connections (pet_id, vet_id) VALUES ($1, $2) ON CONFLICT (pet_id, vet_id) DO NOTHING RETURNING *',
      [petId, vet_id]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'This vet is already assigned to this pet' });
    }

    // Notify the vet
    const petName = petCheck.rows[0].name;
    await createNotification(
      vet_id,
      'new_pet_assigned',
      'New Pet Assigned',
      `${petName} has been assigned to you`,
      { pet_id: petId, owner_id: req.userId }
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error assigning vet:', error);
    res.status(500).json({ error: 'Failed to assign vet' });
  }
};

// Remove a specific vet from a pet
export const removeVet = async (req: AuthRequest, res: Response) => {
  const { petId, vetId } = req.params;

  try {
    const petCheck = await pool.query('SELECT id FROM pets WHERE id = $1 AND owner_id = $2', [petId, req.userId]);
    if (petCheck.rows.length === 0) {
      return res.status(403).json({ error: 'Not your pet' });
    }

    const result = await pool.query(
      'DELETE FROM vet_connections WHERE pet_id = $1 AND vet_id = $2 RETURNING id',
      [petId, vetId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vet connection not found' });
    }

    res.status(204).send();
  } catch (error) {
    console.error('Error removing vet:', error);
    res.status(500).json({ error: 'Failed to remove vet' });
  }
};

// Get all vets assigned to a pet
export const getPetVets = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;

  try {
    // Verify ownership
    const petCheck = await pool.query('SELECT id FROM pets WHERE id = $1 AND owner_id = $2', [petId, req.userId]);
    if (petCheck.rows.length === 0) {
      return res.status(403).json({ error: 'Not your pet' });
    }

    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.clinic_name, u.specialization,
              u.office_address, u.office_city, u.phone, u.license_verified
       FROM users u
       JOIN vet_connections vc ON u.id = vc.vet_id
       WHERE vc.pet_id = $1`,
      [petId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Error getting pet vets:', error);
    res.status(500).json({ error: 'Failed to get vets' });
  }
};

export const getAssignedPets = async (req: AuthRequest, res: Response) => {
  if (req.userRole !== 'vet') {
    return res.status(403).json({ error: 'Vet access only' });
  }

  try {
    const result = await pool.query(
      `SELECT p.*, u.name as owner_name, u.email as owner_email FROM pets p
       JOIN vet_connections vc ON p.id = vc.pet_id
       JOIN users u ON p.owner_id = u.id
       WHERE vc.vet_id = $1`,
      [req.userId]
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get assigned pets' });
  }
};
