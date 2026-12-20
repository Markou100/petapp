import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { detectType } from '../files/storage';
import { stripImageMetadata } from '../qr/metadata';
import { findListing, isListingType, photoUrl } from './listings';

const MAX_BYTES = 5 * 1024 * 1024;
const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' };
const NAME = /^[a-f0-9]{32}\.(jpg|png)$/;

// Photos of shops and places are public, unlike everything about a pet. They live in
// their own folder and are only ever stored after being cleaned.
const publicDir = () => path.join(env.uploadsDir, 'public');

// Sets the photo of a place (admin) or of a shop (its keeper or an admin).
export const setListingPhoto = async (req: AuthRequest, res: Response) => {
  const { type, id } = req.params;
  const listing = isListingType(type) ? await findListing(pool, type, id) : null;
  const allowed = listing && (req.userRole === 'admin' || (listing.type === 'shop' && listing.owner_id === req.userId));
  if (!allowed) return sendError(res, 404, 'not_found', 'Not found');

  const file = (req as Request & { file?: { buffer: Buffer } }).file;
  if (!file) return sendError(res, 400, 'validation_failed', 'photo is required');
  if (file.buffer.length > MAX_BYTES) return sendError(res, 400, 'file_too_large', 'The photo is too large');
  // What the file is comes from its bytes, never from its name.
  const mime = detectType(file.buffer);
  const extension = mime ? EXTENSION[mime] : undefined;
  // Where it was taken and by whom is removed; a file that cannot be cleaned is refused.
  const cleaned = extension ? stripImageMetadata(file.buffer, mime!) : null;
  if (!extension || !cleaned) return sendError(res, 400, 'file_rejected', 'The photo must be a JPEG or PNG picture');

  const name = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.promises.mkdir(publicDir(), { recursive: true });
  await fs.promises.writeFile(path.join(publicDir(), name), cleaned, { flag: 'wx' });

  const table = listing.type === 'shop' ? 'shops' : 'places';
  const before = (await pool.query(`SELECT photo_name FROM ${table} WHERE id = $1`, [id])).rows[0]?.photo_name;
  await pool.query(`UPDATE ${table} SET photo_name = $2, updated_at = NOW() WHERE id = $1`, [id, name]);
  if (before && NAME.test(before)) await fs.promises.unlink(path.join(publicDir(), before)).catch(() => undefined);

  res.json({ photo_url: photoUrl(name) });
};

// Serves a public photo. Only names this server made are looked for.
export const getMedia = (req: Request, res: Response) => {
  const name = String(req.params.name);
  const location = path.join(publicDir(), name);
  if (!NAME.test(name) || !fs.existsSync(location)) return res.status(404).end();
  res.setHeader('Content-Type', name.endsWith('.png') ? 'image/png' : 'image/jpeg');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  // The name changes whenever the photo does, so it can be kept for a long time.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(location).on('error', () => res.destroy()).pipe(res);
};
