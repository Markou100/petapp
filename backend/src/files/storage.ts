import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { Pool } from 'pg';
import { env } from '../config/env';
import { sendError } from '../http/errors';

const MB = 1024 * 1024;
export const UPLOAD_HARD_LIMIT = 15 * MB;

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
export const PHOTO = { allowed: IMAGE_TYPES, maxBytes: 10 * MB };
export const ATTACHMENT = { allowed: [...IMAGE_TYPES, 'application/pdf'], maxBytes: 15 * MB };

export class FileError extends Error {
  constructor(public code: 'file_rejected' | 'file_too_large') {
    super(code);
  }
}

// Works out what a file is from its first bytes. Its name and the type the sender claims are ignored.
export function detectType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.toString('latin1', 4, 8) === 'ftyp') {
    const brand = buffer.toString('latin1', 8, 12);
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
  }
  if (buffer.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export function storedPath(storedName: string): string {
  return path.join(env.uploadsDir, storedName);
}

// Checks an uploaded file and keeps it under a random name. Throws FileError when it is not acceptable.
export async function storeFile(
  pool: Pool,
  input: { petId: string; uploadedBy: string; buffer: Buffer; originalName?: string; allowed: string[]; maxBytes: number }
): Promise<{ id: string; mime: string; size_bytes: number }> {
  const mime = detectType(input.buffer);
  if (!mime || !input.allowed.includes(mime)) throw new FileError('file_rejected');
  if (input.buffer.length > input.maxBytes) throw new FileError('file_too_large');

  const storedName = crypto.randomBytes(24).toString('hex');
  await fs.promises.mkdir(env.uploadsDir, { recursive: true });
  await fs.promises.writeFile(storedPath(storedName), input.buffer, { mode: 0o600 });

  try {
    const created = await pool.query(
      `INSERT INTO files (pet_id, uploaded_by, stored_name, mime, size_bytes, original_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, mime, size_bytes`,
      [input.petId, input.uploadedBy, storedName, mime, input.buffer.length, (input.originalName || '').slice(0, 200) || null]
    );
    return created.rows[0];
  } catch (error) {
    await fs.promises.unlink(storedPath(storedName)).catch(() => undefined);
    throw error;
  }
}

// Removes stored files from disk. A missing file is fine; a name that points outside the folder is skipped.
export function removeStoredFiles(storedNames: string[], uploadsDir: string = env.uploadsDir): void {
  const root = path.resolve(uploadsDir) + path.sep;
  for (const name of storedNames) {
    const resolved = path.resolve(uploadsDir, name);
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

// Deletes file rows and then their files. Call after the rows that pointed at them are gone or changed.
export async function deleteFiles(pool: Pool, fileIds: string[]): Promise<void> {
  if (fileIds.length === 0) return;
  const removed = await pool.query('DELETE FROM files WHERE id = ANY($1) RETURNING stored_name', [fileIds]);
  removeStoredFiles(removed.rows.map((r) => r.stored_name));
}

const receiver = multer({ storage: multer.memoryStorage(), limits: { fileSize: UPLOAD_HARD_LIMIT, files: 1 } });

// Receives at most one file in the named form field, in memory, so nothing touches the disk before it is checked.
export function receiveFile(field: string): RequestHandler {
  const handler = receiver.single(field);
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, (error: unknown) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        return error.code === 'LIMIT_FILE_SIZE'
          ? sendError(res, 400, 'file_too_large', 'The file is too large')
          : sendError(res, 400, 'file_rejected', 'The file was not accepted');
      }
      next(error);
    });
  };
}

export function sendFileError(res: Response, error: FileError): Response {
  return error.code === 'file_too_large'
    ? sendError(res, 400, 'file_too_large', 'The file is too large')
    : sendError(res, 400, 'file_rejected', 'This kind of file is not accepted');
}
