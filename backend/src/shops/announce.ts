import { Pool } from 'pg';
import { todayInAthens } from '../http/dates';
import { notify } from '../push/notify';
import { AUDIENCE_JOINS, running } from './matching';

// Tells matching owners about offers that have started and were not announced yet.
// An offer is announced once. Run after an offer is published and on a timer, which is
// what announces an offer scheduled for a later day, or one whose shop was just approved.
//
// Each person's switch, quiet hours and the three-a-week cap are applied by notify().
// Someone over the cap is not told, but still finds the offer in the app.
export async function announceOffers(pool: Pool, now: Date = new Date()): Promise<number> {
  const today = todayInAthens(now);
  const client = await pool.connect();
  let announced = 0;
  try {
    await client.query('BEGIN');
    // Held while they are announced, so two servers never announce the same offer.
    const due = await client.query(
      `SELECT o.id, o.title, o.discount, s.name AS shop
       FROM offers o JOIN shops s ON s.id = o.shop_id
       WHERE o.announced_at IS NULL AND ${running('$1')}
       ORDER BY o.created_at LIMIT 50 FOR UPDATE OF o SKIP LOCKED`,
      [today]
    );
    for (const offer of due.rows) {
      const people = await client.query(
        `SELECT DISTINCT u.id FROM offers o JOIN shops s ON s.id = o.shop_id ${AUDIENCE_JOINS} WHERE o.id = $1`,
        [offer.id]
      );
      for (const person of people.rows) {
        const first = await client.query(
          `INSERT INTO offer_events (offer_id, user_id, kind) VALUES ($1, $2, 'told') ON CONFLICT DO NOTHING RETURNING user_id`,
          [offer.id, person.id]
        );
        if (first.rows.length === 0) continue;
        await notify(
          client,
          [person.id],
          {
            kind: 'offer',
            title: { el: offer.shop, en: offer.shop },
            body: { el: `${offer.discount}: ${offer.title}`, en: `${offer.discount}: ${offer.title}` },
            data: { offer_id: offer.id },
          },
          now
        );
      }
      await client.query('UPDATE offers SET announced_at = $2 WHERE id = $1', [offer.id, now]);
      announced += 1;
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  return announced;
}
