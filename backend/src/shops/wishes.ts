import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { PetRequest, petRole } from '../pets/access';
import { isError, text } from './fields';
import { normalise } from './text';

const KINDS = ['brand', 'product', 'type'];
const MAX_PER_PET = 50;
const GENERIC_FOOD = ['τροφη', 'φαγητο', 'food', 'ξηρα τροφη', 'dry food', 'κροκετα', 'κροκετεσ'];
const COLUMNS = 'id, pet_id, kind, text, source, created_at';

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export const listWishes = async (req: PetRequest, res: Response) => {
  res.json((await pool.query(`SELECT ${COLUMNS} FROM wish_items WHERE pet_id = $1 ORDER BY created_at`, [req.petId])).rows);
};

// Adds a wish unless the pet already has it. Returns the row and whether it is new.
export async function addWish(
  db: Queryable,
  petId: string,
  userId: string | null,
  kind: string,
  wanted: string,
  source: 'manual' | 'food' = 'manual'
): Promise<{ row: any; created: boolean } | 'full' | 'empty'> {
  // Cut to what the list holds: a food reminder's name may be longer than a wish.
  wanted = wanted.slice(0, 120).trim();
  const norm = normalise(wanted).slice(0, 120).trim();
  if (!norm) return 'empty';
  // A food reminder left with its generic name says nothing about what the owner buys,
  // and as a wish it would answer nearly every food offer.
  if (source === 'food' && GENERIC_FOOD.includes(norm)) return 'empty';
  const existing = (await db.query(`SELECT ${COLUMNS} FROM wish_items WHERE pet_id = $1 AND kind = $2 AND norm = $3`, [petId, kind, norm])).rows[0];
  if (existing) return { row: existing, created: false };
  const count = (await db.query('SELECT count(*)::int AS n FROM wish_items WHERE pet_id = $1', [petId])).rows[0].n;
  if (count >= MAX_PER_PET) return 'full';
  const made = await db.query(
    `INSERT INTO wish_items (pet_id, kind, text, norm, source, created_by) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (pet_id, kind, norm) DO UPDATE SET text = wish_items.text RETURNING ${COLUMNS}`,
    [petId, kind, wanted, norm, source, userId]
  );
  return { row: made.rows[0], created: true };
}

export const createWish = async (req: PetRequest, res: Response) => {
  const kind = req.body?.kind;
  if (typeof kind !== 'string' || !KINDS.includes(kind)) return sendError(res, 400, 'validation_failed', 'kind must be brand, product or type');
  const wanted = text(req.body?.text, 'text', 120, true);
  if (isError(wanted)) return sendError(res, 400, 'validation_failed', wanted.error);

  const added = await addWish(pool, req.petId!, req.userId!, kind, wanted as string);
  if (added === 'empty') return sendError(res, 400, 'validation_failed', 'text is required');
  if (added === 'full') return sendError(res, 400, 'validation_failed', 'This pet already has the most wishes allowed');
  res.status(added.created ? 201 : 200).json(added.row);
};

export const deleteWish = async (req: AuthRequest, res: Response) => {
  const found = (await pool.query('SELECT pet_id FROM wish_items WHERE id = $1', [req.params.id])).rows[0];
  const role = found ? await petRole(pool, req.userId!, found.pet_id) : null;
  if (!role) return sendError(res, 404, 'not_found', 'Not found');
  if (role !== 'owner') return sendError(res, 403, 'forbidden', 'Only an owner can do this');
  await pool.query('DELETE FROM wish_items WHERE id = $1', [req.params.id]);
  res.status(204).send();
};
