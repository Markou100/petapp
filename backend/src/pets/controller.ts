import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { PetRequest } from './access';
import { deleteFiles, FileError, PHOTO, removeStoredFiles, sendFileError, storeFile } from '../files/storage';

export const SPECIES = ['dog', 'cat', 'rabbit', 'bird', 'rodent', 'reptile', 'fish', 'other'];

const FIELDS = ['name', 'species', 'breed', 'sex', 'colour', 'neutered', 'date_of_birth', 'weight_kg', 'microchip', 'notes', 'deceased_at'] as const;
const REQUIRED = ['name', 'species'];

// What a client sees for a pet row.
export function presentPet(row: any, extra: Record<string, unknown> = {}) {
  const { photo_file_id, ...pet } = row;
  return { ...pet, photo_url: photo_file_id ? `/api/files/${photo_file_id}` : null, ...extra };
}

// Reads the pet fields present in a request. Returns an error message, or the values to store.
function readFields(body: any): { error: string } | { values: Record<string, unknown> } {
  const values: Record<string, unknown> = {};

  for (const field of FIELDS) {
    if (!(field in body)) continue;
    let value = body[field];
    if (value === '') value = null;

    if (value === null) {
      if (REQUIRED.includes(field)) return { error: `${field} is required` };
      values[field] = null;
      continue;
    }

    if (field === 'neutered') {
      if (value === true || value === 'true') value = true;
      else if (value === false || value === 'false') value = false;
      else return { error: 'neutered must be true or false' };
    } else if (field === 'weight_kg') {
      const n = Number(value);
      if (typeof value === 'object' || Number.isNaN(n) || n <= 0 || n > 500) return { error: 'weight_kg must be between 0 and 500' };
      value = n;
    } else if (typeof value !== 'string') {
      return { error: `${field} must be text` };
    } else if (field === 'species' && !SPECIES.includes(value)) {
      return { error: `species must be one of: ${SPECIES.join(', ')}` };
    } else if (field === 'sex' && !['male', 'female'].includes(value)) {
      return { error: 'sex must be male or female' };
    } else if (field === 'microchip' && !/^[0-9]{15}$/.test(value)) {
      return { error: 'microchip must be exactly 15 digits' };
    } else if (field === 'date_of_birth' || field === 'deceased_at') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return { error: `${field} must be a date (YYYY-MM-DD)` };
      if (new Date(value).getTime() > Date.now()) return { error: `${field} cannot be in the future` };
    } else {
      const max = { name: 100, breed: 100, colour: 60, notes: 2000 }[field as string];
      value = value.trim();
      if (max && value.length > max) return { error: `${field} must be at most ${max} characters` };
      if (value === '' && REQUIRED.includes(field)) return { error: `${field} is required` };
      if (value === '') value = null;
    }

    values[field] = value;
  }

  return { values };
}

function isDuplicateMicrochip(error: any): boolean {
  return error?.code === '23505' && String(error.constraint).includes('microchip');
}

export const createPet = async (req: PetRequest, res: Response) => {
  const read = readFields(req.body);
  if ('error' in read) return sendError(res, 400, 'validation_failed', read.error);
  for (const field of REQUIRED) {
    if (read.values[field] == null) return sendError(res, 400, 'validation_failed', `${field} is required`);
  }

  const columns = Object.keys(read.values);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      `INSERT INTO pets (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      columns.map((c) => read.values[c])
    );
    await client.query("INSERT INTO pet_members (pet_id, user_id, role) VALUES ($1, $2, 'owner')", [
      created.rows[0].id,
      req.userId,
    ]);
    await client.query('COMMIT');
    res.status(201).json(presentPet(created.rows[0], { role: 'owner', members_count: 1 }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (isDuplicateMicrochip(error)) {
      return sendError(res, 400, 'validation_failed', 'This microchip number is already registered to a pet');
    }
    throw error;
  } finally {
    client.release();
  }
};

export const getPets = async (req: PetRequest, res: Response) => {
  const result = await pool.query(
    `SELECT p.*, m.role,
            (SELECT count(*)::int FROM pet_members WHERE pet_id = p.id) AS members_count
     FROM pets p JOIN pet_members m ON m.pet_id = p.id AND m.user_id = $1
     ORDER BY p.created_at DESC`,
    [req.userId]
  );
  res.json(result.rows.map((row) => presentPet(row)));
};

export const getPet = async (req: PetRequest, res: Response) => {
  const result = await pool.query(
    `SELECT p.*, (SELECT count(*)::int FROM pet_members WHERE pet_id = p.id) AS members_count
     FROM pets p WHERE p.id = $1`,
    [req.petId]
  );
  res.json(presentPet(result.rows[0], { role: req.petRole }));
};

export const updatePet = async (req: PetRequest, res: Response) => {
  const read = readFields(req.body);
  if ('error' in read) return sendError(res, 400, 'validation_failed', read.error);

  const columns = Object.keys(read.values);
  try {
    const result = columns.length
      ? await pool.query(
          `UPDATE pets SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW()
           WHERE id = $${columns.length + 1} RETURNING *`,
          [...columns.map((c) => read.values[c]), req.petId]
        )
      : await pool.query('SELECT * FROM pets WHERE id = $1', [req.petId]);
    res.json(presentPet(result.rows[0], { role: req.petRole }));
  } catch (error) {
    if (isDuplicateMicrochip(error)) {
      return sendError(res, 400, 'validation_failed', 'This microchip number is already registered to a pet');
    }
    throw error;
  }
};

export const deletePet = async (req: PetRequest, res: Response) => {
  const files = await pool.query('SELECT stored_name FROM files WHERE pet_id = $1', [req.petId]);
  await pool.query('DELETE FROM pets WHERE id = $1', [req.petId]);
  // The rows went with the pet; the files go once that is certain.
  removeStoredFiles(files.rows.map((r) => r.stored_name));
  res.status(204).send();
};

export const setPhoto = async (req: PetRequest, res: Response) => {
  if (!req.file) return sendError(res, 400, 'validation_failed', 'photo is required');

  let stored;
  try {
    stored = await storeFile(pool, {
      petId: req.petId!,
      uploadedBy: req.userId!,
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      ...PHOTO,
    });
  } catch (error) {
    if (error instanceof FileError) return sendFileError(res, error);
    throw error;
  }

  const before = await pool.query('SELECT photo_file_id FROM pets WHERE id = $1', [req.petId]);
  const updated = await pool.query('UPDATE pets SET photo_file_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *', [
    stored.id,
    req.petId,
  ]);
  if (before.rows[0].photo_file_id) await deleteFiles(pool, [before.rows[0].photo_file_id]);

  res.json(presentPet(updated.rows[0], { role: req.petRole }));
};

export const removePhoto = async (req: PetRequest, res: Response) => {
  const before = await pool.query('SELECT photo_file_id FROM pets WHERE id = $1', [req.petId]);
  await pool.query('UPDATE pets SET photo_file_id = NULL, updated_at = NOW() WHERE id = $1', [req.petId]);
  if (before.rows[0].photo_file_id) await deleteFiles(pool, [before.rows[0].photo_file_id]);
  res.status(204).send();
};
