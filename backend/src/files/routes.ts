import fs from 'fs';
import { Router } from 'express';
import { pool } from '../config/db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { validateParam } from '../middleware/validate';
import { asyncHandler, sendError } from '../http/errors';
import { petRole } from '../pets/access';
import { storedPath } from './storage';

const router = Router();

function safeName(original: string | null): string {
  const cleaned = (original || '').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 100).trim();
  return cleaned || 'file';
}

// The only way to a stored file: signed in, and a member of the pet it belongs to.
router.get(
  '/:id',
  authMiddleware,
  validateParam('id', 'uuid'),
  asyncHandler(async (req: AuthRequest, res) => {
    const found = await pool.query('SELECT pet_id, stored_name, mime, original_name FROM files WHERE id = $1', [
      req.params.id,
    ]);
    const file = found.rows[0];
    if (!file || !(await petRole(pool, req.userId!, file.pet_id))) {
      return sendError(res, 404, 'not_found', 'Not found');
    }

    const location = storedPath(file.stored_name);
    if (!fs.existsSync(location)) return sendError(res, 404, 'not_found', 'Not found');

    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', `inline; filename="${safeName(file.original_name)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(location).on('error', () => res.destroy()).pipe(res);
  })
);

export default router;
