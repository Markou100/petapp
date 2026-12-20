import { Pool } from 'pg';
import { todayInAthens } from '../http/dates';
import { AUDIENCE_JOINS, running } from '../shops/matching';
import { KM as LOST_KM } from '../lost/near';
import { KINDS } from './kinds';
import { sendAfter } from './quiet';

export interface Device {
  token: string;
  platform: string;
  locale: string;
}

export interface OutboxRow {
  id: string;
  user_id: string;
  kind: string;
  title_el: string;
  title_en: string;
  body_el: string;
  body_en: string;
  data: Record<string, unknown>;
  attempts: number;
  delivered_tokens: string[];
}

// Sends one notification to one phone. Returns 'unregistered' when the phone no longer
// exists for the service; throws for a failure worth trying again.
export type Sender = (device: Device, row: OutboxRow) => Promise<'sent' | 'unregistered'>;

const BATCH = 100;
// Minutes to wait before the second, third and fourth attempts.
const RETRY_MINUTES = [1, 5, 25];
const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;
// How long a dispatcher keeps the rows it took. If it dies, they are free again after this.
const CLAIM_MS = 10 * 60_000;
// A notification that could not be delivered in this time is old news and is dropped.
const EXPIRES_MS = 48 * 60 * 60_000;

const KEEP_MS = 8 * 24 * 60 * 60_000;

const PENDING = 'sent_at IS NULL AND failed_at IS NULL';

// Whether this person should still get this notification: the kind is still switched on,
// and, when it is about a pet, they still share that pet in the role the kind is for.
async function stillEligible(pool: Pool, row: OutboxRow, disabledKinds: string[], at: Date): Promise<boolean> {
  const kind = KINDS[row.kind];
  if (!kind) return false;
  if (kind.switchable && disabledKinds.includes(row.kind)) return false;

  const petId = row.data?.pet_id;
  if (kind.audience && typeof petId === 'string') {
    const member = await pool.query('SELECT role FROM pet_members WHERE pet_id = $1 AND user_id = $2', [petId, row.user_id]);
    if (member.rows.length === 0) return false;
    if (kind.audience === 'owner' && member.rows[0].role !== 'owner') return false;
  }
  // News of a found pet is worth sending only while that post is still up.
  const foundPostId = row.data?.found_post_id;
  if (typeof foundPostId === 'string') {
    const up = await pool.query('SELECT 1 FROM found_posts WHERE id = $1 AND closed_at IS NULL', [foundPostId]);
    if (up.rows.length === 0) return false;
  }

  // A missing-pet alert is worth sending only while the pet is still missing and the person
  // still wants to help.
  const lostId = row.data?.lost_id;
  if (row.kind === 'lost_pet_nearby' && typeof lostId === 'string') {
    // Still missing, still a helper, still near enough, and not one of the pet's own people.
    const open = await pool.query(
      `SELECT 1 FROM lost_reports r JOIN users u ON u.id = $2
       WHERE r.id = $1 AND r.found_at IS NULL AND r.lat IS NOT NULL AND u.help_nearby AND u.help_lat IS NOT NULL
         AND ${LOST_KM} <= GREATEST(r.alerted_km, 3)
         AND NOT EXISTS (SELECT 1 FROM pet_members m WHERE m.pet_id = r.pet_id AND m.user_id = u.id)`,
      [lostId, row.user_id]
    );
    if (open.rows.length === 0) return false;
  }

  // An offer is for this person only while everything that made it theirs still holds: it is
  // running, its shop approved, and a wish of a pet they own still matches within their reach.
  const offerId = row.data?.offer_id;
  if (row.kind === 'offer' && typeof offerId === 'string') {
    const offer = await pool.query(
      `SELECT 1 FROM offers o JOIN shops s ON s.id = o.shop_id ${AUDIENCE_JOINS}
       WHERE o.id = $1 AND u.id = $2 AND ${running('$3')} LIMIT 1`,
      [offerId, row.user_id, todayInAthens(at)]
    );
    if (offer.rows.length === 0) return false;
  }
  return true;
}

