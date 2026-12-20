import crypto from 'crypto';
import { Response } from 'express';
import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { todayInAthens } from '../http/dates';
import { AuthRequest } from '../middleware/auth';
import { isRealDate } from '../middleware/validate';
import { addDays } from '../reminders/schedule';
import { announceOffers } from './announce';
import { FieldError, httpsUrl, isError, phone, position, text } from './fields';
import { AUDIENCE_JOINS, running } from './matching';
import { shopKeptBy } from './shops';
import { normalise } from './text';

const HOWS = ['in_shop', 'shipped', 'delivery'];
const MAX_DAYS = 90;
const MAX_OPEN_OFFERS = 20;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const COLUMNS = `o.id, o.shop_id, o.title, o.brand, o.product, o.item_type, o.discount, o.starts_on, o.ends_on, o.how,
                 o.link_url, o.contact_phone, o.coupon_code, o.withdrawn_at, o.created_at`;

function statusOf(row: any, today: string): 'withdrawn' | 'scheduled' | 'active' | 'ended' {
  if (row.withdrawn_at) return 'withdrawn';
  if (row.starts_on > today) return 'scheduled';
  return row.ends_on < today ? 'ended' : 'active';
}

const present = (row: any, today: string) => {
  const { withdrawn_at, ...offer } = row;
  return { ...offer, status: statusOf(row, today) };
};

// A whole offer, read field by field from what was sent laid over what is already there.
function readOffer(body: any, current: any = {}): Record<string, unknown> | FieldError {
  const pick = (key: string) => (body?.[key] !== undefined ? body[key] : current[key]);
  const values: Record<string, unknown> = {};

  for (const [key, max, required] of [['title', 120, true], ['brand', 120, false], ['product', 120, false], ['item_type', 120, false], ['discount', 60, true], ['coupon_code', 40, false]] as const) {
    const read = text(pick(key), key, max, required);
    if (isError(read)) return read;
    values[key] = read;
  }
  for (const key of ['brand', 'product', 'item_type']) {
    values[`${key}_norm`] = values[key] ? normalise(values[key] as string) || null : null;
  }
  if (!values.brand_norm && !values.product_norm && !values.item_type_norm) {
    return { error: 'An offer needs a brand, a product or a type of item, so it can reach the owners who want it' };
  }

  for (const key of ['starts_on', 'ends_on']) {
    const value = pick(key);
    if (typeof value !== 'string' || !isRealDate(value)) return { error: `${key} must be a date (YYYY-MM-DD)` };
    values[key] = value;
  }
  if ((values.ends_on as string) < (values.starts_on as string)) return { error: 'ends_on is before starts_on' };
  if ((values.ends_on as string) > addDays(values.starts_on as string, MAX_DAYS - 1)) return { error: `An offer runs for at most ${MAX_DAYS} days` };

  const how = pick('how');
  if (typeof how !== 'string' || !HOWS.includes(how)) return { error: 'how must be in_shop, shipped or delivery' };
  values.how = how;

  const link = httpsUrl(pick('link_url'), 'link_url');
  if (isError(link)) return link;
  const contact = phone(pick('contact_phone'), 'contact_phone');
  if (isError(contact)) return contact;
  values.link_url = link;
  values.contact_phone = contact;
  if (how === 'delivery' && !link) return { error: 'An offer through a delivery service needs the link to its page' };
  if (how === 'shipped' && !link && !contact) return { error: 'A shipped offer needs a link or a phone number to order from' };
  return values;
}

const FULL = `A shop can have at most ${MAX_OPEN_OFFERS} offers running or scheduled`;

const openOffers = async (client: PoolClient, shopId: string, today: string, except: string | null): Promise<number> =>
  (
    await client.query(
      'SELECT count(*)::int AS n FROM offers WHERE shop_id = $1 AND withdrawn_at IS NULL AND ends_on >= $2::date AND ($3::uuid IS NULL OR id <> $3)',
      [shopId, today, except]
    )
  ).rows[0].n;

// Runs a change to a shop's offers while holding the shop, after checking again that the
// caller still keeps it. Changes to one shop's offers run one at a time, so its limit holds.
// Returns null when the caller does not (or no longer) keep the shop.
async function inShop<T>(req: AuthRequest, shopId: string, work: (client: PoolClient) => Promise<T>): Promise<T | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const shop = (await client.query('SELECT owner_id FROM shops WHERE id = $1 FOR UPDATE', [shopId])).rows[0];
    if (!shop || (shop.owner_id !== req.userId && req.userRole !== 'admin')) {
      await client.query('ROLLBACK');
      return null;
    }
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const stats = `
  (SELECT count(*)::int FROM offer_events e WHERE e.offer_id = o.id AND e.kind = 'told') AS told,
  (SELECT count(*)::int FROM offer_events e WHERE e.offer_id = o.id AND e.kind = 'tap') AS taps,
  (SELECT count(*)::int FROM offer_codes c WHERE c.offer_id = o.id AND c.redeemed_at IS NOT NULL) AS used`;

