import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { NextFunction, Request, RequestHandler, Response } from 'express';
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

// Where a stored file lives. A name that would lead outside the uploads folder is refused.
export function storedPath(storedName: string): string {
  const root = path.resolve(env.uploadsDir) + path.sep;
  const resolved = path.resolve(env.uploadsDir, storedName);
  if (!resolved.startsWith(root)) throw new Error('Stored file name leads outside the uploads folder');
  return resolved;
}

export interface PreparedFile {
  storedName: string;
  mime: string;
  size: number;
  originalName: string | null;
}

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

// Checks an uploaded file and writes it to disk under a random name. Throws FileError
// when it is not acceptable. The caller records it with recordFile, and removes it
// from disk if that does not happen.
export async function prepareFile(
  file: { buffer: Buffer; originalname?: string },
  rules: { allowed: string[]; maxBytes: number }
): Promise<PreparedFile> {
  const mime = detectType(file.buffer);
  if (!mime || !rules.allowed.includes(mime)) throw new FileError('file_rejected');
  if (file.buffer.length > rules.maxBytes) throw new FileError('file_too_large');

  const storedName = crypto.randomBytes(24).toString('hex');
  try {
    await fs.promises.mkdir(env.uploadsDir, { recursive: true });
    await fs.promises.writeFile(storedPath(storedName), file.buffer, { mode: 0o600 });
  } catch (error) {
    // A write that failed part-way must not leave a piece of the file behind.
    await fs.promises.unlink(path.join(env.uploadsDir, storedName)).catch(() => undefined);
    throw error;
  }

  return {
    storedName,
    mime,
    size: file.buffer.length,
    originalName: (file.originalname || '').slice(0, 200) || null,
  };
}

// Records a prepared file as belonging to a pet. Pass the transaction's connection so the
// record appears together with whatever points at it.
export async function recordFile(db: Queryable, petId: string, uploadedBy: string, file: PreparedFile): Promise<string> {
  const created = await db.query(
    `INSERT INTO files (pet_id, uploaded_by, stored_name, mime, size_bytes, original_name)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [petId, uploadedBy, file.storedName, file.mime, file.size, file.originalName]
  );
  return created.rows[0].id;
}

// Deletes the records of files that nothing points at any more, on the transaction's
// connection, and returns the names to remove from disk once it has committed.
// A file still attached to a timeline entry, or still a pet's photo, is left alone,
// and only files recorded under `petId` are ever touched.
export async function forgetFiles(db: Queryable, petId: string, fileIds: (string | null)[]): Promise<string[]> {
  const ids = fileIds.filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  const removed = await db.query(
    `DELETE FROM files f
     WHERE f.id = ANY($1) AND f.pet_id = $2
       AND NOT EXISTS (SELECT 1 FROM timeline_entry_files ef WHERE ef.file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM pets p WHERE p.photo_file_id = f.id)
     RETURNING f.stored_name`,
    [ids, petId]
  );
  return removed.rows.map((r) => r.stored_name);
}

// A weight as the app accepts it: a number, or text with a dot or a comma, between
// 0.01 and 500 once rounded to the two decimals that are stored. Anything else is null.
export function readWeight(value: unknown): number | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(value)) n = Number(value.trim().replace(',', '.'));
  else return null;
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 100) / 100;
  return rounded >= 0.01 && rounded <= 500 ? rounded : null;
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
