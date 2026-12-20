import { Pool } from 'pg';
import { env } from '../config/env';
import { presentPet } from '../pets/controller';
import { removeStoredFiles } from '../files/storage';
import { timelineOfPets } from '../timeline/controller';
import { remindersOfPets } from '../reminders/controller';
import { readSettings } from '../push/devices';
import { removePublicPhoto } from '../places/photos';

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

  const timeline = await timelineOfPets(pool, petIds);

  // Reminders belong to pets; the ones of owned pets go with them.
  const reminders = await remindersOfPets(pool, petIds);
  const notifications = (
    await pool.query(
      'SELECT id, type, title, body, data, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at',
      [userId]
    )
  ).rows;

  const collarCodes = (await pool.query('SELECT pet_id, code, created_at, replaced_at FROM collar_codes WHERE pet_id = ANY($1) ORDER BY created_at', [petIds])).rows;
  const foundReports = (await pool.query('SELECT pet_id, message, contact, lat, lng, created_at FROM found_reports WHERE pet_id = ANY($1) ORDER BY created_at', [petIds])).rows;
  const vetCodes = (await pool.query('SELECT pet_id, created_at, expires_at, cancelled_at, first_opened_at, last_opened_at, open_count FROM vet_codes WHERE pet_id = ANY($1) ORDER BY created_at', [petIds])).rows;
  const wishes = (await pool.query('SELECT pet_id, kind, text, source, created_at FROM wish_items WHERE pet_id = ANY($1) ORDER BY created_at', [petIds])).rows;
  const shops = (await pool.query('SELECT name, address, city, postal_code, phone, website, hours, brands, status, created_at FROM shops WHERE owner_id = $1 ORDER BY created_at', [userId])).rows;
  const reach = (await pool.query('SELECT offers_reach, home_lat, home_lng FROM users WHERE id = $1', [userId])).rows[0];
  const visits = (
    await pool.query(
      `SELECT c.listing_type AS type, COALESCE(s.name, p.name) AS listing_name, c.points, c.as_described, c.created_at
       FROM checkins c
       LEFT JOIN shops s ON c.listing_type = 'shop' AND s.id = c.listing_id
       LEFT JOIN places p ON c.listing_type = 'place' AND p.id = c.listing_id
       WHERE c.user_id = $1 ORDER BY c.created_at`,
      [userId]
    )
  ).rows;
  const listingReports = (await pool.query('SELECT listing_type AS type, listing_id, reason, created_at, resolved_at FROM listing_reports WHERE user_id = $1 ORDER BY created_at', [userId])).rows;
  const lostReports = (await pool.query('SELECT id, pet_id, last_seen_at, lat, lng, description, created_at, found_at FROM lost_reports WHERE pet_id = ANY($1) ORDER BY created_at', [petIds])).rows;
  const lostSightings = (await pool.query('SELECT lost_report_id, source, message, contact, lat, lng, created_at FROM sightings WHERE lost_report_id = ANY($1) ORDER BY created_at', [lostReports.map((r) => r.id)])).rows;
  const sightingsSent = (await pool.query('SELECT message, contact, lat, lng, created_at FROM sightings WHERE user_id = $1 ORDER BY created_at', [userId])).rows;
  const helpNearby = (await pool.query('SELECT help_nearby FROM users WHERE id = $1', [userId])).rows[0]?.help_nearby;
  const ofPet = (rows: any[], petId: string) => rows.filter((row) => row.pet_id === petId).map(({ pet_id, ...rest }) => rest);

  return {
    exported_at: new Date().toISOString(),
    user,
    pets: pets.map((pet) => ({
      ...presentPet(pet),
      timeline: timeline.filter((entry) => entry.pet_id === pet.id),
      reminders: reminders.filter((reminder) => reminder.pet_id === pet.id),
      wishes: ofPet(wishes, pet.id),
      lost_reports: lostReports
        .filter((r) => r.pet_id === pet.id)
        .map(({ id, pet_id, ...r }) => ({ ...r, sightings: lostSightings.filter((s) => s.lost_report_id === id).map(({ lost_report_id, ...s }) => s) })),
      collar_codes: ofPet(collarCodes, pet.id),
      found_reports: ofPet(foundReports, pet.id),
      // When the record was shown to a vet; the links themselves are not included.
      vet_codes: ofPet(vetCodes, pet.id),
    })),
    shared_with_me: sharedWithMe,
    shops,
    visits,
    found_posts: (await pool.query('SELECT lat, lng, species, description, contact, created_at, closed_at FROM found_posts WHERE user_id = $1 ORDER BY created_at', [userId])).rows,
    help_nearby: helpNearby,
    sightings_sent: sightingsSent,
    listing_reports: listingReports,
    offers_reach: reach?.offers_reach,
    // The place "nearby" is measured from, if one was saved.
    offers_place: reach?.home_lat === null || reach?.home_lat === undefined ? null : { lat: reach.home_lat, lng: reach.home_lng },
    // The phones registered for notifications, without the addresses themselves.
    devices: (await pool.query('SELECT platform, locale, created_at, last_seen_at FROM devices WHERE user_id = $1 ORDER BY created_at', [userId])).rows,
    notification_settings: await readSettings(pool, userId),
    notifications,
  };
}

// Deletes a person's account. Pets they alone own go with them, files included;
// pets with another owner stay with that owner.
export async function deleteAccount(pool: Pool, userId: string, uploadsDir: string = env.uploadsDir): Promise<void> {
  let storedNames: string[] = [];
  let foundPhotos: string[] = [];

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

    // Found-pet posts go with the account; their public photos are removed below.
    foundPhotos = (await client.query('SELECT photo_name FROM found_posts WHERE user_id = $1 AND photo_name IS NOT NULL', [userId])).rows.map((r) => r.photo_name);

    // Codes this person handed out for pets that live on stop working with them.
    await client.query(
      'UPDATE pet_invitations SET revoked_at = NOW() WHERE created_by = $1 AND accepted_at IS NULL AND revoked_at IS NULL',
      [userId]
    );

    // A phone number this person chose to show on a collar page comes down with them.
    await client.query('UPDATE pets SET collar_phone = NULL, collar_phone_by = NULL WHERE collar_phone_by = $1', [userId]);

    // A shop outlives the account that registered it.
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
  for (const name of foundPhotos) await removePublicPhoto(name);
}
