import crypto from 'crypto';
import { Response } from 'express';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { AccessError, PetRequest, sendAccessError, withPetLocked } from '../pets/access';

const MAX_DESCRIPTION = 1000;
// Marking a pet missing is for now, not for recording something from long ago.
const MAX_AGE_DAYS = 60;
const MAX_REPORTS_PER_WEEK = 3;

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export const lostUrl = (token: string) => `${env.publicUrl}/l/${token}`;

// The pet's open report as members see it, with its sightings newest first. Null when it is not missing.
export async function openReport(db: Queryable, petId: string): Promise<any | null> {
  const row = (
    await db.query('SELECT id, token, last_seen_at, lat, lng, description, created_at FROM lost_reports WHERE pet_id = $1 AND found_at IS NULL', [petId])
  ).rows[0];
  if (!row) return null;
  const sightings = await db.query(
    'SELECT id, source, message, contact, lat, lng, created_at FROM sightings WHERE lost_report_id = $1 ORDER BY created_at DESC, id LIMIT 200',
    [row.id]
  );
  const { token, ...report } = row;
  return { ...report, status: 'missing', url: lostUrl(token), poster_url: `${lostUrl(token)}/poster`, sightings: sightings.rows };
}

export const getLost = async (req: PetRequest, res: Response) => {
  res.json(await openReport(pool, req.petId!));
};

export const markLost = async (req: PetRequest, res: Response) => {
  const { last_seen_at, lat, lng, description } = req.body ?? {};
  const when = typeof last_seen_at === 'string' ? new Date(last_seen_at) : null;
  if (!when || Number.isNaN(when.getTime())) return sendError(res, 400, 'validation_failed', 'last_seen_at must be a date and time');
  if (when.getTime() > Date.now() + 5 * 60_000) return sendError(res, 400, 'validation_failed', 'last_seen_at is in the future');
  if (when.getTime() < Date.now() - MAX_AGE_DAYS * 86400_000) return sendError(res, 400, 'validation_failed', 'last_seen_at is too long ago');
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return sendError(res, 400, 'validation_failed', 'Where the pet was last seen is needed');
  }
  if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > MAX_DESCRIPTION)) {
    return sendError(res, 400, 'validation_failed', 'description is too long');
  }

  try {
    const created = await withPetLocked(pool, req.petId!, req.userId!, 'manage', async (client) => {
      // The pet is held, so two owners marking it at once still make one report.
      if (await openReport(client, req.petId!)) return false;
      const pet = (await client.query('SELECT deceased_at FROM pets WHERE id = $1', [req.petId])).rows[0];
      if (pet?.deceased_at) return 'deceased' as const;
      // Each new report alerts people nearby: a pet is not marked missing over and over.
      const recent = await client.query("SELECT count(*)::int AS n FROM lost_reports WHERE pet_id = $1 AND created_at > NOW() - interval '7 days'", [req.petId]);
      if (recent.rows[0].n >= MAX_REPORTS_PER_WEEK) return 'limit' as const;
      await client.query(
        'INSERT INTO lost_reports (pet_id, created_by, token, last_seen_at, lat, lng, description) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [req.petId, req.userId, crypto.randomBytes(16).toString('base64url'), when, lat, lng, typeof description === 'string' ? description.trim() || null : null]
      );
      return true;
    });
    if (created === 'deceased') return sendError(res, 400, 'validation_failed', 'This pet is marked as passed away');
    if (created === 'limit') return sendError(res, 429, 'rate_limited', 'This pet was marked missing several times this week. Please contact us if it is missing again.');
    // Helpers nearby hear at once.
    if (created) await afterLost().catch((error) => console.error('Alerting helpers failed:', (error as Error).message));
    res.status(created ? 201 : 200).json(await openReport(pool, req.petId!));
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

// The pet is home. The page says so, and nothing more is sent about it.
export const markFound = async (req: PetRequest, res: Response) => {
  try {
    const closed = await withPetLocked(pool, req.petId!, req.userId!, 'manage', async (client) => {
      const done = await client.query('UPDATE lost_reports SET found_at = NOW() WHERE pet_id = $1 AND found_at IS NULL RETURNING id', [req.petId]);
      if (done.rows.length === 0) return null;
      await onFound(client, done.rows[0].id, req.petId!);
      return done.rows[0].id;
    });
    if (!closed) return sendError(res, 404, 'not_found', 'This pet is not marked as missing');
    res.json({ status: 'found' });
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

// What follows a pet being found; filled in by the alerts module.
let onFound: (client: Queryable, reportId: string, petId: string) => Promise<void> = async () => undefined;
export function setOnFound(handler: typeof onFound): void {
  onFound = handler;
}

// What follows a pet being marked missing; filled in by the alerts module.
let afterLost: () => Promise<void> = async () => undefined;
export function setAfterLost(handler: typeof afterLost): void {
  afterLost = handler;
}
