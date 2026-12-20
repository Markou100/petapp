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
  let announced = 0;
  // One offer at a time, each in its own short transaction.
  for (let i = 0; i < 50; i++) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Held while it is announced, so two servers never announce the same offer.
      const due = await client.query(
        `SELECT o.id, o.title, o.discount, s.name AS shop
         FROM offers o JOIN shops s ON s.id = o.shop_id
         WHERE o.announced_at IS NULL AND ${running('$1')}
         ORDER BY o.created_at LIMIT 1 FOR UPDATE OF o SKIP LOCKED`,
        [today]
      );
      const offer = due.rows[0];
      if (!offer) {
        await client.query('COMMIT');
        return announced;
      }
      // Always in the same order, so two announcers never wait on each other.
      const people = await client.query(
        `SELECT DISTINCT u.id FROM offers o JOIN shops s ON s.id = o.shop_id ${AUDIENCE_JOINS} WHERE o.id = $1 ORDER BY u.id`,
        [offer.id]
      );
      for (const person of people.rows) {
        const queued = await notify(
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
        // Counted for the shop only when a notification really went into the queue.
        if (queued > 0) {
          await client.query(`INSERT INTO offer_events (offer_id, user_id, kind) VALUES ($1, $2, 'told') ON CONFLICT DO NOTHING`, [offer.id, person.id]);
        }
      }
      await client.query('UPDATE offers SET announced_at = $2 WHERE id = $1', [offer.id, now]);
      await client.query('COMMIT');
      announced += 1;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  return announced;
}
