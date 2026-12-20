import { KINDS } from './kinds';
import { sendAfter } from './quiet';

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export interface PushMessage {
  kind: string;
  title: { el: string; en: string };
  body: { el: string; en: string };
  // Short identifiers the app needs to act on the notification. Never details of a pet's health.
  data?: Record<string, string>;
}

function isPool(db: Queryable): db is Queryable & { connect: () => Promise<any> } {
  return typeof (db as any).connect === 'function' && typeof (db as any).release !== 'function';
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Queues a notification for each of these people who wants it. Nothing is sent here:
// the dispatcher sends what is queued. Call it on the caller's own transaction, so an
// action that is rolled back notifies nobody.
//
// Returns how many notifications were queued.
export async function notify(db: Queryable, userIds: string[], message: PushMessage, now: Date = new Date()): Promise<number> {
  const kind = KINDS[message.kind];
  if (!kind) throw new Error(`Unknown notification kind: ${message.kind}`);

  const recipients = [...new Set(userIds)];
  if (recipients.length === 0) return 0;

  // A capped kind counts what is already queued and then adds to it. Two callers doing that
  // at once would both get through, so each person's count is taken under a lock that lasts
  // until the transaction ends. Called without a transaction, it makes its own.
  if (kind.weeklyCap !== undefined && isPool(db)) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const queued = await notify(client, recipients, message, now);
      await client.query('COMMIT');
      return queued;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  const settings = new Map<string, { disabled_kinds: string[]; quiet_start: string; quiet_end: string }>();
  const stored = await db.query(
    'SELECT user_id, disabled_kinds, quiet_start, quiet_end FROM notification_settings WHERE user_id = ANY($1)',
    [recipients]
  );
  for (const row of stored.rows) settings.set(row.user_id, row);

  let queued = 0;
  for (const userId of recipients) {
    const own = settings.get(userId);
    if (kind.switchable && own?.disabled_kinds.includes(message.kind)) continue;

    if (kind.weeklyCap !== undefined) {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('push-cap:' || $1 || ':' || $2))", [userId, message.kind]);
      const recent = await db.query(
        'SELECT count(*)::int AS n FROM push_outbox WHERE user_id = $1 AND kind = $2 AND created_at > $3',
        [userId, message.kind, new Date(now.getTime() - WEEK_MS)]
      );
      if (recent.rows[0].n >= kind.weeklyCap) continue;
    }

    const due = sendAfter(message.kind, now, {
      quiet_start: String(own?.quiet_start ?? '22:00').slice(0, 5),
      quiet_end: String(own?.quiet_end ?? '08:00').slice(0, 5),
    });

    await db.query(
      `INSERT INTO push_outbox (user_id, kind, title_el, title_en, body_el, body_en, data, send_after, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [userId, message.kind, message.title.el, message.title.en, message.body.el, message.body.en, JSON.stringify(message.data ?? {}), due, now]
    );
    queued += 1;
  }
  return queued;
}
