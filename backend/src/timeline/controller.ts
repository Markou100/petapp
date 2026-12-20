import { Response } from 'express';
import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { todayInAthens } from '../http/dates';
import { syncLinkedReminder } from '../reminders/linked';
import { tellOthersRemindersChanged } from '../push/events';
import { isRealDate } from '../middleware/validate';
import { AccessError, PetRequest, sendAccessError, withPetLocked } from '../pets/access';
import {
  ATTACHMENT,
  FileError,
  forgetFiles,
  prepareFile,
  readWeight,
  recordFile,
  removeStoredFiles,
  sendFileError,
} from '../files/storage';

export const ENTRY_TYPES = ['vaccination', 'vet_visit', 'medication', 'weight', 'document', 'note'];
const TYPES_WITH_NEXT_DUE = ['vaccination', 'medication'];
export const MAX_FILES_PER_ENTRY = 10;

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

// Entries with their files, as clients see them.
async function loadEntries(db: Queryable, where: string, params: unknown[]) {
  const result = await db.query(
    `SELECT e.*,
            COALESCE(
              (SELECT json_agg(json_build_object('id', f.id, 'url', '/api/files/' || f.id, 'mime', f.mime, 'name', f.original_name)
                               ORDER BY f.created_at)
               FROM timeline_entry_files ef JOIN files f ON f.id = ef.file_id
               WHERE ef.entry_id = e.id AND f.pet_id = e.pet_id),
              '[]'::json) AS files
     FROM timeline_entries e
     WHERE ${where}
     ORDER BY e.entry_date DESC, e.created_at DESC`,
    params
  );
  return result.rows.map((row) => ({ ...row, weight_kg: row.weight_kg === null ? null : Number(row.weight_kg) }));
}

export const timelineOfPets = (db: Queryable, petIds: string[]) => loadEntries(db, 'e.pet_id = ANY($1)', [petIds]);

// Reads and checks the fields of an entry. `current` is the stored entry when changing one.
function readEntry(body: any, current?: any): { error: string } | { values: Record<string, unknown> } {
  const values: Record<string, unknown> = {};
  const has = (field: string) => field in body;
  const text = (field: string, max: number): string | null | { error: string } => {
    const value = body[field];
    if (value === null || value === '') return null;
    if (typeof value !== 'string') return { error: `${field} must be text` };
    const trimmed = value.trim();
    if (trimmed.length > max) return { error: `${field} must be at most ${max} characters` };
    return trimmed === '' ? null : trimmed;
  };
  const date = (field: string): string | null | { error: string } => {
    const value = body[field];
    if (value === null || value === '') return null;
    if (typeof value !== 'string' || !isRealDate(value)) return { error: `${field} must be a date (YYYY-MM-DD)` };
    return value;
  };

  if (!current) {
    if (typeof body.type !== 'string' || !ENTRY_TYPES.includes(body.type)) {
      return { error: `type must be one of: ${ENTRY_TYPES.join(', ')}` };
    }
    values.type = body.type;
  } else if (has('type') && body.type !== current.type) {
    return { error: 'type cannot be changed' };
  }
  const type = (values.type ?? current.type) as string;

  if (has('entry_date') || !current) {
    const value = date('entry_date');
    if (value && typeof value === 'object') return value;
    if (!value) return { error: 'entry_date is required' };
    if (value > todayInAthens()) return { error: 'entry_date cannot be in the future' };
    values.entry_date = value;
  }

  if (has('title')) {
    const value = text('title', 200);
    if (value && typeof value === 'object') return value;
    values.title = value;
  }
  if (has('notes')) {
    const value = text('notes', 5000);
    if (value && typeof value === 'object') return value;
    values.notes = value;
  }

  if (has('weight_kg') && body.weight_kg !== null && body.weight_kg !== '') {
    if (type !== 'weight') return { error: 'weight_kg belongs to a weight entry' };
    const weight = readWeight(body.weight_kg);
    if (weight === null) return { error: 'weight_kg must be a number from 0.01 to 500' };
    values.weight_kg = weight;
  } else if (has('weight_kg')) {
    values.weight_kg = null;
  }

  if (has('next_due_date')) {
    const value = date('next_due_date');
    if (value && typeof value === 'object') return value;
    if (value && !TYPES_WITH_NEXT_DUE.includes(type)) return { error: 'next_due_date belongs to a vaccination or medication' };
    values.next_due_date = value;
  }

  // What the entry will look like once saved.
  const after = { ...(current || {}), ...values } as any;
  if (type === 'weight') {
    if (after.weight_kg == null) return { error: 'weight_kg is required for a weight entry' };
  } else if (!after.title) {
    return { error: 'title is required' };
  }
  if (after.next_due_date && after.next_due_date < after.entry_date) {
    return { error: 'next_due_date cannot be before entry_date' };
  }

  return { values };
}

