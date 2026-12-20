import { createAdmin } from '../src/db/create-admin';
import { todayInAthens } from '../src/http/dates';
import { dispatchDue } from '../src/push/dispatcher';
import { addDays } from '../src/reminders/schedule';
import { announceOffers } from '../src/shops/announce';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let keeper: TestUser;
let rival: TestUser;
let maria: TestUser;
let nikos: TestUser;
let admin: { Authorization: string };
let shop: string;
let rex: string;

const today = todayInAthens();
const offerBody = { title: 'Maxi Adult 15kg', brand: 'Royal Canin', discount: '-20%', starts_on: today, ends_on: addDays(today, 7), how: 'in_shop' };
const publish = (body: object = offerBody, as: TestUser = keeper, at: string = shop) => api().post(`/api/shops/${at}/offers`).set(as.auth).send(body);
const wish = (pet: string, kind: string, text: string, as: TestUser = maria) => api().post(`/api/pets/${pet}/wishes`).set(as.auth).send({ kind, text });
const told = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE kind = 'offer' ORDER BY user_id")).rows.map((r) => r.user_id);
const myOffers = async (as: TestUser = maria) => (await api().get('/api/offers').set(as.auth)).body;
// Tomorrow at midday in Athens: after tonight's quiet hours, whatever time the tests run.
const middayTomorrow = () => {
  const at = new Date(Date.now() + 24 * 3600000);
  at.setUTCHours(10, 0, 0, 0);
  return at;
};
const sentTo = async (at: Date = middayTomorrow()) => {
  const calls: string[] = [];
  await dispatchDue(testPool, async (d) => { calls.push(d.token); return 'sent'; }, at);
  return calls;
};

async function newShop(as: TestUser, name: string): Promise<string> {
  const made = await api().post('/api/shops').set(as.auth).send({ name, city: 'Athens', lat: 37.9757, lng: 23.734 });
  await api().put(`/api/admin/shops/${made.body.id}/status`).set(admin).send({ status: 'approved' });
  return made.body.id;
}

beforeEach(async () => {
  await resetDatabase();
  [keeper, rival, maria, nikos] = await Promise.all(['keeper', 'rival', 'maria', 'nikos'].map((n) => newUser(`${n}@example.com`)));
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
  shop = await newShop(keeper, 'Pet Corner');
  rex = await addPet(maria.id, 'Rex');
});

test('a shop is handed only to an account that has proven it owns its email', async () => {
  const refused = await api().put(`/api/admin/shops/${shop}/owner`).set(admin).send({ email: 'rival@example.com' });
  expect(refused.status).toBe(400);
  expect(refused.body.code).toBe('email_unverified');
  expect((await api().get('/api/shops/mine').set(rival.auth)).body).toEqual([]);
  await testPool.query('UPDATE users SET email_verified_at = NOW() WHERE id = $1', [rival.id]);
  expect((await api().put(`/api/admin/shops/${shop}/owner`).set(admin).send({ email: 'rival@example.com' })).status).toBe(200);
});

describe('matching', () => {
  test.each([
    ['a brand that is only the start of a word in the wish', { brand: 'Cat' }, 'product', 'Cattle treats', false],
    ['a product that is only part of a word in the wish', { brand: undefined, product: 'mat' }, 'product', 'automatic feeder', false],
    ['the same two-letter product', { brand: undefined, product: 'K9' }, 'product', 'k9', true],
    ['a brand that is a whole word of the wish', { brand: 'Royal Canin' }, 'product', 'Royal Canin Maxi Adult', true],
    ['a product wish that is whole words of the offer product', { brand: undefined, product: 'Royal Canin Maxi Adult 15kg' }, 'product', 'maxi adult', true],
    ['a product wish that ends mid-word in the offer product', { brand: undefined, product: 'Maxi Adulthood' }, 'product', 'maxi adult', false],
  ])('%s', async (_label, fields, kind, wanted, matches) => {
    await wish(rex, kind, wanted);
    await publish({ ...offerBody, ...fields });
    expect((await myOffers()).length).toBe(matches ? 1 : 0);
  });
});

