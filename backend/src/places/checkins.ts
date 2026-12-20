import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { listingOfCode } from './stickers';

const POINTS = 10;
const MAX_METRES = 150;
const FLAG_AT = 3;

// Metres between two points on the Earth.
function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const totals = async (userId: string) =>
  (await pool.query('SELECT COALESCE(sum(points), 0)::int AS total, count(*)::int AS visits FROM checkins WHERE user_id = $1', [userId])).rows[0];

// What was scanned: the code itself, or the whole link printed in the sticker.
function readCode(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  const fromLink = raw.match(/\/p\/([A-Za-z0-9]{10})\/?$/);
  return (fromLink ? fromLink[1] : raw).toUpperCase();
}

// A sticker scanned inside the app. The first visit to a listing earns points, once,
// and only with the phone at the listing.
export const checkIn = async (req: AuthRequest, res: Response) => {
  const { lat, lng } = req.body ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return sendError(res, 400, 'validation_failed', 'The phone’s position is needed to check in');
  }
  const code = readCode(req.body?.code);
  const listing = await listingOfCode(code);
  if (!listing) return sendError(res, 404, 'invalid_code', 'That sticker is not in use');
  // A keeper does not collect points at their own shop.
  if (listing.owner_id && listing.owner_id === req.userId) return sendError(res, 400, 'own_listing', 'You cannot check in at your own shop');
  if (listing.lat === null || listing.lng === null) return sendError(res, 400, 'no_position', 'This listing has no place on the map yet');
  if (metresBetween({ lat, lng }, { lat: listing.lat, lng: listing.lng }) > MAX_METRES) {
    return sendError(res, 400, 'too_far', 'You need to be at the place to check in');
  }

  // The database allows one visit per listing per person: simultaneous scans cannot both count.
  // Written only if, at this very moment, the sticker is still in use and the listing still
  // shown: a sticker replaced or a place hidden a moment ago earns nothing.
  const made = await pool.query(
    `INSERT INTO checkins (user_id, listing_type, listing_id, points)
     SELECT $1, k.listing_type, k.listing_id, $4 FROM stickers k
     WHERE k.code = $5 AND k.replaced_at IS NULL AND k.listing_type = $2 AND k.listing_id = $3
       AND CASE k.listing_type
             WHEN 'shop' THEN EXISTS (SELECT 1 FROM shops s WHERE s.id = k.listing_id AND s.status = 'approved')
             ELSE EXISTS (SELECT 1 FROM places p WHERE p.id = k.listing_id AND p.hidden_at IS NULL)
           END
     ON CONFLICT (user_id, listing_type, listing_id) DO NOTHING RETURNING id`,
    [req.userId, listing.type, listing.id, POINTS, code]
  );
  const visit = (
    await pool.query('SELECT id, as_described FROM checkins WHERE user_id = $1 AND listing_type = $2 AND listing_id = $3', [req.userId, listing.type, listing.id])
  ).rows[0];
  // No visit on record means the sticker or listing went away between the two looks.
  if (!visit) return sendError(res, 404, 'invalid_code', 'That sticker is not in use');
  const awarded = made.rows.length > 0;
  res.json({
    awarded,
    points: awarded ? POINTS : 0,
    total: (await totals(req.userId!)).total,
    checkin_id: visit.id,
    // Asked once, about places only: they are the ones that declare how they treat pets.
    ask_feedback: listing.type === 'place' && visit.as_described === null,
    listing: { type: listing.type, id: listing.id, name: listing.name },
  });
};

// "Was it pet-friendly as described?" One answer per visit.
export const giveFeedback = async (req: AuthRequest, res: Response) => {
  if (typeof req.body?.as_described !== 'boolean') return sendError(res, 400, 'validation_failed', 'as_described must be true or false');
  const visit = (await pool.query("SELECT as_described FROM checkins WHERE id = $1 AND user_id = $2 AND listing_type = 'place'", [req.params.id, req.userId])).rows[0];
  if (!visit) return sendError(res, 404, 'not_found', 'Not found');
  const saved = await pool.query('UPDATE checkins SET as_described = $2, answered_at = NOW() WHERE id = $1 AND as_described IS NULL RETURNING id', [
    req.params.id,
    req.body.as_described,
  ]);
  if (saved.rows.length === 0) return sendError(res, 409, 'already_answered', 'This was already answered');
  res.status(204).send();
};

export const getPoints = async (req: AuthRequest, res: Response) => {
  res.json(await totals(req.userId!));
};

// Places that several visitors said were not as described.
export const adminFlagged = async (_req: AuthRequest, res: Response) => {
  const rows = await pool.query(
    `SELECT p.id, p.name, p.city, (p.hidden_at IS NOT NULL) AS hidden,
            count(*) FILTER (WHERE c.as_described = FALSE)::int AS no_answers,
            count(*) FILTER (WHERE c.as_described = TRUE)::int AS yes_answers
     FROM places p JOIN checkins c ON c.listing_type = 'place' AND c.listing_id = p.id
     GROUP BY p.id HAVING count(*) FILTER (WHERE c.as_described = FALSE) >= ${FLAG_AT}
     ORDER BY no_answers DESC`
  );
  res.json(rows.rows);
};
