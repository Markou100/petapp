import { Response } from 'express';
import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AccessError, PetRequest, sendAccessError, withPetLocked } from './access';
import { FileError, forgetFiles, PHOTO, prepareFile, readWeight, recordFile, removeStoredFiles, sendFileError } from '../files/storage';
import { refreshCurrentWeight } from '../timeline/controller';
import { isRealDate } from '../middleware/validate';
import { todayInAthens } from '../http/dates';

export const SPECIES = ['dog', 'cat', 'rabbit', 'bird', 'rodent', 'reptile', 'fish', 'other'];

const FIELDS = ['name', 'species', 'breed', 'sex', 'colour', 'neutered', 'date_of_birth', 'weight_kg', 'microchip', 'notes', 'deceased_at', 'joined_on'] as const;
const REQUIRED = ['name', 'species'];

// What a client sees for a pet row.
export function presentPet(row: any, extra: Record<string, unknown> = {}) {
  // Who chose to show a phone number on the collar page is kept for the server's own use.
  const { photo_file_id, collar_phone_by, ...pet } = row;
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
      const weight = readWeight(value);
      if (weight === null) return { error: 'weight_kg must be a number from 0.01 to 500' };
      value = weight;
    } else if (typeof value !== 'string') {
      return { error: `${field} must be text` };
    } else if (field === 'species' && !SPECIES.includes(value)) {
      return { error: `species must be one of: ${SPECIES.join(', ')}` };
    } else if (field === 'sex' && !['male', 'female'].includes(value)) {
      return { error: 'sex must be male or female' };
    } else if (field === 'microchip' && !/^[0-9]{15}$/.test(value)) {
      return { error: 'microchip must be exactly 15 digits' };
    } else if (field === 'date_of_birth' || field === 'deceased_at' || field === 'joined_on') {
      if (!isRealDate(value)) return { error: `${field} must be a date (YYYY-MM-DD)` };
      if (value > todayInAthens()) return { error: `${field} cannot be in the future` };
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

// A weight given on the profile is a measurement taken today. It goes on the timeline,
// and the pet's current weight then follows the timeline like any other measurement.
// It is recorded only when it differs from the current weight, so a form that sends
// back the number it was shown cannot bury a newer measurement.
async function recordProfileWeight(client: PoolClient, petId: string, userId: string, weight: number | null) {
  if (weight === null) return;
  const current = await client.query('SELECT weight_kg FROM pets WHERE id = $1', [petId]);
  const stored = current.rows[0].weight_kg;
  if (stored !== null && Number(stored) === weight) return;
  await client.query(
    `INSERT INTO timeline_entries (pet_id, created_by, type, entry_date, weight_kg)
     VALUES ($1, $2, 'weight', $3, $4)`,
    [petId, userId, todayInAthens(), weight]
  );
  await refreshCurrentWeight(client, petId);
}

export const createPet = async (req: PetRequest, res: Response) => {
  const read = readFields(req.body);
  if ('error' in read) return sendError(res, 400, 'validation_failed', read.error);
  for (const field of REQUIRED) {
    if (read.values[field] == null) return sendError(res, 400, 'validation_failed', `${field} is required`);
  }

  const weight = (read.values.weight_kg as number | null | undefined) ?? null;
  delete read.values.weight_kg;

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
    await recordProfileWeight(client, created.rows[0].id, req.userId!, weight);
    const saved = await client.query('SELECT * FROM pets WHERE id = $1', [created.rows[0].id]);
    await client.query('COMMIT');
    res.status(201).json(presentPet(saved.rows[0], { role: 'owner', members_count: 1 }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if ((error as any)?.constraint === 'pets_joined_after_birth') {
      return sendError(res, 400, 'validation_failed', 'A pet cannot have joined the family before it was born');
    }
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

  const hasWeight = 'weight_kg' in read.values;
  const weight = (read.values.weight_kg as number | null | undefined) ?? null;
  delete read.values.weight_kg;

  const columns = Object.keys(read.values);
  try {
    const row = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      if (columns.length) {
        await client.query(
          `UPDATE pets SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW()
           WHERE id = $${columns.length + 1}`,
          [...columns.map((c) => read.values[c]), req.petId]
        );
      }
      if (hasWeight) await recordProfileWeight(client, req.petId!, req.userId!, weight);
      return (await client.query('SELECT * FROM pets WHERE id = $1', [req.petId])).rows[0];
    });
    res.json(presentPet(row, { role: req.petRole }));
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    if ((error as any)?.constraint === 'pets_joined_after_birth') {
      return sendError(res, 400, 'validation_failed', 'A pet cannot have joined the family before it was born');
    }
    if (isDuplicateMicrochip(error)) {
      return sendError(res, 400, 'validation_failed', 'This microchip number is already registered to a pet');
    }
    throw error;
  }
};

export const deletePet = async (req: PetRequest, res: Response) => {
  let storedNames: string[] = [];
  try {
    storedNames = await withPetLocked(pool, req.petId!, req.userId!, 'manage', async (client) => {
      // Listed while the pet is held, so no upload can slip in between the list and the delete.
      const files = await client.query('SELECT stored_name FROM files WHERE pet_id = $1', [req.petId]);
      await client.query('DELETE FROM pets WHERE id = $1', [req.petId]);
      return files.rows.map((r) => r.stored_name);
    });
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
  removeStoredFiles(storedNames);
  res.status(204).send();
};

export const setPhoto = async (req: PetRequest, res: Response) => {
  if (!req.file) return sendError(res, 400, 'validation_failed', 'photo is required');

  let prepared;
  try {
    prepared = await prepareFile(req.file, PHOTO);
  } catch (error) {
    if (error instanceof FileError) return sendFileError(res, error);
    throw error;
  }

  try {
    // The caller's access is checked again here: an upload can take long enough for it to change.
    const { row, replaced } = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const before = await client.query('SELECT photo_file_id FROM pets WHERE id = $1', [req.petId]);
      const fileId = await recordFile(client, req.petId!, req.userId!, prepared);
      const updated = await client.query(
        'UPDATE pets SET photo_file_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
        [fileId, req.petId]
      );
      return { row: updated.rows[0], replaced: await forgetFiles(client, req.petId!, [before.rows[0].photo_file_id]) };
    });
    removeStoredFiles(replaced);
    res.json(presentPet(row, { role: req.petRole }));
  } catch (error) {
    // Nothing recorded it, so the new file must not stay on disk.
    removeStoredFiles([prepared.storedName]);
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

export const removePhoto = async (req: PetRequest, res: Response) => {
  try {
    const removed = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const before = await client.query('SELECT photo_file_id FROM pets WHERE id = $1', [req.petId]);
      await client.query('UPDATE pets SET photo_file_id = NULL, updated_at = NOW() WHERE id = $1', [req.petId]);
      return forgetFiles(client, req.petId!, [before.rows[0].photo_file_id]);
    });
    removeStoredFiles(removed);
    res.status(204).send();
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};