export const listShopOffers = async (req: AuthRequest, res: Response) => {
  if (!(await shopKeptBy(req, req.params.id))) return sendError(res, 404, 'not_found', 'Not found');
  const today = todayInAthens();
  const rows = await pool.query(`SELECT ${COLUMNS}, ${stats} FROM offers o WHERE o.shop_id = $1 ORDER BY o.created_at DESC LIMIT 200`, [req.params.id]);
  res.json(rows.rows.map((row) => present(row, today)));
};

export const createOffer = async (req: AuthRequest, res: Response) => {
  if (!(await shopKeptBy(req, req.params.id))) return sendError(res, 404, 'not_found', 'Not found');
  const values = readOffer(req.body);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);
  const today = todayInAthens();
  if ((values.ends_on as string) < today) return sendError(res, 400, 'validation_failed', 'ends_on has already passed');

  const keys = Object.keys(values);
  const made = await inShop(req, req.params.id, async (client) => {
    if ((await openOffers(client, req.params.id, today, null)) >= MAX_OPEN_OFFERS) return 'full' as const;
    return client.query(
      `INSERT INTO offers AS o (shop_id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING ${COLUMNS}`,
      [req.params.id, ...keys.map((k) => values[k])]
    );
  });
  if (made === null) return sendError(res, 404, 'not_found', 'Not found');
  if (made === 'full') return sendError(res, 400, 'validation_failed', FULL);
  // Owners who want it hear at once (if the shop is approved and the offer has started).
  await announceOffers(pool).catch((error) => console.error('Announcing offers failed:', error.message));
  res.status(201).json(present(made.rows[0], today));
};

// The offer, if the caller keeps its shop.
async function ownOffer(req: AuthRequest): Promise<any | null> {
  const row = (await pool.query(`SELECT o.* FROM offers o WHERE o.id = $1`, [req.params.id])).rows[0];
  return row && (await shopKeptBy(req, row.shop_id)) ? row : null;
}

export const updateOffer = async (req: AuthRequest, res: Response) => {
  const current = await ownOffer(req);
  if (!current) return sendError(res, 404, 'not_found', 'Not found');
  if (current.withdrawn_at) return sendError(res, 400, 'validation_failed', 'A withdrawn offer cannot be changed');
  const values = readOffer(req.body, current);
  if (isError(values)) return sendError(res, 400, 'validation_failed', values.error);
  const keys = Object.keys(values);
  const today = todayInAthens();
  const updated = await inShop(req, current.shop_id, async (client) => {
    // Bringing an ended offer back counts against the limit like a new one.
    if ((values.ends_on as string) >= today && (await openOffers(client, current.shop_id, today, current.id)) >= MAX_OPEN_OFFERS) return 'full' as const;
    return client.query(
      `UPDATE offers AS o SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE o.id = $1 AND o.withdrawn_at IS NULL RETURNING ${COLUMNS}`,
      [current.id, ...keys.map((k) => values[k])]
    );
  });
  if (updated === null || (updated !== 'full' && updated.rows.length === 0)) return sendError(res, 404, 'not_found', 'Not found');
  if (updated === 'full') return sendError(res, 400, 'validation_failed', FULL);
  res.json(present(updated.rows[0], today));
};

export const withdrawOffer = async (req: AuthRequest, res: Response) => {
  const current = await ownOffer(req);
  if (!current) return sendError(res, 404, 'not_found', 'Not found');
  await pool.query('UPDATE offers SET withdrawn_at = COALESCE(withdrawn_at, NOW()) WHERE id = $1', [current.id]);
  res.status(204).send();
};

// The running offers that answer this person's wish lists, each with the pets it is for.
async function offersFor(userId: string, offerId: string | null): Promise<any[]> {
  const today = todayInAthens();
  const rows = await pool.query(
    `SELECT ${COLUMNS}, s.name AS shop_name, s.city AS shop_city, s.address AS shop_address, s.phone AS shop_phone, s.lat AS shop_lat, s.lng AS shop_lng,
            array_agg(DISTINCT p.name ORDER BY p.name) AS for_pets
     FROM offers o JOIN shops s ON s.id = o.shop_id ${AUDIENCE_JOINS}
     WHERE u.id = $1 AND ${running('$2')} AND ($3::uuid IS NULL OR o.id = $3)
     GROUP BY o.id, s.id ORDER BY o.created_at DESC LIMIT 100`,
    [userId, today, offerId]
  );
  return rows.rows.map(({ shop_name, shop_city, shop_address, shop_phone, shop_lat, shop_lng, ...row }) => ({
    ...present(row, today),
    shop: { id: row.shop_id, name: shop_name, city: shop_city, address: shop_address, phone: shop_phone, lat: shop_lat, lng: shop_lng },
  }));
}

export const listMyOffers = async (req: AuthRequest, res: Response) => {
  res.json(await offersFor(req.userId!, null));
};

function newCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