// The pet's current weight is that of its latest-dated weight entry.
export async function refreshCurrentWeight(client: PoolClient, petId: string): Promise<void> {
  await client.query(
    `UPDATE pets SET weight_kg = latest.weight_kg, updated_at = NOW()
     FROM (SELECT weight_kg FROM timeline_entries
           WHERE pet_id = $1 AND type = 'weight'
           ORDER BY entry_date DESC, created_at DESC LIMIT 1) latest
     WHERE pets.id = $1`,
    [petId]
  );
}

function handled(res: Response, error: unknown): boolean {
  if (error instanceof AccessError) {
    sendAccessError(res, error);
    return true;
  }
  return false;
}

export const listTimeline = async (req: PetRequest, res: Response) => {
  const type = req.query.type;
  if (type !== undefined && (typeof type !== 'string' || !ENTRY_TYPES.includes(type))) {
    return sendError(res, 400, 'validation_failed', `type must be one of: ${ENTRY_TYPES.join(', ')}`);
  }
  const entries = type
    ? await loadEntries(pool, 'e.pet_id = $1 AND e.type = $2', [req.petId, type])
    : await loadEntries(pool, 'e.pet_id = $1', [req.petId]);
  res.json(entries);
};

export const listWeights = async (req: PetRequest, res: Response) => {
  const result = await pool.query(
    `SELECT id, entry_date, weight_kg FROM timeline_entries
     WHERE pet_id = $1 AND type = 'weight' ORDER BY entry_date ASC, created_at ASC`,
    [req.petId]
  );
  res.json(result.rows.map((r) => ({ ...r, weight_kg: Number(r.weight_kg) })));
};

export const createEntry = async (req: PetRequest, res: Response) => {
  const read = readEntry(req.body);
  if ('error' in read) return sendError(res, 400, 'validation_failed', read.error);

  const columns = Object.keys(read.values);
  try {
    const entry = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const created = await client.query(
        `INSERT INTO timeline_entries (pet_id, created_by, ${columns.join(', ')})
         VALUES ($1, $2, ${columns.map((_, i) => `$${i + 3}`).join(', ')}) RETURNING id`,
        [req.petId, req.userId, ...columns.map((c) => read.values[c])]
      );
      if (read.values.type === 'weight') await refreshCurrentWeight(client, req.petId!);
      const entry = (await loadEntries(client, 'e.id = $1', [created.rows[0].id]))[0];
      // A next-due date gets its reminder in the same step.
      await syncLinkedReminder(client, entry);
      if (entry.next_due_date) await tellOthersRemindersChanged(client, req.petId!, req.userId!);
      return entry;
    });
    res.status(201).json(entry);
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

