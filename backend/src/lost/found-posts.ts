import { Request, Response, Router } from 'express';
import { Pool } from 'pg';
import { pool } from '../config/db';
import { asyncHandler, sendError } from '../http/errors';
import { authMiddleware, AuthRequest, requireAdmin } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { photoReceiver, removePublicPhoto, storePublicPhoto } from '../places/photos';
import { photoUrl } from '../places/listings';
import { notify } from '../push/notify';

const SPECIES = ['dog', 'cat', 'other'];
const LIST_KM = 25;
const TELL_OWNERS_KM = 10;
const MAX_OPEN = 3;
const MAX_PER_DAY = 5;
const LIFETIME_DAYS = 30;

// Kilometres from a post `f` to the point ($lat, $lng) given as parameters.
const km = (lat: string, lng: string, a = 'f.lat', b = 'f.lng') => `6371 * 2 * asin(LEAST(1, sqrt(
  power(sin(radians(${lat} - ${a}) / 2), 2) + cos(radians(${a})) * cos(radians(${lat})) * power(sin(radians(${lng} - ${b}) / 2), 2))))`;

// The place is shown to about a kilometre: the finder may be at home.
const COLUMNS = `f.id, f.photo_name, round(f.lat::numeric, 2)::float8 AS lat, round(f.lng::numeric, 2)::float8 AS lng,
                 f.species, f.description, f.contact, f.created_at, f.user_id`;

// A post as people see it: never who made it.
const present = (row: any, viewerId: string) => {
  const { user_id, photo_name, distance_km, ...post } = row;
  return {
    ...post,
    photo_url: photoUrl(photo_name),
    mine: user_id === viewerId,
    ...(distance_km === undefined ? {} : { distance_km: Math.round(Number(distance_km)) }),
  };
};

const coordinate = (value: unknown, limit: number): number | null => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