// Sends what is due.
//
// Rows are first claimed in a short transaction, so two dispatchers never take the same
// row and no transaction stays open while the network is used. Each delivery is recorded
// as soon as it happens, so a dispatcher that dies part-way does not send again what
// already went out. Just before sending, each row is checked again: the person must
// still be entitled to it, and it must not be their quiet hours.
//
// `sender` is null when Firebase is not configured: rows then wait, and are dropped
// only once they are too old to be worth sending.
export async function dispatchDue(
  pool: Pool,
  sender: Sender | null,
  now: Date | (() => Date) = () => new Date()
): Promise<{ sent: number; retried: number; failed: number }> {
  const clock = typeof now === 'function' ? now : () => now;
  const result = { sent: 0, retried: 0, failed: 0 };
  const started = clock();

  const expired = await pool.query(
    `UPDATE push_outbox SET failed_at = $1, last_error = 'expired', claimed_until = NULL
     WHERE ${PENDING} AND created_at < $2 AND (claimed_until IS NULL OR claimed_until <= $1)`,
    [started, new Date(started.getTime() - EXPIRES_MS)]
  );
  result.failed += expired.rowCount ?? 0;

  // Finished rows are kept a little over a week (the weekly cap counts them), then cleared.
  await pool.query('DELETE FROM push_outbox WHERE (sent_at IS NOT NULL OR failed_at IS NOT NULL) AND created_at < $1', [
    new Date(started.getTime() - KEEP_MS),
  ]);
  if (!sender) return result;

  const claimedUntil = new Date(started.getTime() + CLAIM_MS);
  const claimed = await pool.query(
    `UPDATE push_outbox SET claimed_until = $2
     WHERE id IN (
       SELECT id FROM push_outbox
       WHERE ${PENDING} AND send_after <= $1 AND (claimed_until IS NULL OR claimed_until <= $1)
       ORDER BY send_after, created_at
       LIMIT ${BATCH}
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
    [started, claimedUntil]
  );

  for (const row of claimed.rows as OutboxRow[]) {
    // Running out of the time these rows were claimed for: leave the rest for the next pass.
    if (clock().getTime() > claimedUntil.getTime() - 60_000) break;

    const settings = (await pool.query('SELECT disabled_kinds, quiet_start, quiet_end FROM notification_settings WHERE user_id = $1', [row.user_id])).rows[0];
    const quiet = {
      quiet_start: String(settings?.quiet_start ?? '22:00').slice(0, 5),
      quiet_end: String(settings?.quiet_end ?? '08:00').slice(0, 5),
    };

    if (!(await stillEligible(pool, row, settings?.disabled_kinds ?? [], clock()))) {
      await pool.query(
        `UPDATE push_outbox SET failed_at = $2, last_error = 'no longer eligible', claimed_until = NULL WHERE id = $1`,
        [row.id, clock()]
      );
      result.failed += 1;
      continue;
    }

    // Quiet hours may have begun, or been changed, since this was queued.
    const allowedAt = sendAfter(row.kind, clock(), quiet);
    if (allowedAt.getTime() > clock().getTime()) {
      await pool.query('UPDATE push_outbox SET send_after = $2, claimed_until = NULL WHERE id = $1', [row.id, allowedAt]);
      continue;
    }

    const devices = (await pool.query('SELECT token, platform, locale FROM devices WHERE user_id = $1', [row.user_id])).rows as Device[];
    const delivered = new Set(row.delivered_tokens ?? []);
    let failure: string | null = null;

    for (const device of devices) {
      // A phone that already received this on an earlier attempt is not sent it again.
      if (delivered.has(device.token)) continue;
      // The phone may have been signed out, or taken over by someone else, a moment ago.
      const stillTheirs = await pool.query('SELECT 1 FROM devices WHERE token = $1 AND user_id = $2', [device.token, row.user_id]);
      if (stillTheirs.rows.length === 0) continue;

      try {
        const outcome = await sender(device, row);
        if (outcome === 'unregistered') {
          await pool.query('DELETE FROM devices WHERE token = $1 AND user_id = $2', [device.token, row.user_id]);
        } else {
          delivered.add(device.token);
          await pool.query('UPDATE push_outbox SET delivered_tokens = array_append(delivered_tokens, $2) WHERE id = $1', [row.id, device.token]);
        }
      } catch (error) {
        failure = (error as Error).message.slice(0, 500);
      }
    }

    const at = clock();
    if (!failure) {
      await pool.query('UPDATE push_outbox SET sent_at = $2, claimed_until = NULL WHERE id = $1', [row.id, at]);
      result.sent += 1;
      continue;
    }

    const attempts = row.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await pool.query('UPDATE push_outbox SET attempts = $2, failed_at = $3, last_error = $4, claimed_until = NULL WHERE id = $1', [
        row.id,
        attempts,
        at,
        failure,
      ]);
      result.failed += 1;
    } else {
      // Counted from the failure itself, and never into the person's quiet hours.
      const next = sendAfter(row.kind, new Date(at.getTime() + RETRY_MINUTES[attempts - 1] * 60_000), quiet);
      await pool.query('UPDATE push_outbox SET attempts = $2, send_after = $3, last_error = $4, claimed_until = NULL WHERE id = $1', [
        row.id,
        attempts,
        next,
        failure,
      ]);
      result.retried += 1;
    }
  }

  return result;
}

// Runs the dispatcher on a timer. Returns a function that stops it.
export function startDispatcher(pool: Pool, sender: Sender | null, everyMs: number = 30_000): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await dispatchDue(pool, sender);
    } catch (error) {
      console.error('Notification dispatch failed:', (error as Error).message);
    } finally {
      running = false;
    }
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
