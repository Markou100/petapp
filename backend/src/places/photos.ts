import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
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

// Receives one photo of at most 5 MB, in memory, so nothing touches the disk before it is
// checked, along with at most `fields` short text fields.
export function photoReceiver(fields: number) {
  const receiver = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields, fieldSize: 4096, parts: fields + 2 } });
  return (req: Request, res: Response, next: NextFunction): void => receive(receiver, req, res, next);
}

export const receivePhoto = photoReceiver(0);

function receive(receiver: multer.Multer, req: Request, res: Response, next: NextFunction): void {
  receiver.single('photo')(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return void (error.code === 'LIMIT_FILE_SIZE'
        ? sendError(res, 400, 'file_too_large', 'The photo is too large')
        : sendError(res, 400, 'file_rejected', 'The file was not accepted'));
    }
    // Anything else the form reader objects to is a malformed request, not a server fault.
    sendError(res, 400, 'file_rejected', 'The request could not be read');
  });
}

// Cleans a picture and stores it for public serving. Returns its name, or null when the file
// is not a JPEG or PNG picture that can be cleaned.
export async function storePublicPhoto(buffer: Buffer): Promise<string | null> {
  if (buffer.length > MAX_BYTES) return null;
  // What the file is comes from its bytes, never from its name.
  const mime = detectType(buffer);
  const extension = mime ? EXTENSION[mime] : undefined;
  // Where it was taken and by whom is removed; a file that cannot be cleaned is refused.
  const cleaned = extension ? stripImageMetadata(buffer, mime!) : null;
  if (!extension || !cleaned) return null;
  const name = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.promises.mkdir(publicDir(), { recursive: true });
  await fs.promises.writeFile(path.join(publicDir(), name), cleaned, { flag: 'wx' });
  return name;
}

export async function removePublicPhoto(name: string | null | undefined): Promise<void> {
  if (name && NAME.test(name)) await fs.promises.unlink(path.join(publicDir(), name)).catch(() => undefined);
}

// The listing whose photo this person may set: a place for an admin, a shop for its keeper
// or an admin. Run before the upload is read, so nobody else's file is ever taken in.
export const mayEditListing = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { type, id } = req.params;
  const listing = isListingType(type) ? await findListing(pool, type, id) : null;
  // A keeper publishes a photo only for a shop an admin has approved.
  const allowed = listing && (req.userRole === 'admin' || (listing.type === 'shop' && listing.visible && listing.owner_id === req.userId));
  if (!allowed) return void sendError(res, 404, 'not_found', 'Not found');
  next();
};

// Sets the photo of a place (admin) or of a shop (its keeper or an admin).
export const setListingPhoto = async (req: AuthRequest, res: Response) => {
  const { type, id } = req.params;
  const listing = isListingType(type) ? await findListing(pool, type, id) : null;
  if (!listing) return sendError(res, 404, 'not_found', 'Not found');

  const file = (req as Request & { file?: { buffer: Buffer } }).file;
  if (!file) return sendError(res, 400, 'validation_failed', 'photo is required');
  if (file.buffer.length > MAX_BYTES) return sendError(res, 400, 'file_too_large', 'The photo is too large');
  const name = await storePublicPhoto(file.buffer);
  if (!name) return sendError(res, 400, 'file_rejected', 'The photo must be a JPEG or PNG picture');

  const table = listing.type === 'shop' ? 'shops' : 'places';
  const remove = (file: string) => fs.promises.unlink(path.join(publicDir(), file)).catch(() => undefined);
  let before: string | null = null;
  try {
    // The row is held while its photo changes, and who keeps a shop is checked again: it
    // may have changed hands while the picture was on its way.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = (await client.query(`SELECT photo_name${table === 'shops' ? ', owner_id, status' : ''} FROM ${table} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      const still = row && (req.userRole === 'admin' || (table === 'shops' && row.owner_id === req.userId && row.status === 'approved'));
      if (!still) {
        await client.query('ROLLBACK');
        await remove(name);
        return sendError(res, 404, 'not_found', 'Not found');
      }
      before = row.photo_name;
      await client.query(`UPDATE ${table} SET photo_name = $2, updated_at = NOW() WHERE id = $1`, [id, name]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    // Nothing points at the new file: do not leave it behind.
    await remove(name);
    throw error;
  }
  if (before && NAME.test(before)) await remove(before);

  res.json({ photo_url: photoUrl(name) });
};

// An admin takes a listing's photo down.
export const removeListingPhoto = async (req: AuthRequest, res: Response) => {
  const { type, id } = req.params;
  if (!isListingType(type)) return sendError(res, 404, 'not_found', 'Not found');
  const table = type === 'shop' ? 'shops' : 'places';
  const before = await pool.query(
    `UPDATE ${table} t SET photo_name = NULL, updated_at = NOW() FROM (SELECT id, photo_name FROM ${table} WHERE id = $1 FOR UPDATE) old
     WHERE t.id = old.id RETURNING old.photo_name`,
    [id]
  );
  if (before.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  const name = before.rows[0].photo_name;
  if (name && NAME.test(name)) await fs.promises.unlink(path.join(publicDir(), name)).catch(() => undefined);
  res.status(204).send();
};

// Serves a public photo: only a name this server made, and only while a shop, a place or
// an open found-pet post still shows it. A file that outlived its record is not served.
export const getMedia = async (req: Request, res: Response) => {
  const name = String(req.params.name);
  if (!NAME.test(name)) return res.status(404).end();
  const shown = (
    await pool.query(
      `SELECT CASE
         WHEN EXISTS (SELECT 1 FROM found_posts WHERE photo_name = $1 AND closed_at IS NULL) THEN 'found'
         WHEN EXISTS (SELECT 1 FROM shops WHERE photo_name = $1) OR EXISTS (SELECT 1 FROM places WHERE photo_name = $1) THEN 'listing'
       END AS kind`,
      [name]
    )
  ).rows[0].kind;
  const location = path.join(publicDir(), name);
  if (!shown || !fs.existsSync(location)) return res.status(404).end();
  res.setHeader('Content-Type', name.endsWith('.png') ? 'image/png' : 'image/jpeg');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  // A listing photo is kept briefly; a found-pet photo not at all, so it goes when its post does.
  res.setHeader('Cache-Control', shown === 'found' ? 'no-store' : 'public, max-age=3600');
  fs.createReadStream(location).on('error', () => res.destroy()).pipe(res);
};
