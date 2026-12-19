import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { pool } from '../config/db';

const canAccessPetChat = async (petId: string, userId: string): Promise<boolean> => {
  const result = await pool.query(
    `SELECT 1 FROM pets WHERE id = $1 AND (owner_id = $2 OR id IN (SELECT pet_id FROM vet_connections WHERE vet_id = $2))`,
    [petId, userId]
  );
  return result.rows.length > 0;
};

export const sendMessage = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;
  const { content } = req.body;
  const image_url = req.file?.path;

  if (!content && !image_url) {
    return res.status(400).json({ error: 'Content or image required' });
  }

  try {
    if (!(await canAccessPetChat(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `INSERT INTO messages (pet_id, sender_id, content, image_url) VALUES ($1, $2, $3, $4) RETURNING *`,
      [petId, req.userId, content, image_url]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to send message' });
  }
};

export const getMessages = async (req: AuthRequest, res: Response) => {
  const { petId } = req.params;

  try {
    if (!(await canAccessPetChat(petId, req.userId!))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `SELECT m.*, u.name as sender_name, u.role as sender_role FROM messages m
       JOIN users u ON m.sender_id = u.id
       WHERE m.pet_id = $1 ORDER BY m.created_at ASC`,
      [petId]
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get messages' });
  }
};

export const getConversations = async (req: AuthRequest, res: Response) => {
  try {
    let result;
    if (req.userRole === 'vet') {
      result = await pool.query(
        `SELECT DISTINCT p.id as pet_id, p.name as pet_name, u.name as owner_name,
         (SELECT content FROM messages WHERE pet_id = p.id ORDER BY created_at DESC LIMIT 1) as last_message
         FROM pets p
         JOIN vet_connections vc ON p.id = vc.pet_id
         JOIN users u ON p.owner_id = u.id
         WHERE vc.vet_id = $1`,
        [req.userId]
      );
    } else {
      result = await pool.query(
        `SELECT p.id as pet_id, p.name as pet_name, v.name as vet_name,
         (SELECT content FROM messages WHERE pet_id = p.id ORDER BY created_at DESC LIMIT 1) as last_message
         FROM pets p
         JOIN vet_connections vc ON p.id = vc.pet_id
         JOIN users v ON vc.vet_id = v.id
         WHERE p.owner_id = $1`,
        [req.userId]
      );
    }

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get conversations' });
  }
};
