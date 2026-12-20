import { Pool } from 'pg';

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

// Sends what is due. Rows are held while they are being sent, so two dispatchers
// running at once never take the same row.
//
// `sender` is null when Firebase is not configured: rows are then marked as handled,
// with the reason, so the queue does not grow without end.
export async function dispatchDue(
  pool: Pool,
  sender: Sender | null,
  now: Date = new Date()
): Promise<{ sent: number; retried: number; failed: number }> {
  const result = { sent: 0, retried: 0, failed: 0 };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const due = await client.query(
      `SELECT * FROM push_outbox
       WHERE sent_at IS NULL AND failed_at IS NULL AND send_after <= $1
       ORDER BY send_after, created_at
       LIMIT ${BATCH}
       FOR UPDATE SKIP LOCKED`,
      [now]
    );

    for (const row of due.rows as OutboxRow[]) {
      if (!sender) {
        await client.query("UPDATE push_outbox SET sent_at = $2, last_error = 'not configured' WHERE id = $1", [row.id, now]);
        result.sent += 1;
        continue;
      }

      const devices = (await client.query('SELECT token, platform, locale FROM devices WHERE user_id = $1', [row.user_id])).rows as Device[];
      const delivered = new Set(row.delivered_tokens ?? []);
      let failure: string | null = null;

      for (const device of devices) {
        // A phone that already received this on an earlier attempt is not sent it again.
        if (delivered.has(device.token)) continue;
        try {
          const outcome = await sender(device, row);
          if (outcome === 'unregistered') {
            await client.query('DELETE FROM devices WHERE token = $1', [device.token]);
          } else {
            delivered.add(device.token);
          }
        } catch (error) {
          failure = (error as Error).message.slice(0, 500);
        }
      }

      if (!failure) {
        await client.query('UPDATE push_outbox SET sent_at = $2, delivered_tokens = $3 WHERE id = $1', [row.id, now, [...delivered]]);
        result.sent += 1;
        continue;
      }

      const attempts = row.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await client.query(
          'UPDATE push_outbox SET attempts = $2, failed_at = $3, last_error = $4, delivered_tokens = $5 WHERE id = $1',
          [row.id, attempts, now, failure, [...delivered]]
        );
        result.failed += 1;
      } else {
        const next = new Date(now.getTime() + RETRY_MINUTES[attempts - 1] * 60_000);
        await client.query(
          'UPDATE push_outbox SET attempts = $2, send_after = $3, last_error = $4, delivered_tokens = $5 WHERE id = $1',
          [row.id, attempts, next, failure, [...delivered]]
        );
        result.retried += 1;
      }
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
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
