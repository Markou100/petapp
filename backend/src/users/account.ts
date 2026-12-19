import { Pool } from 'pg';
import { env } from '../config/env';
import { presentPet } from '../pets/controller';
import { removeStoredFiles } from '../files/storage';

// Everything the app holds about one person, for them to download.
export async function exportAccount(pool: Pool, userId: string) {
  const user = (
    await pool.query(
      `SELECT id, email, name, contact_info, role, locale, created_at, terms_accepted_at, terms_version
       FROM users WHERE id = $1`,
      [userId]
    )
  ).rows[0];

  // Pets this person owns are theirs to take; of pets shared with them as a carer, only the fact.
  const pets = (
    await pool.query(
      `SELECT p.* FROM pets p JOIN pet_members m ON m.pet_id = p.id
       WHERE m.user_id = $1 AND m.role = 'owner' ORDER BY p.created_at`,
      [userId]
    )
  ).rows;
  const petIds = pets.map((p) => p.id);

  const sharedWithMe = (
    await pool.query(
      `SELECT p.id, p.name, m.role FROM pets p JOIN pet_members m ON m.pet_id = p.id
       WHERE m.user_id = $1 AND m.role <> 'owner' ORDER BY p.created_at`,
      [userId]
    )
  ).rows;

  const vaccinations = (
    await pool.query('SELECT * FROM vaccinations WHERE pet_id = ANY($1) ORDER BY date_administered', [petIds])
  ).rows;
  const history = (
    await pool.query('SELECT * FROM medical_history WHERE pet_id = ANY($1) ORDER BY date', [petIds])
  ).rows;
  // Reminders about a pet are included only while the person still shares that pet.
  const reminders = (
    await pool.query(
      `SELECT r.* FROM reminders r
       WHERE r.user_id = $1
         AND (r.pet_id IS NULL OR EXISTS (SELECT 1 FROM pet_members m WHERE m.pet_id = r.pet_id AND m.user_id = $1))
       ORDER BY r.date`,
      [userId]
    )
  ).rows;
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
      ...presentPet(pet),
      vaccinations: vaccinations.filter((v) => v.pet_id === pet.id),
      medical_history: history
        .filter((h) => h.pet_id === pet.id)
        .map(({ attachment_file_id, ...entry }) => ({
          ...entry,
          attachment_url: attachment_file_id ? `/api/files/${attachment_file_id}` : null,
        })),
    })),
    shared_with_me: sharedWithMe,
    reminders,
    notifications,
  };
}

// Deletes a person's account. Pets they alone own go with them, files included;
// pets with another owner stay with that owner.
export async function deleteAccount(pool: Pool, userId: string, uploadsDir: string = env.uploadsDir): Promise<void> {
  let storedNames: string[] = [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Hold every pet this person shares, in a fixed order, before deciding which ones
    // they alone own. Without this, two co-owners deleting their accounts at the same
    // moment would each see the other and leave the pet with no owner.
    await client.query(
      `SELECT id FROM pets WHERE id IN (SELECT pet_id FROM pet_members WHERE user_id = $1)
       ORDER BY id FOR UPDATE`,
      [userId]
    );

    const sole = await client.query(
      `SELECT m.pet_id FROM pet_members m
       WHERE m.user_id = $1 AND m.role = 'owner'
         AND NOT EXISTS (
           SELECT 1 FROM pet_members o WHERE o.pet_id = m.pet_id AND o.role = 'owner' AND o.user_id <> $1
         )`,
      [userId]
    );
    const petIds = sole.rows.map((r) => r.pet_id);

    storedNames = (
      await client.query('SELECT stored_name FROM files WHERE pet_id = ANY($1)', [petIds])
    ).rows.map((r) => r.stored_name);

    await client.query('DELETE FROM pets WHERE id = ANY($1)', [petIds]);

    // Codes this person handed out for pets that live on stop working with them.
    await client.query(
      'UPDATE pet_invitations SET revoked_at = NOW() WHERE created_by = $1 AND accepted_at IS NULL AND revoked_at IS NULL',
      [userId]
    );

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
  removeStoredFiles(storedNames, uploadsDir);
}
