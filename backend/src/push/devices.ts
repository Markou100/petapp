import { Response } from 'express';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { SWITCHABLE_KINDS } from './kinds';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export const registerDevice = async (req: AuthRequest, res: Response) => {
  const { token, platform, locale } = req.body ?? {};
  if (typeof token !== 'string' || token.trim() === '' || token.length > 4096) {
    return sendError(res, 400, 'validation_failed', 'token is required');
  }
  if (platform !== 'android' && platform !== 'ios') {
    return sendError(res, 400, 'validation_failed', 'platform must be android or ios');
  }
  if (locale !== 'el' && locale !== 'en') {
    return sendError(res, 400, 'validation_failed', 'locale must be el or en');
  }

  // A phone belongs to whoever signed in on it last: registering moves the token.
  await pool.query(
    `INSERT INTO devices (user_id, token, platform, locale) VALUES ($1, $2, $3, $4)
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, locale = EXCLUDED.locale, last_seen_at = NOW()`,
    [req.userId, token, platform, locale]
  );
  res.status(204).send();
};

export const unregisterDevice = async (req: AuthRequest, res: Response) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || token === '') {
    return sendError(res, 400, 'validation_failed', 'token is required');
  }
  // Only the caller's own registration; the answer does not say whether there was one.
  await pool.query('DELETE FROM devices WHERE token = $1 AND user_id = $2', [token, req.userId]);
  res.status(204).send();
};

// A person's settings as clients see them: every switchable kind, on unless switched off.
export async function readSettings(db: Queryable, userId: string) {
  const row = (await db.query('SELECT disabled_kinds, quiet_start, quiet_end FROM notification_settings WHERE user_id = $1', [userId])).rows[0];
  const disabled: string[] = row?.disabled_kinds ?? [];
  return {
    kinds: Object.fromEntries(SWITCHABLE_KINDS.map((kind) => [kind, !disabled.includes(kind)])),
    quiet_start: String(row?.quiet_start ?? '22:00').slice(0, 5),
    quiet_end: String(row?.quiet_end ?? '08:00').slice(0, 5),
  };
}

export const getSettings = async (req: AuthRequest, res: Response) => {
  res.json(await readSettings(pool, req.userId!));
};

export const updateSettings = async (req: AuthRequest, res: Response) => {
  const body = req.body ?? {};
  const current = await readSettings(pool, req.userId!);
  const kinds: Record<string, boolean> = { ...current.kinds };

  if (body.kinds !== undefined) {
    if (body.kinds === null || typeof body.kinds !== 'object' || Array.isArray(body.kinds)) {
      return sendError(res, 400, 'validation_failed', 'kinds must be an object of switches');
    }
    for (const [kind, on] of Object.entries(body.kinds)) {
      if (!SWITCHABLE_KINDS.includes(kind)) {
        return sendError(res, 400, 'validation_failed', `${kind} is not a notification that can be switched`);
      }
      if (typeof on !== 'boolean') return sendError(res, 400, 'validation_failed', `${kind} must be true or false`);
      kinds[kind] = on;
    }
  }

  const times: Record<string, string> = { quiet_start: current.quiet_start, quiet_end: current.quiet_end };
  for (const field of ['quiet_start', 'quiet_end']) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || !TIME.test(body[field])) {
      return sendError(res, 400, 'validation_failed', `${field} must be a time (HH:MM)`);
    }
    times[field] = body[field];
  }

  const disabled = SWITCHABLE_KINDS.filter((kind) => !kinds[kind]);
  await pool.query(
    `INSERT INTO notification_settings (user_id, disabled_kinds, quiet_start, quiet_end) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE
       SET disabled_kinds = EXCLUDED.disabled_kinds, quiet_start = EXCLUDED.quiet_start, quiet_end = EXCLUDED.quiet_end`,
    [req.userId, disabled, times.quiet_start, times.quiet_end]
  );
  res.json(await readSettings(pool, req.userId!));
};
