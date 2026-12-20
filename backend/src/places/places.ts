import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { FieldError, httpsUrl, isError, phone, position, text } from '../shops/fields';
import { listVisible, photoUrl } from './listings';

const KINDS = ['cafe', 'bar', 'restaurant', 'other'];
const COLUMNS = 'id, name, kind, description, address, city, postal_code, phone, website, hours, lat, lng, pets_allowed, water_bowl, size_limit, photo_name, hidden_at';

const present = (row: any) => {
  const { photo_name, hidden_at, ...place } = row;
  return { ...place, photo_url: photoUrl(photo_name), hidden: hidden_at !== null };
};

function readPlace(body: any, partial: boolean): Record<string, unknown> | FieldError {
  const values: Record<string, unknown> = {};
  const sent = (key: string) => !partial || body?.[key] !== undefined;

  for (const [key, max, required] of [['name', 120, true], ['description', 2000, false], ['address', 200, false], ['city', 100, false], ['postal_code', 10, false], ['hours', 500, false], ['size_limit', 120, false]] as const) {
    if (!sent(key)) continue;
    const read = text(body?.[key], key, max, required);
    if (isError(read)) return read;
    values[key] = read;
  }
  if (sent('kind')) {
    if (typeof body?.kind !== 'string' || !KINDS.includes(body.kind)) return { error: 'kind must be cafe, bar, restaurant or other' };
    values.kind = body.kind;
  }
  if (sent('pets_allowed')) {
    if (body?.pets_allowed !== 'inside' && body?.pets_allowed !== 'outside') return { error: 'pets_allowed must be inside or outside' };
    values.pets_allowed = body.pets_allowed;
  }
  if (sent('water_bowl')) {
    if (typeof body?.water_bowl !== 'boolean') return { error: 'water_bowl must be true or false' };
    values.water_bowl = body.water_bowl;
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
  if (!partial || body?.lat !== undefined || body?.lng !== undefined) {
    const read = position(body?.lat, body?.lng);
    if (isError(read)) return read;
    values.lat = read.lat;
    values.lng = read.lng;
  }
  return values;
}

export const adminListPlaces = async (_req: AuthRequest, res: Response) => {
  res.json((await pool.query(`SELECT ${COLUMNS} FROM places ORDER BY created_at DESC LIMIT 1000`)).rows.map(present));
};

export const adminCreatePlace = async (req: AuthRequest, res: Response) => {
  const values = readPlace(req.body, false);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);
  const keys = Object.keys(values);
  const made = await pool.query(
    `INSERT INTO places (created_by, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING ${COLUMNS}`,
    [req.userId, ...keys.map((k) => values[k])]
  );
  res.status(201).json(present(made.rows[0]));
};

export const adminUpdatePlace = async (req: AuthRequest, res: Response) => {
  const values = readPlace(req.body, true);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);
  const keys = Object.keys(values);
  const updated = keys.length
    ? await pool.query(`UPDATE places SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [
        req.params.id,
        ...keys.map((k) => values[k]),
      ])
    : await pool.query(`SELECT ${COLUMNS} FROM places WHERE id = $1`, [req.params.id]);
  if (updated.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.json(present(updated.rows[0]));
};

// Takes a place off the map, its page and check-ins, or puts it back.
export const adminSetHidden = async (req: AuthRequest, res: Response) => {
  if (typeof req.body?.hidden !== 'boolean') return sendError(res, 400, 'validation_failed', 'hidden must be true or false');
  const updated = await pool.query(
    `UPDATE places SET hidden_at = CASE WHEN $2 THEN COALESCE(hidden_at, NOW()) ELSE NULL END, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`,
    [req.params.id, req.body.hidden]
  );
  if (updated.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.json(present(updated.rows[0]));
};

// Everything on the map: approved shops and places that are not hidden.
export const getMap = async (req: AuthRequest, res: Response) => {
  res.json(await listVisible(req.userId!));
};
