import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';

// Everything the app holds about one owner, for them to download.
export async function exportAccount(pool: Pool, userId: string) {
  const user = (
    await pool.query(
      `SELECT id, email, name, contact_info, role, locale, created_at, terms_accepted_at, terms_version
       FROM users WHERE id = $1`,
      [userId]
    )
  ).rows[0];

  const pets = (await pool.query('SELECT * FROM pets WHERE owner_id = $1 ORDER BY created_at', [userId])).rows;
  const petIds = pets.map((p) => p.id);

  const vaccinations = (
    await pool.query('SELECT * FROM vaccinations WHERE pet_id = ANY($1) ORDER BY date_administered', [petIds])
  ).rows;
  const history = (
    await pool.query('SELECT * FROM medical_history WHERE pet_id = ANY($1) ORDER BY date', [petIds])
  ).rows;
  const reminders = (await pool.query('SELECT * FROM reminders WHERE user_id = $1 ORDER BY date', [userId])).rows;
  const notifications = (
    await pool.query(
      'SELECT id, type, title, body, data, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at',
      [userId]
    )
  ).rows;

  return {
    exported_at: new Date().toISOString(),
    user,
    pets: pets.map((pet) => ({
      ...pet,
      vaccinations: vaccinations.filter((v) => v.pet_id === pet.id),
      medical_history: history.filter((h) => h.pet_id === pet.id),
    })),
    reminders,
    notifications,
  };
}

// Deletes an owner, everything that belongs to them, and their uploaded files.
export async function deleteAccount(pool: Pool, userId: string, uploadsDir: string = path.resolve('uploads')): Promise<void> {
  const files = (
    await pool.query(
      `SELECT photo_url AS file FROM pets WHERE owner_id = $1 AND photo_url IS NOT NULL
       UNION
       SELECT h.attachment_url FROM medical_history h JOIN pets p ON p.id = h.pet_id
       WHERE p.owner_id = $1 AND h.attachment_url IS NOT NULL`,
      [userId]
    )
  ).rows.map((r) => r.file as string);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // A shop outlives the account that registered it.
    await client.query('UPDATE stores SET owner_id = NULL WHERE owner_id = $1', [userId]);
    await client.query('UPDATE stores SET approved_by = NULL WHERE approved_by = $1', [userId]);
    await client.query('UPDATE medical_history SET created_by = NULL WHERE created_by = $1', [userId]);
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  // Files go after the database commit: a leftover file is harmless, a missing one for a kept row is not.
  const root = path.resolve(uploadsDir) + path.sep;
  for (const file of files) {
    const resolved = path.resolve(file);
    if (!resolved.startsWith(root)) continue;
    try {
      fs.unlinkSync(resolved);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('Could not delete an uploaded file:', (error as Error).message);
      }
    }
  }
}