describe('a notification that waited until morning is checked again', () => {
  let offer: string;
  beforeEach(async () => {
    await api().post('/api/devices').set(maria.auth).send({ token: 'phone', platform: 'android', locale: 'el' });
    await wish(rex, 'brand', 'Royal Canin');
    offer = (await publish()).body.id;
    expect(await told()).toEqual([maria.id]);
  });

  test('it is delivered when nothing changed', async () => {
    expect(await sentTo()).toEqual(['phone']);
  });

  test.each([
    ['the wish was removed', () => testPool.query('DELETE FROM wish_items')],
    ['the pet has died', () => testPool.query('UPDATE pets SET deceased_at = CURRENT_DATE')],
    ['the person became a carer', async () => { await addMember(rex, nikos.id, 'owner'); await testPool.query("UPDATE pet_members SET role = 'carer' WHERE user_id = $1", [maria.id]); }],
    ['the person chose nearby and the shop is far', () => testPool.query("UPDATE users SET offers_reach = 'nearby', home_lat = 40.64, home_lng = 22.94 WHERE id = $1", [maria.id])],
    ['the offer no longer matches', () => api().put(`/api/shop-offers/${offer}`).set(keeper.auth).send({ brand: 'Acana' })],
    ['the offer was postponed', () => api().put(`/api/shop-offers/${offer}`).set(keeper.auth).send({ starts_on: addDays(today, 5) })],
    ['the shop was suspended', () => api().put(`/api/admin/shops/${shop}/status`).set(admin).send({ status: 'suspended' })],
  ])('not delivered when %s', async (_label, change) => {
    await change();
    expect(await sentTo()).toEqual([]);
  });
});

describe('counting who was told', () => {
  test('only people who were actually sent a notification are counted', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const bella = await addPet(nikos.id, 'Bella');
    await wish(bella, 'brand', 'Royal Canin', nikos);
    await api().put('/api/notification-settings').set(nikos.auth).send({ kinds: { offer: false } });
    for (let i = 0; i < 5; i++) await publish({ ...offerBody, title: `Offer ${i}` });
    const counts = (await api().get(`/api/shops/${shop}/offers`).set(keeper.auth)).body.map((o: any) => o.told).sort();
    expect(counts).toEqual([0, 0, 1, 1, 1]);
  });

  test('two announcers started together announce an offer once', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const pending = (await api().post('/api/shops').set(rival.auth).send({ name: 'New Shop' })).body.id;
    await publish(offerBody, rival, pending);
    await testPool.query("UPDATE shops SET status = 'approved' WHERE id = $1", [pending]);
    await Promise.all([announceOffers(testPool), announceOffers(testPool), announceOffers(testPool)]);
    expect(await told()).toEqual([maria.id]);
  });
});

describe('codes', () => {
  test('a code is unique across the whole shop, so it can never stand for two offers', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const bella = await addPet(nikos.id, 'Bella');
    await wish(bella, 'brand', 'Royal Canin', nikos);
    const first = (await publish()).body.id;
    const second = (await publish({ ...offerBody, title: 'Second' })).body.id;
    const code = (await api().get(`/api/offers/${first}`).set(maria.auth)).body.code;
    // Force the clash a random draw would only rarely produce.
    await testPool.query('INSERT INTO offer_codes (offer_id, shop_id, user_id, code) VALUES ($1, $2, $3, $4)', [second, shop, maria.id, 'TEMP22']);
    const clash = await testPool.query('UPDATE offer_codes SET code = $1 WHERE offer_id = $2', [code, second]).catch((e) => e);
    expect(clash).toBeInstanceOf(Error);
  });

  test('a code stops working when the offer is no longer collected in the shop', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const id = (await publish()).body.id;
    const code = (await api().get(`/api/offers/${id}`).set(maria.auth)).body.code;
    await api().put(`/api/shop-offers/${id}`).set(keeper.auth).send({ how: 'delivery', link_url: 'https://wolt.example/x' });
    expect((await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code })).status).toBe(404);
  });

  test('a code for an offer that has ended is refused', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const id = (await publish()).body.id;
    const code = (await api().get(`/api/offers/${id}`).set(maria.auth)).body.code;
    await testPool.query("UPDATE offers SET starts_on = CURRENT_DATE - 9, ends_on = CURRENT_DATE - 2 WHERE id = $1", [id]);
    expect((await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code })).status).toBe(404);
  });
});

describe('what shops see of wishes', () => {
  test('a food reminder title that only one owner has is not shown; it appears once two owners share it', async () => {
    const food = { type: 'food', title: 'Maria Papas renal diet', food_bag_grams: 15000, food_daily_grams: 300, food_started_on: today };
    await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send(food);
    await wish(rex, 'brand', 'Acana');
    let demand = (await api().get(`/api/shops/${shop}/demand`).set(keeper.auth)).body;
    expect(demand).toEqual([{ kind: 'brand', text: 'Acana', owners: 1 }]);

    const bella = await addPet(nikos.id, 'Bella');
    await api().post(`/api/pets/${bella}/reminders`).set(nikos.auth).send(food);
    demand = (await api().get(`/api/shops/${shop}/demand`).set(keeper.auth)).body;
    expect(demand[0]).toEqual({ kind: 'product', text: 'Maria Papas renal diet', owners: 2 });
  });

  test('a food reminder with a very long name is still saved, and its wish is cut to fit', async () => {
    const title = 'Ξηρά τροφή '.repeat(15).trim();
    expect(title.length).toBeGreaterThan(120);
    const res = await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send({ type: 'food', title, food_bag_grams: 15000, food_daily_grams: 300, food_started_on: today });
    expect(res.status).toBe(201);
    const wishes = (await api().get(`/api/pets/${rex}/wishes`).set(maria.auth)).body;
    expect(wishes.length).toBe(1);
    expect(wishes[0].text.length).toBeLessThanOrEqual(120);
  });
});