export const updateEntry = async (req: PetRequest, res: Response) => {
  try {
    const result = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const found = await client.query('SELECT * FROM timeline_entries WHERE id = $1 AND pet_id = $2', [
        req.params.id,
        req.petId,
      ]);
      const current = found.rows[0];
      if (!current) return { missing: true as const };

      const read = readEntry(req.body, current);
      if ('error' in read) return { invalid: read.error };

      const columns = Object.keys(read.values).filter((c) => c !== 'type');
      if (columns.length > 0) {
        await client.query(
          `UPDATE timeline_entries SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW()
           WHERE id = $${columns.length + 1}`,
          [...columns.map((c) => read.values[c]), current.id]
        );
      }
      if (current.type === 'weight') await refreshCurrentWeight(client, req.petId!);
      const entry = (await loadEntries(client, 'e.id = $1', [current.id]))[0];
      await syncLinkedReminder(client, entry, current.next_due_date);
      if (entry.next_due_date || current.next_due_date) await tellOthersRemindersChanged(client, req.petId!, req.userId!);
      return { entry };
    });

    if ('missing' in result) return sendError(res, 404, 'not_found', 'Not found');
    if ('invalid' in result) return sendError(res, 400, 'validation_failed', result.invalid!);
    res.json(result.entry);
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

export const deleteEntry = async (req: PetRequest, res: Response) => {
  try {
    const removed = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const files = await client.query('SELECT file_id FROM timeline_entry_files WHERE entry_id = $1', [req.params.id]);
      const entry = await client.query('DELETE FROM timeline_entries WHERE id = $1 AND pet_id = $2 RETURNING type, next_due_date', [
        req.params.id,
        req.petId,
      ]);
      if (entry.rows[0]?.type === 'weight') await refreshCurrentWeight(client, req.petId!);
      // Its reminder went with it: the other members' phones should drop it too.
      if (entry.rows[0]?.next_due_date) await tellOthersRemindersChanged(client, req.petId!, req.userId!);
      // The links went with the entry; a file goes only if nothing else still uses it.
      return forgetFiles(client, req.petId!, files.rows.map((f) => f.file_id));
    });
    removeStoredFiles(removed);
    res.status(204).send();
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

export const attachFile = async (req: PetRequest, res: Response) => {
  if (!req.file) return sendError(res, 400, 'validation_failed', 'file is required');

  let prepared;
  try {
    prepared = await prepareFile(req.file, ATTACHMENT);
  } catch (error) {
    if (error instanceof FileError) return sendFileError(res, error);
    throw error;
  }

  try {
    const result = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const entry = await client.query('SELECT id FROM timeline_entries WHERE id = $1 AND pet_id = $2', [
        req.params.id,
        req.petId,
      ]);
      if (!entry.rows[0]) return { missing: true as const };

      const count = await client.query('SELECT count(*)::int AS n FROM timeline_entry_files WHERE entry_id = $1', [
        req.params.id,
      ]);
      if (count.rows[0].n >= MAX_FILES_PER_ENTRY) return { full: true as const };

      const fileId = await recordFile(client, req.petId!, req.userId!, prepared);
      await client.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [req.params.id, fileId]);
      return { entry: (await loadEntries(client, 'e.id = $1', [req.params.id]))[0] };
    });

    if ('entry' in result) return res.status(201).json(result.entry);
    // Nothing recorded the file, so it must not stay on disk.
    removeStoredFiles([prepared.storedName]);
    if ('missing' in result) return sendError(res, 404, 'not_found', 'Not found');
    return sendError(res, 400, 'validation_failed', `An entry takes at most ${MAX_FILES_PER_ENTRY} files`);
  } catch (error) {
    removeStoredFiles([prepared.storedName]);
    if (!handled(res, error)) throw error;
  }
};

export const detachFile = async (req: PetRequest, res: Response) => {
  try {
    const removed = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      // The file must belong to this very entry; an id from elsewhere finds nothing.
      const link = await client.query(
        `DELETE FROM timeline_entry_files ef USING timeline_entries e, files f
         WHERE ef.entry_id = e.id AND e.id = $1 AND e.pet_id = $2 AND ef.file_id = $3
           AND f.id = ef.file_id AND f.pet_id = e.pet_id
         RETURNING ef.file_id`,
        [req.params.id, req.petId, req.params.fileId]
      );
      if (!link.rows[0]) return null;
      return forgetFiles(client, req.petId!, [link.rows[0].file_id]);
    });
    if (removed === null) return sendError(res, 404, 'not_found', 'Not found');
    removeStoredFiles(removed);
    res.status(204).send();
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};
