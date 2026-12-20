import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { FieldError, httpsUrl, isError, phone, position, text } from './fields';

const STATUSES = ['pending', 'approved', 'rejected', 'suspended'];
const MAX_SHOPS_PER_PERSON = 5;
const MAX_BRANDS = 100;
// Changing one of these on an approved shop sends it back to be looked at again.
// Where it is on the map counts too: that decides whose "nearby" it is, and where points are earned.
const NEEDS_REVIEW = ['name', 'address', 'city', 'lat', 'lng'];

const COLUMNS = 'id, name, description, address, city, postal_code, phone, website, hours, brands, lat, lng, status';

// A shop as people see it: never who keeps it.
const present = (row: any) => {
  const { owner_id, approved_by, approved_at, status_note, created_at, updated_at, ...shop } = row;
  return shop;
};

function readBrands(value: unknown): string[] | FieldError {
  if (!Array.isArray(value)) return { error: 'brands must be a list' };
  if (value.length > MAX_BRANDS) return { error: 'too many brands' };
  const brands: string[] = [];
  for (const item of value) {
    const read = text(item, 'brand', 60, true);
    if (isError(read)) return read;
    if (!brands.includes(read as string)) brands.push(read as string);
  }
  return brands;
}

// The fields a keeper may set, read one by one. `partial` leaves out what was not sent.
function readShop(body: any, partial: boolean): Record<string, unknown> | FieldError {
  const values: Record<string, unknown> = {};
  const sent = (key: string) => !partial || body?.[key] !== undefined;

  const texts: Array<[string, number, boolean]> = [
    ['name', 120, true],
    ['description', 2000, false],
    ['address', 200, false],
    ['city', 100, false],
    ['postal_code', 10, false],
    ['hours', 500, false],
  ];
  for (const [key, max, required] of texts) {
    if (!sent(key)) continue;
    const read = text(body?.[key], key, max, required);
    if (isError(read)) return read;
    values[key] = read;
  }
  if (sent('phone')) {
    const read = phone(body?.phone, 'phone');
    if (isError(read)) return read;
    values.phone = read;
  }
  if (sent('website')) {
    const read = httpsUrl(body?.website, 'website');
    if (isError(read)) return read;
    values.website = read;
  }
  if (sent('brands')) {
    const read = readBrands(body?.brands ?? []);
    if (isError(read)) return read;
    values.brands = read;
  }
  if (!partial || body?.lat !== undefined || body?.lng !== undefined) {
    const read = position(body?.lat, body?.lng);
    if (isError(read)) return read;
    values.lat = read.lat;
    values.lng = read.lng;
  }
  return values;
}

export const registerShop = async (req: AuthRequest, res: Response) => {
  const values = readShop(req.body, false);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);

  const open = await pool.query("SELECT count(*)::int AS n FROM shops WHERE owner_id = $1 AND status IN ('pending', 'approved')", [req.userId]);
  if (req.userRole !== 'admin' && open.rows[0].n >= MAX_SHOPS_PER_PERSON) {
    return sendError(res, 400, 'validation_failed', 'You already have the most shops one account can keep');
  }

  const keys = Object.keys(values);
  const created = await pool.query(
    `INSERT INTO shops (owner_id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING ${COLUMNS}`,
    [req.userId, ...keys.map((k) => values[k])]
  );
  res.status(201).json(present(created.rows[0]));
};

export const myShops = async (req: AuthRequest, res: Response) => {
  const rows = await pool.query(`SELECT ${COLUMNS}, status_note FROM shops WHERE owner_id = $1 ORDER BY created_at`, [req.userId]);
  res.json(rows.rows.map((row) => ({ ...present(row), status_note: row.status_note })));
};

// The shop, if this person may see it: approved shops are open to all signed-in people;
// any other only to its keeper and to admins.
export async function shopFor(req: AuthRequest, id: string): Promise<{ row: any; mine: boolean } | null> {
  const row = (await pool.query(`SELECT ${COLUMNS}, owner_id FROM shops WHERE id = $1`, [id])).rows[0];
  if (!row) return null;
  const mine = row.owner_id === req.userId || req.userRole === 'admin';
  return mine || row.status === 'approved' ? { row, mine } : null;
}

