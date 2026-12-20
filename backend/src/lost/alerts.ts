import { Response } from 'express';
import { Pool } from 'pg';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { notify } from '../push/notify';
import { addSighting } from './page';
import { lostUrl, setAfterLost, setOnFound } from './reports';

// How far out helpers are alerted, by hours since the pet was marked missing.
const RINGS: Array<{ afterHours: number; km: number }> = [
  { afterHours: 0, km: 3 },
  { afterHours: 3, km: 6 },
  { afterHours: 6, km: 12 },
  { afterHours: 12, km: 25 },
];
const NEARBY_LIST_KM = 25;
const KEEP_LOCATION_DAYS = 30;

// Kilometres between a report `r` and the place a person `u` saved.
const KM = `6371 * 2 * asin(LEAST(1, sqrt(
  power(sin(radians(u.home_lat - r.lat) / 2), 2) +
  cos(radians(r.lat)) * cos(radians(u.home_lat)) * power(sin(radians(u.home_lng - r.lng) / 2), 2))))`;

// Alerts helpers near each missing pet, widening the area with time while nobody has
// seen it. Nobody is alerted twice for one report, and never the pet's own people.
// Run when a pet is marked missing and on a timer.
export async function alertHelpers(db: Pool, now: Date = new Date()): Promise<void> {
  // Reports already looked at in this run, so one not due to widen is not picked again.
  const handled: string[] = [];
  for (let i = 0; i < 100; i++) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // The widest ring this report has reached by now. With a sighting, it stays where it is.
      const due = await client.query(
        `SELECT r.id, r.pet_id, r.alerted_km, p.name,
                EXISTS (SELECT 1 FROM sightings s WHERE s.lost_report_id = r.id) AS seen,
                EXTRACT(EPOCH FROM ($1::timestamptz - r.created_at)) / 3600 AS hours
         FROM lost_reports r JOIN pets p ON p.id = r.pet_id
         WHERE r.found_at IS NULL AND r.lat IS NOT NULL AND r.alerted_km < $2 AND NOT (r.id = ANY($3::uuid[]))
         ORDER BY r.created_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED`,
        [now, RINGS[RINGS.length - 1].km, handled]
      );
      const report = due.rows[0];
      if (!report) {
        await client.query('COMMIT');
        return;
      }
      handled.push(report.id);
      const reached = RINGS.filter((ring) => Number(report.hours) >= ring.afterHours).pop()!.km;
      const target = report.seen ? Math.max(report.alerted_km, RINGS[0].km) : reached;
      if (target > report.alerted_km) {
        const people = await client.query(
          `SELECT u.id FROM lost_reports r, users u
           WHERE r.id = $1 AND u.help_nearby AND u.home_lat IS NOT NULL AND ${KM} <= $2
             AND NOT EXISTS (SELECT 1 FROM pet_members m WHERE m.pet_id = r.pet_id AND m.user_id = u.id)
           ORDER BY u.id`,
          [report.id, target]
        );
        for (const person of people.rows) {
          const first = await client.query('INSERT INTO lost_alerts (lost_report_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id', [
            report.id,
            person.id,
          ]);
          if (first.rows.length === 0) continue;
          await notify(
            client,
            [person.id],
            {
              kind: 'lost_pet_nearby',
              title: { el: 'Χάθηκε κατοικίδιο κοντά σας', en: 'A pet is missing near you' },
              body: { el: `Χάθηκε κοντά σας: ${report.name}. Ανοίξτε για να δείτε τη φωτογραφία.`, en: `${report.name} went missing near you. Open to see the photo.` },
              data: { lost_id: report.id },
            },
            now
          );
        }
        await client.query('UPDATE lost_reports SET alerted_km = $2 WHERE id = $1', [report.id, target]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
setAfterLost(() => alertHelpers(pool));

// When a pet is found, everyone who sent a sighting from the app is thanked.
setOnFound(async (client, reportId, petId) => {
  const name = (await client.query('SELECT name FROM pets WHERE id = $1', [petId])).rows[0]?.name ?? '';
  const helpers = await client.query('SELECT DISTINCT user_id FROM sightings WHERE lost_report_id = $1 AND user_id IS NOT NULL', [reportId]);
  await notify(client, helpers.rows.map((h) => h.user_id), {
    kind: 'lost_pet_found',
    title: { el: 'Βρέθηκε!', en: 'Found!' },
    body: { el: `Το κατοικίδιο ${name} είναι πίσω στο σπίτι του. Ευχαριστούμε για τη βοήθεια.`, en: `${name} is back home. Thank you for helping.` },
    data: { lost_id: reportId },
  });
});

const presentHelp = (row: any) => ({ enabled: row.help_nearby, has_place: row.home_lat !== null });

export const getHelp = async (req: AuthRequest, res: Response) => {
  res.json(presentHelp((await pool.query('SELECT help_nearby, home_lat FROM users WHERE id = $1', [req.userId])).rows[0]));
};

// "Help find lost pets near me". Near is measured from one saved place, never shown again.
export const setHelp = async (req: AuthRequest, res: Response) => {
  const { enabled, lat, lng } = req.body ?? {};
  if (typeof enabled !== 'boolean') return sendError(res, 400, 'validation_failed', 'enabled must be true or false');
  const given = lat !== undefined || lng !== undefined;
  if (given && (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
    return sendError(res, 400, 'validation_failed', 'lat and lng must be a place on the map');
  }
  const current = (await pool.query('SELECT home_lat FROM users WHERE id = $1', [req.userId])).rows[0];
  if (enabled && !given && current.home_lat === null) return sendError(res, 400, 'validation_failed', 'Helping nearby needs a place to measure from');
  const updated = await pool.query(
    'UPDATE users SET help_nearby = $2, home_lat = COALESCE($3, home_lat), home_lng = COALESCE($4, home_lng) WHERE id = $1 RETURNING help_nearby, home_lat',
    [req.userId, enabled, given ? lat : null, given ? lng : null]
  );
  res.json(presentHelp(updated.rows[0]));
};

// Missing pets near a helper: what the public page shows, and how far.
export const listNearby = async (req: AuthRequest, res: Response) => {
  const rows = await pool.query(
    `SELECT r.id, r.token, p.name AS pet_name, (p.photo_file_id IS NOT NULL) AS has_photo, r.last_seen_at, r.description,
            round(r.lat::numeric, 3)::float8 AS lat, round(r.lng::numeric, 3)::float8 AS lng, ${KM} AS distance_km
     FROM lost_reports r JOIN pets p ON p.id = r.pet_id JOIN users u ON u.id = $1
     WHERE r.found_at IS NULL AND r.lat IS NOT NULL AND u.help_nearby AND u.home_lat IS NOT NULL AND ${KM} <= $2
       AND NOT EXISTS (SELECT 1 FROM pet_members m WHERE m.pet_id = r.pet_id AND m.user_id = u.id)
     ORDER BY distance_km LIMIT 50`,
    [req.userId, NEARBY_LIST_KM]
  );
  res.json(
    rows.rows.map(({ token, has_photo, distance_km, ...row }) => ({
      ...row,
      distance_km: Math.round(Number(distance_km) * 10) / 10,
      url: lostUrl(token),
      photo_url: has_photo ? `/l/${token}/photo` : null,
    }))
  );
};

// A sighting sent from inside the app.
export const appSighting = async (req: AuthRequest, res: Response) => {
  const outcome = await addSighting(req.params.id, 'app', req.userId!, req.body ?? {});
  if (outcome === 'closed') return sendError(res, 404, 'not_found', 'This pet is not marked as missing');
  if (outcome === 'busy') return sendError(res, 429, 'rate_limited', 'Many sightings were already sent today');
  res.status(201).json({ sent: true });
};

// Where things were is kept only as long as it is useful.
export async function purgeLostLocations(db: Pool, now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - KEEP_LOCATION_DAYS * 86400_000);
  await db.query(
    `UPDATE sightings s SET lat = NULL, lng = NULL
     WHERE s.lat IS NOT NULL AND (s.created_at < $1 OR EXISTS (SELECT 1 FROM lost_reports r WHERE r.id = s.lost_report_id AND r.found_at < $1))`,
    [cutoff]
  );
  await db.query('UPDATE lost_reports SET lat = NULL, lng = NULL WHERE lat IS NOT NULL AND found_at < $1', [cutoff]);
}