const createPost = async (req: AuthRequest, res: Response) => {
  const body = req.body ?? {};
  const lat = coordinate(body.lat, 90);
  const lng = coordinate(body.lng, 180);
  if (lat === null || lng === null) return sendError(res, 400, 'validation_failed', 'Where the pet was found is needed');
  const species = body.species === undefined || body.species === '' ? null : body.species;
  if (species !== null && !SPECIES.includes(species)) return sendError(res, 400, 'validation_failed', 'species must be dog, cat or other');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > 1000) return sendError(res, 400, 'validation_failed', 'description is too long');
  const contact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 200) : '';

  const file = (req as Request & { file?: { buffer: Buffer } }).file;
  if (!file) return sendError(res, 400, 'validation_failed', 'A photo of the pet is needed');

  const counts = (
    await pool.query(
      `SELECT count(*) FILTER (WHERE closed_at IS NULL)::int AS open, count(*) FILTER (WHERE created_at > NOW() - interval '1 day')::int AS today
       FROM found_posts WHERE user_id = $1`,
      [req.userId]
    )
  ).rows[0];
  if (counts.open >= MAX_OPEN || counts.today >= MAX_PER_DAY) return sendError(res, 429, 'rate_limited', 'You already have several found-pet posts. Close one first.');

  const name = await storePublicPhoto(file.buffer);
  if (!name) return sendError(res, 400, 'file_rejected', 'The photo must be a JPEG or PNG picture');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const made = await client.query(
      `INSERT INTO found_posts AS f (user_id, photo_name, lat, lng, species, description, contact) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
      [req.userId, name, lat, lng, species, description || null, contact || null]
    );
    // Owners of a pet missing near here may be looking at their own pet. They are told once;
    // what the finder wrote is read inside the app.
    const owners = await client.query(
      `SELECT DISTINCT ON (m.user_id) m.user_id, p.name, p.id AS pet_id
       FROM lost_reports r JOIN pets p ON p.id = r.pet_id JOIN pet_members m ON m.pet_id = p.id AND m.role = 'owner'
       WHERE r.found_at IS NULL AND r.lat IS NOT NULL AND m.user_id <> $3 AND ${km('$1', '$2', 'r.lat', 'r.lng')} <= ${TELL_OWNERS_KM}
       ORDER BY m.user_id, r.created_at DESC`,
      [lat, lng, req.userId]
    );
    for (const owner of owners.rows) {
      await notify(client, [owner.user_id], {
        kind: 'own_pet_alert',
        title: { el: 'Βρέθηκε κατοικίδιο κοντά', en: 'A pet was found nearby' },
        body: {
          el: `Κάποιος βρήκε ένα κατοικίδιο κοντά στο σημείο όπου χάθηκε: ${owner.name}. Ανοίξτε την εφαρμογή για να δείτε τη φωτογραφία.`,
          en: `Someone found a pet near where ${owner.name} went missing. Open the app to see the photo.`,
        },
        data: { pet_id: owner.pet_id, found_post_id: made.rows[0].id },
      });
    }
    await client.query('COMMIT');
    res.status(201).json(present(made.rows[0], req.userId!));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    // Nothing points at the photo: do not leave it behind.
    await removePublicPhoto(name);
    throw error;
  } finally {
    client.release();
  }
};

// Found pets near a point the app gives (where the phone is, or where a pet went missing).
const listPosts = async (req: AuthRequest, res: Response) => {
  const lat = coordinate(req.query.lat, 90);
  const lng = coordinate(req.query.lng, 180);
  if (lat === null || lng === null) return sendError(res, 400, 'validation_failed', 'lat and lng are needed');
  const rows = await pool.query(
    `SELECT ${COLUMNS}, ${km('$1', '$2')} AS distance_km FROM found_posts f
     WHERE f.closed_at IS NULL AND ${km('$1', '$2')} <= ${LIST_KM} ORDER BY distance_km, f.created_at DESC LIMIT 100`,
    [lat, lng]
  );
  res.json(rows.rows.map((row) => present(row, req.userId!)));
};

const listMine = async (req: AuthRequest, res: Response) => {
  const rows = await pool.query(`SELECT ${COLUMNS} FROM found_posts f WHERE f.user_id = $1 AND f.closed_at IS NULL ORDER BY f.created_at DESC`, [req.userId]);
  res.json(rows.rows.map((row) => present(row, req.userId!)));
};

// Takes a post down: off the list, and its photo no longer served.
async function close(db: Pool, where: string, params: unknown[]): Promise<number> {
  const closed = await db.query(
    `UPDATE found_posts f SET closed_at = NOW(), photo_name = NULL FROM (SELECT id, photo_name FROM found_posts WHERE closed_at IS NULL AND ${where} FOR UPDATE) old
     WHERE f.id = old.id RETURNING old.photo_name`,
    params
  );
  for (const row of closed.rows) await removePublicPhoto(row.photo_name);
  return closed.rows.length;
}

const closeMine = async (req: AuthRequest, res: Response) => {
  if ((await close(pool, 'id = $1 AND user_id = $2', [req.params.id, req.userId])) === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.status(204).send();
};

const adminRemove = async (req: AuthRequest, res: Response) => {
  if ((await close(pool, 'id = $1', [req.params.id])) === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.status(204).send();
};

// A post that is 30 days old has done what it could.
export async function purgeFoundPosts(db: Pool, now: Date = new Date()): Promise<void> {
  await close(db, 'created_at < $1', [new Date(now.getTime() - LIFETIME_DAYS * 86400_000)]);
}

// Under /api/found-posts
export const foundPostsRouter = Router();
foundPostsRouter.use(authMiddleware);
foundPostsRouter.post('/', photoReceiver(6), asyncHandler(createPost));
foundPostsRouter.get('/', asyncHandler(listPosts));
foundPostsRouter.get('/mine', asyncHandler(listMine));
foundPostsRouter.post('/:id/close', validateParam('id', 'uuid'), asyncHandler(closeMine));

// Under /api/admin
export const adminFoundPostsRouter = Router();
adminFoundPostsRouter.delete('/found-posts/:id', authMiddleware, requireAdmin, validateParam('id', 'uuid'), asyncHandler(adminRemove));
