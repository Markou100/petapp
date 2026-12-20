import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { isError, text } from '../shops/fields';
import { ALL_LISTINGS, findListing, isListingType } from './listings';

// An owner tells the admin something is wrong with a listing.
export const reportListing = async (req: AuthRequest, res: Response) => {
  const { type, id } = req.params;
  const listing = isListingType(type) ? await findListing(pool, type, id) : null;
  if (!listing?.visible) return sendError(res, 404, 'not_found', 'Not found');
  const reason = text(req.body?.reason, 'reason', 500, true);
  if (isError(reason)) return sendError(res, 400, 'validation_failed', reason.error);

  // One open report per person per listing: saying it again changes nothing.
  const made = await pool.query(
    `INSERT INTO listing_reports (listing_type, listing_id, user_id, reason) VALUES ($1, $2, $3, $4)
     ON CONFLICT (listing_type, listing_id, user_id) WHERE resolved_at IS NULL DO NOTHING RETURNING id`,
    [type, id, req.userId, reason]
  );
  res.status(made.rows.length > 0 ? 201 : 200).json({ reported: true });
};

export const adminListReports = async (_req: AuthRequest, res: Response) => {
  const rows = await pool.query(
    `SELECT r.id, r.listing_type AS type, r.listing_id, l.name AS listing_name, r.reason, r.created_at, u.email AS reporter_email
     FROM listing_reports r
     LEFT JOIN ${ALL_LISTINGS} l ON l.type = r.listing_type AND l.id = r.listing_id
     JOIN users u ON u.id = r.user_id
     WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 500`
  );
  res.json(rows.rows);
};

export const adminResolveReport = async (req: AuthRequest, res: Response) => {
  const done = await pool.query('UPDATE listing_reports SET resolved_at = NOW(), resolved_by = $2 WHERE id = $1 AND resolved_at IS NULL RETURNING id', [
    req.params.id,
    req.userId,
  ]);
  if (done.rows.length === 0) return sendError(res, 404, 'not_found', 'Not found');
  res.status(204).send();
};