describe('limits and checks that could be slipped past', () => {
  test('an offer runs for at most 90 days counting both ends, on change as on creation', async () => {
    expect((await publish({ ...offerBody, ends_on: addDays(today, 90) })).status).toBe(400);
    const ok = await publish({ ...offerBody, ends_on: addDays(today, 89) });
    expect(ok.status).toBe(201);
    expect((await api().put(`/api/shop-offers/${ok.body.id}`).set(keeper.auth).send({ ends_on: addDays(today, 200) })).status).toBe(400);
  });

  test('twenty offers at once: creating several at the same moment cannot exceed it, nor can reviving an ended one', async () => {
    for (let i = 0; i < 19; i++) await publish({ ...offerBody, title: `Offer ${i}` });
    const results = await Promise.all([1, 2, 3].map((i) => publish({ ...offerBody, title: `Late ${i}` })));
    expect(results.filter((r) => r.status === 201).length).toBe(1);

    const ended = (await testPool.query("UPDATE offers SET starts_on = CURRENT_DATE - 9, ends_on = CURRENT_DATE - 2 WHERE title = 'Offer 0' RETURNING id")).rows[0].id;
    await publish({ ...offerBody, title: 'Fills the gap' });
    const revived = await api().put(`/api/shop-offers/${ended}`).set(keeper.auth).send({ starts_on: today, ends_on: addDays(today, 3) });
    expect(revived.status).toBe(400);
  });

  test.each(['https:example.com', 'https:/example.com', 'HTTPS://', 'https://'])('a link written as %s is refused', async (link_url) => {
    expect((await publish({ ...offerBody, how: 'delivery', link_url })).status).toBe(400);
  });

  test('a keeper who lost the shop a moment ago cannot finish changing it', async () => {
    await testPool.query('UPDATE users SET email_verified_at = NOW() WHERE id = $1', [rival.id]);
    // The check passes, then the shop changes hands before the write.
    const { pool } = await import('../src/config/db');
    const real = pool.query.bind(pool);
    let moved = false;
    (pool as any).query = async (...args: any[]) => {
      const result = await (real as any)(...args);
      if (!moved && typeof args[0] === 'string' && args[0].includes('FROM shops WHERE id = $1')) {
        moved = true;
        await real('UPDATE shops SET owner_id = $1 WHERE id = $2', [rival.id, shop]);
      }
      return result;
    };
    try {
      const res = await api().put(`/api/shops/${shop}`).set(keeper.auth).send({ hours: 'Never' });
      expect(res.status).toBe(404);
    } finally {
      (pool as any).query = real;
    }
    expect((await testPool.query('SELECT hours FROM shops WHERE id = $1', [shop])).rows[0].hours).toBeNull();
  });
});

describe('more from the review', () => {
  test.each(['Τροφή', 'Food', 'φαγητό', ' ΤΡΟΦΗ '])('a food reminder left with the generic name %s adds no wish', async (title) => {
    const res = await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send({ type: 'food', title, food_bag_grams: 15000, food_daily_grams: 300, food_started_on: today });
    expect(res.status).toBe(201);
    expect((await api().get(`/api/pets/${rex}/wishes`).set(maria.auth)).body).toEqual([]);
    await publish({ ...offerBody, brand: undefined, product: 'Ξηρά τροφή γάτας 2kg food' });
    expect(await told()).toEqual([]);
  });

  test('a saved place on the far side of the world cannot break offers for that person or anyone else', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const bella = await addPet(nikos.id, 'Bella');
    await wish(bella, 'brand', 'Royal Canin', nikos);
    // Exactly opposite the shop on the globe, where rounding pushes the formula out of range.
    for (const [lat, lng] of [[-37.9757, -156.266], [-37.97570000000001, -156.26600000000002], [-37.9756999, -156.2659999]]) {
      await testPool.query("UPDATE users SET offers_reach = 'nearby', home_lat = $2, home_lng = $3 WHERE id = $1", [maria.id, lat, lng]);
      expect((await api().get('/api/offers').set(maria.auth)).status).toBe(200);
    }
    await publish();
    expect(await told()).toEqual([nikos.id]);
  });
});