// One offer, with the code to show in the shop when that is how it is collected.
export const getMyOffer = async (req: AuthRequest, res: Response) => {
  const offer = (await offersFor(req.userId!, req.params.id))[0];
  if (!offer) return sendError(res, 404, 'not_found', 'Not found');
  if (offer.how !== 'in_shop') return res.json(offer);

  let mine = (await pool.query('SELECT code, redeemed_at FROM offer_codes WHERE offer_id = $1 AND user_id = $2', [offer.id, req.userId])).rows[0];
  for (let attempt = 0; !mine && attempt < 5; attempt++) {
    // A clash with another person's code for the same offer just means trying another.
    await pool.query('INSERT INTO offer_codes (offer_id, shop_id, user_id, code) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [offer.id, offer.shop_id, req.userId, newCode()]);
    mine = (await pool.query('SELECT code, redeemed_at FROM offer_codes WHERE offer_id = $1 AND user_id = $2', [offer.id, req.userId])).rows[0];
  }
  res.json({ ...offer, code: mine?.code, code_used: Boolean(mine?.redeemed_at) });
};

// The owner tapped the link to order. Counted once per person, for the shop.
export const tapOffer = async (req: AuthRequest, res: Response) => {
  const offer = (await offersFor(req.userId!, req.params.id))[0];
  if (!offer) return sendError(res, 404, 'not_found', 'Not found');
  await pool.query(`INSERT INTO offer_events (offer_id, user_id, kind) VALUES ($1, $2, 'tap') ON CONFLICT DO NOTHING`, [offer.id, req.userId]);
  res.status(204).send();
};

// The shop marks a code as used. It works once, for a running offer of this shop.
export const redeemCode = async (req: AuthRequest, res: Response) => {
  if (!(await shopKeptBy(req, req.params.id))) return sendError(res, 404, 'not_found', 'Not found');
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const found = (
    await pool.query(
      `SELECT c.offer_id, c.user_id, c.redeemed_at, o.title, o.discount FROM offer_codes c
       JOIN offers o ON o.id = c.offer_id JOIN shops s ON s.id = o.shop_id
       WHERE c.shop_id = $1 AND c.code = $2 AND o.how = 'in_shop' AND ${running('$3')}`,
      [req.params.id, code, todayInAthens()]
    )
  ).rows[0];
  if (!code || !found) return sendError(res, 404, 'invalid_code', 'That code is not for a running offer of this shop');
  const used = await pool.query(
    'UPDATE offer_codes SET redeemed_at = NOW() WHERE offer_id = $1 AND user_id = $2 AND redeemed_at IS NULL RETURNING offer_id',
    [found.offer_id, found.user_id]
  );
  if (used.rows.length === 0) return sendError(res, 409, 'code_used', 'That code was already used');
  res.json({ offer: found.title, discount: found.discount });
};

// What owners are asking for, as counts. Never who, which pet, or where.
export const demand = async (req: AuthRequest, res: Response) => {
  const shop = await shopKeptBy(req, req.params.id);
  if (!shop) return sendError(res, 404, 'not_found', 'Not found');
  if (shop.status !== 'approved') return sendError(res, 403, 'forbidden', 'This is available once the shop is approved');
  const rows = await pool.query(
    `SELECT w.kind, min(w.text) AS text, count(DISTINCT m.user_id)::int AS owners
     FROM wish_items w
     JOIN pets p ON p.id = w.pet_id AND p.deceased_at IS NULL
     JOIN pet_members m ON m.pet_id = p.id AND m.role = 'owner'
     GROUP BY w.kind, w.norm
     -- What an owner typed onto a wish list is shown from the first owner. A name the app took
     -- from a food reminder is free text the owner never chose to share: it shows only once
     -- two owners have the same one.
     HAVING count(DISTINCT m.user_id) >= 2 OR bool_or(w.source = 'manual')
     ORDER BY owners DESC, min(w.text) LIMIT 100`
  );
  res.json(rows.rows);
};

const presentReach = (row: any) => ({ reach: row.offers_reach, has_place: row.home_lat !== null });

export const getReach = async (req: AuthRequest, res: Response) => {
  res.json(presentReach((await pool.query('SELECT offers_reach, home_lat FROM users WHERE id = $1', [req.userId])).rows[0]));
};

// Anywhere, or nearby. "Nearby" needs a place to measure from; it is stored and never shown again.
export const setReach = async (req: AuthRequest, res: Response) => {
  const reach = req.body?.reach;
  if (reach !== 'anywhere' && reach !== 'nearby') return sendError(res, 400, 'validation_failed', 'reach must be anywhere or nearby');
  const place = position(req.body?.lat, req.body?.lng);
  if (isError(place)) return sendError(res, 400, 'validation_failed', place.error);

  const current = (await pool.query('SELECT home_lat FROM users WHERE id = $1', [req.userId])).rows[0];
  if (reach === 'nearby' && place.lat === null && current.home_lat === null) {
    return sendError(res, 400, 'validation_failed', 'Nearby needs a place to measure from');
  }
  const updated = await pool.query(
    `UPDATE users SET offers_reach = $2, home_lat = COALESCE($3, home_lat), home_lng = COALESCE($4, home_lng) WHERE id = $1 RETURNING offers_reach, home_lat`,
    [req.userId, reach, place.lat, place.lng]
  );
  res.json(presentReach(updated.rows[0]));
};