// The shop, only if this person keeps it (or is an admin). Anyone else learns nothing.
export async function shopKeptBy(req: AuthRequest, id: string): Promise<any | null> {
  const found = await shopFor(req, id);
  return found?.mine ? found.row : null;
}

export const getShop = async (req: AuthRequest, res: Response) => {
  const found = await shopFor(req, req.params.id);
  if (!found) return sendError(res, 404, 'not_found', 'Not found');
  res.json(present(found.row));
};

export const updateShop = async (req: AuthRequest, res: Response) => {
  const current = await shopKeptBy(req, req.params.id);
  if (!current) return sendError(res, 404, 'not_found', 'Not found');
  const values = readShop(req.body, true);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);

  const keys = Object.keys(values);
  if (keys.length === 0) return res.json(present(current));

  // A shop that was approved under one name does not get to trade under another unchecked.
  const isAdmin = req.userRole === 'admin';
  const review = !isAdmin && NEEDS_REVIEW.some((k) => k in values && values[k] !== current[k]);
  // Who keeps the shop and whether it is approved are looked at again as the change is
  // written: the shop may have changed hands, or been approved, a moment ago.
  const updated = await pool.query(
    `UPDATE shops SET ${keys.map((k, i) => `${k} = $${i + 4}`).join(', ')}, updated_at = NOW(),
            approved_at = CASE WHEN $3 AND status = 'approved' THEN NULL ELSE approved_at END,
            approved_by = CASE WHEN $3 AND status = 'approved' THEN NULL ELSE approved_by END,
            status = CASE WHEN $3 AND status = 'approved' THEN 'pending' ELSE status END
     WHERE id = $1 AND (owner_id = $2 OR $2 IS NULL) RETURNING ${COLUMNS}`,
    [current.id, isAdmin ? null : req.userId, review, ...keys.map((k) => values[k])]
  );
  if (updated.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.json(present(updated.rows[0]));
};

export const adminListShops = async (req: AuthRequest, res: Response) => {
  const status = req.query.status === undefined ? null : String(req.query.status);
  if (status !== null && !STATUSES.includes(status)) return sendError(res, 400, 'validation_failed', 'Unknown status');
  const rows = await pool.query(
    `SELECT s.id, s.name, s.description, s.address, s.city, s.postal_code, s.phone, s.website, s.hours, s.brands, s.lat, s.lng,
            s.status, s.status_note, s.created_at, u.email AS owner_email
     FROM shops s LEFT JOIN users u ON u.id = s.owner_id
     WHERE ($1::text IS NULL OR s.status = $1) ORDER BY s.created_at DESC LIMIT 500`,
    [status]
  );
  res.json(rows.rows);
};

export const adminSetStatus = async (req: AuthRequest, res: Response) => {
  const status = req.body?.status;
  if (typeof status !== 'string' || !STATUSES.includes(status)) return sendError(res, 400, 'validation_failed', 'Unknown status');
  const note = text(req.body?.note, 'note', 500);
  if (isError(note)) return sendError(res, 400, 'validation_failed', note.error);

  const updated = await pool.query(
    `UPDATE shops SET status = $2::text, status_note = $3,
            approved_at = CASE WHEN $2::text = 'approved' THEN NOW() ELSE NULL END,
            approved_by = CASE WHEN $2::text = 'approved' THEN $4::uuid ELSE NULL END,
            updated_at = NOW()
     WHERE id = $1 RETURNING ${COLUMNS}, status_note`,
    [req.params.id, status, note, req.userId]
  );
  if (updated.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.json(updated.rows[0]);
};

// Gives the shop to the account with this email: how a shop registered by an admin
// reaches the person who runs it.
export const adminSetOwner = async (req: AuthRequest, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const user = (await pool.query('SELECT id, email_verified_at FROM users WHERE lower(email) = $1', [email])).rows[0];
  if (!email || !user) return sendError(res, 404, 'not_found', 'There is no account with that email');
  // Anyone can register with someone else's address. A shop goes only to an account that has
  // shown it receives mail there (by resetting its password) or signed in with Google or Apple.
  if (!user.email_verified_at) {
    return sendError(res, 400, 'email_unverified', 'That account has not proven it owns its email yet. Ask the person to use "Forgot password" once, or to sign in with Google or Apple.');
  }
  const updated = await pool.query(`UPDATE shops SET owner_id = $2, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [req.params.id, user.id]);
  if (updated.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.json(updated.rows[0]);
};
