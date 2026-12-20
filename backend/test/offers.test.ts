import { createAdmin } from '../src/db/create-admin';
import { todayInAthens } from '../src/http/dates';
import { dispatchDue } from '../src/push/dispatcher';
import { addDays } from '../src/reminders/schedule';
import { announceOffers } from '../src/shops/announce';
import { normalise } from '../src/shops/text';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let keeper: TestUser;
let rival: TestUser;
let maria: TestUser;
let nikos: TestUser;
let carer: TestUser;
let admin: { Authorization: string };
let shop: string;
let rex: string;

const today = todayInAthens();
const offerBody = { title: 'Maxi Adult 15kg', brand: 'Royal Canin', discount: '-20%', starts_on: today, ends_on: addDays(today, 7), how: 'in_shop' };
const publish = (body: object = offerBody, as: TestUser = keeper, at: string = shop) => api().post(`/api/shops/${at}/offers`).set(as.auth).send(body);
const wish = (pet: string, kind: string, text: string, as: TestUser = maria) => api().post(`/api/pets/${pet}/wishes`).set(as.auth).send({ kind, text });
const told = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE kind = 'offer' ORDER BY user_id")).rows.map((r) => r.user_id);
const myOffers = async (as: TestUser = maria) => (await api().get('/api/offers').set(as.auth)).body;

async function newShop(as: TestUser, name: string, approved = true, position: { lat: number; lng: number } | null = { lat: 37.9757, lng: 23.734 }): Promise<string> {
  const made = await api().post('/api/shops').set(as.auth).send({ name, city: 'Athens', ...(position ?? {}) });
  if (approved) await api().put(`/api/admin/shops/${made.body.id}/status`).set(admin).send({ status: 'approved' });
  return made.body.id;
}

beforeEach(async () => {
  await resetDatabase();
  [keeper, rival, maria, nikos, carer] = await Promise.all(['keeper', 'rival', 'maria', 'nikos', 'carer'].map((n) => newUser(`${n}@example.com`)));
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
  shop = await newShop(keeper, 'Pet Corner');
  rex = await addPet(maria.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
});

test('text is compared without case, accents or doubled spaces', () => {
  expect(normalise('  Royal   CANIN ')).toBe('royal canin');
  expect(normalise('Ξηρά Τροφή')).toBe(normalise('ξηρα τροφη'));
  expect(normalise('ΣΚΎΛΟΣ')).toBe(normalise('σκύλος'));
  expect(normalise('   ')).toBe('');
});

describe('wish lists', () => {
  test('an owner lists what they want for a pet; a carer can read it but not change it; a stranger sees nothing', async () => {
    const added = await wish(rex, 'brand', 'Royal Canin');
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ kind: 'brand', text: 'Royal Canin', source: 'manual' });
    expect((await api().get(`/api/pets/${rex}/wishes`).set(carer.auth)).body.length).toBe(1);
    expect((await wish(rex, 'brand', 'Acana', carer)).status).toBe(403);
    expect((await api().get(`/api/pets/${rex}/wishes`).set(nikos.auth)).status).toBe(404);
    expect((await api().delete(`/api/wishes/${added.body.id}`).set(carer.auth)).status).toBe(403);
    expect((await api().delete(`/api/wishes/${added.body.id}`).set(nikos.auth)).status).toBe(404);
    expect((await api().delete(`/api/wishes/${added.body.id}`).set(maria.auth)).status).toBe(204);
    expect((await api().get(`/api/pets/${rex}/wishes`).set(maria.auth)).body).toEqual([]);
  });

  test('the same wish written differently is one wish', async () => {
    const first = await wish(rex, 'brand', 'Royal Canin');
    const again = await wish(rex, 'brand', ' royal  CANIN');
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);
  });

  test.each([['colour', 'x'], ['brand', ''], ['brand', 'x'.repeat(121)], ['brand', 5]])('refuses kind %s with text %s', async (kind, text) => {
    expect((await api().post(`/api/pets/${rex}/wishes`).set(maria.auth).send({ kind, text })).status).toBe(400);
  });

  test('at most 50 per pet', async () => {
    await testPool.query(`INSERT INTO wish_items (pet_id, kind, text, norm) SELECT $1, 'brand', 'b' || n, 'b' || n FROM generate_series(1, 50) n`, [rex]);
    expect((await wish(rex, 'brand', 'One more')).status).toBe(400);
  });

  test('the food of a food reminder is added by itself, once', async () => {
    const body = { type: 'food', title: 'Royal Canin Maxi Adult', food_bag_grams: 15000, food_daily_grams: 300, food_started_on: today };
    expect((await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send(body)).status).toBe(201);
    await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send(body);
    const wishes = (await api().get(`/api/pets/${rex}/wishes`).set(maria.auth)).body;
    expect(wishes).toEqual([expect.objectContaining({ kind: 'product', text: 'Royal Canin Maxi Adult', source: 'food' })]);
  });
});

describe('publishing an offer', () => {
  test('the keeper publishes; others cannot, and learn nothing about the shop', async () => {
    const res = await publish();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ...offerBody, status: 'active' });
    expect((await publish(offerBody, rival)).status).toBe(404);
    expect((await api().get(`/api/shops/${shop}/offers`).set(rival.auth)).status).toBe(404);
    expect((await api().get(`/api/shops/${shop}/offers`).set(maria.auth)).status).toBe(404);
  });

  test.each([
    ['nothing to match on', { ...offerBody, brand: undefined }],
    ['no discount', { ...offerBody, discount: '' }],
    ['ending before it starts', { ...offerBody, ends_on: addDays(today, -1) }],
    ['a date that is not a date', { ...offerBody, starts_on: '2026-02-30' }],
    ['running longer than 90 days', { ...offerBody, ends_on: addDays(today, 91) }],
    ['an unknown way to get it', { ...offerBody, how: 'teleport' }],
    ['delivery without a link', { ...offerBody, how: 'delivery' }],
    ['shipping with neither link nor phone', { ...offerBody, how: 'shipped' }],
    ['a link that is not https', { ...offerBody, how: 'delivery', link_url: 'http://wolt.example/shop' }],
    ['a script as a link', { ...offerBody, how: 'delivery', link_url: 'javascript:alert(1)' }],
  ])('is refused with %s', async (_label, body) => {
    expect((await publish(body)).status).toBe(400);
  });

  test('a shop may have at most 20 offers running or scheduled', async () => {
    for (let i = 0; i < 20; i++) expect((await publish({ ...offerBody, title: `Offer ${i}` })).status).toBe(201);
    expect((await publish()).status).toBe(400);
  });

  test('the keeper can change or withdraw their own offer; a rival keeper cannot touch it', async () => {
    const rivalShop = await newShop(rival, 'Rival Pets');
    const id = (await publish()).body.id;
    expect((await api().put(`/api/shop-offers/${id}`).set(rival.auth).send({ discount: '-99%' })).status).toBe(404);
    expect((await api().delete(`/api/shop-offers/${id}`).set(rival.auth)).status).toBe(404);
    expect((await api().post(`/api/shops/${rivalShop}/redeem`).set(rival.auth).send({ code: 'ABCDEF' })).status).toBe(404);
    const changed = await api().put(`/api/shop-offers/${id}`).set(keeper.auth).send({ discount: '-25%', shop_id: rivalShop });
    expect(changed.body.discount).toBe('-25%');
    expect((await testPool.query('SELECT shop_id FROM offers WHERE id = $1', [id])).rows[0].shop_id).toBe(shop);
    expect((await api().delete(`/api/shop-offers/${id}`).set(keeper.auth)).status).toBe(204);
    expect((await api().get(`/api/shops/${shop}/offers`).set(keeper.auth)).body[0].status).toBe('withdrawn');
  });
});

describe('who hears about an offer', () => {
  test('owners whose pet wants that brand, and nobody else', async () => {
    await wish(rex, 'brand', 'royal canin');
    const bella = await addPet(nikos.id, 'Bella');
    await wish(bella, 'brand', 'Acana', nikos);
    await publish();
    await announceOffers(testPool);
    expect(await told()).toEqual([maria.id]);
    const row = (await testPool.query("SELECT title_en, body_en, data FROM push_outbox WHERE kind = 'offer'")).rows[0];
    expect(row.title_en).toBe('Pet Corner');
    expect(row.body_en).toBe('-20%: Maxi Adult 15kg');
    expect(typeof row.data.offer_id).toBe('string');
  });

  test('an offer is announced once, however often the announcer runs, and a person with two matching pets hears once', async () => {
    const max = await addPet(maria.id, 'Max');
    await wish(rex, 'brand', 'Royal Canin');
    await wish(max, 'brand', 'Royal Canin');
    await publish();
    await Promise.all([announceOffers(testPool), announceOffers(testPool)]);
    await announceOffers(testPool);
    expect(await told()).toEqual([maria.id]);
  });

  test('a food reminder alone is enough: the brand of the offer appears in the food', async () => {
    await api().post(`/api/pets/${rex}/reminders`).set(maria.auth).send({ type: 'food', title: 'Royal Canin Maxi Adult', food_bag_grams: 15000, food_daily_grams: 300, food_started_on: today });
    await publish();
    await announceOffers(testPool);
    expect(await told()).toEqual([maria.id]);
  });

  test('a product wish matches an offer for that product; a type wish matches that type; near misses do not', async () => {
    await wish(rex, 'product', 'Maxi Adult');
    const bella = await addPet(nikos.id, 'Bella');
    await wish(bella, 'type', 'Κρεβάτι', nikos);
    await publish({ ...offerBody, brand: undefined, product: 'Royal Canin Maxi Adult 15kg' });
    await publish({ ...offerBody, brand: undefined, title: 'Beds', item_type: 'κρεβατι' });
    await publish({ ...offerBody, brand: 'Roy', title: 'Short name' });
    await publish({ ...offerBody, brand: undefined, title: 'Toys', item_type: 'Παιχνίδι' });
    await announceOffers(testPool);
    expect(await told()).toEqual([maria.id, nikos.id].sort());
    expect((await myOffers()).map((o: any) => o.title)).toEqual(['Maxi Adult 15kg']);
  });

  test.each([
    ['a carer of the pet', async () => { await testPool.query("UPDATE pet_members SET role = 'carer' WHERE user_id = $1", [maria.id]); await addMember(rex, nikos.id, 'owner'); return [nikos.id]; }],
    ['someone whose wish was removed', async () => { await testPool.query('DELETE FROM wish_items'); return []; }],
    ['someone who switched offers off', async () => { await api().put('/api/notification-settings').set(maria.auth).send({ kinds: { offer: false } }); return []; }],
  ])('does not tell %s', async (_label, arrange) => {
    await wish(rex, 'brand', 'Royal Canin');
    const expected = await arrange();
    await publish();
    await announceOffers(testPool);
    expect(await told()).toEqual(expected);
  });

  test('nothing is announced for a shop that is not approved, and it is once the shop is', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const pending = await newShop(rival, 'New Shop', false);
    await publish(offerBody, rival, pending);
    await announceOffers(testPool);
    expect(await told()).toEqual([]);
    expect(await myOffers()).toEqual([]);
    await api().put(`/api/admin/shops/${pending}/status`).set(admin).send({ status: 'approved' });
    await announceOffers(testPool);
    expect(await told()).toEqual([maria.id]);
  });

  test('an offer is announced when it starts, not before, and never after it ended or was withdrawn', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    await publish({ ...offerBody, title: 'Next week', starts_on: addDays(today, 3), ends_on: addDays(today, 9) });
    // Withdrawn before its first day: it must never be announced.
    const withdrawn = (await publish({ ...offerBody, title: 'Withdrawn', starts_on: addDays(today, 1) })).body.id;
    await api().delete(`/api/shop-offers/${withdrawn}`).set(keeper.auth);
    await announceOffers(testPool);
    expect(await told()).toEqual([]);
    expect(await myOffers()).toEqual([]);
    await announceOffers(testPool, new Date(Date.now() + 4 * 86400000));
    expect(await told()).toEqual([maria.id]);
    await testPool.query('DELETE FROM push_outbox; UPDATE offers SET announced_at = NULL');
    await announceOffers(testPool, new Date(Date.now() + 30 * 86400000));
    expect(await told()).toEqual([]);
  });

  test('an offer withdrawn while its notification waited for morning is not delivered', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    await api().post('/api/devices').set(maria.auth).send({ token: 'phone', platform: 'android', locale: 'el' });
    const id = (await publish()).body.id;
    await announceOffers(testPool);
    await api().delete(`/api/shop-offers/${id}`).set(keeper.auth);
    const calls: string[] = [];
    await dispatchDue(testPool, async (d) => { calls.push(d.token); return 'sent'; }, new Date(Date.now() + 36 * 3600000));
    expect(calls).toEqual([]);
  });

  test('no more than three offers a week reach one person', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    for (let i = 0; i < 5; i++) await publish({ ...offerBody, title: `Offer ${i}` });
    await announceOffers(testPool);
    expect((await told()).length).toBe(3);
    // The rest are still there to read in the app.
    expect((await myOffers()).length).toBe(5);
  });
});

describe('reach', () => {
  const thessaloniki = { lat: 40.6401, lng: 22.9444 };

  test('by default an owner hears from anywhere; "nearby" keeps to shops within 20 km of the place they saved', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const far = await newShop(rival, 'Thessaloniki Pets', true, thessaloniki);
    const nowhere = await newShop(rival, 'No Pin Pets', true, null);
    await publish();
    await publish({ ...offerBody, title: 'From the north' }, rival, far);
    await publish({ ...offerBody, title: 'No position' }, rival, nowhere);
    expect((await myOffers()).length).toBe(3);

    expect((await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'nearby' })).status).toBe(400);
    const set = await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'nearby', lat: 37.98, lng: 23.72 });
    expect(set.body).toEqual({ reach: 'nearby', has_place: true });
    expect((await myOffers()).map((o: any) => o.title)).toEqual(['Maxi Adult 15kg']);

    expect((await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'anywhere' })).body.reach).toBe('anywhere');
    expect((await myOffers()).length).toBe(3);
    expect((await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'galaxy' })).status).toBe(400);
  });

  test('someone who chose nearby is told only about nearby shops', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'nearby', lat: 37.98, lng: 23.72 });
    const far = await newShop(rival, 'Thessaloniki Pets', true, thessaloniki);
    await publish({ ...offerBody, title: 'From the north' }, rival, far);
    expect(await told()).toEqual([]);
    await publish();
    expect((await testPool.query("SELECT body_en FROM push_outbox WHERE kind = 'offer'")).rows).toEqual([{ body_en: '-20%: Maxi Adult 15kg' }]);
  });

  test('the saved place is never shown to anyone, the owner included', async () => {
    await api().put('/api/users/me/offer-reach').set(maria.auth).send({ reach: 'nearby', lat: 37.98, lng: 23.72 });
    const got = await api().get('/api/users/me/offer-reach').set(maria.auth);
    expect(got.body).toEqual({ reach: 'nearby', has_place: true });
    expect(JSON.stringify((await api().get('/api/users/me').set(maria.auth)).body)).not.toContain('37.98');
  });
});

describe('what the owner sees', () => {
  test('the list and the detail carry the shop and how to get the item; an offer that does not match them does not exist', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const delivery = (await publish({ ...offerBody, how: 'delivery', link_url: 'https://wolt.example/petcorner', coupon_code: 'REX20' })).body.id;
    const other = (await publish({ ...offerBody, brand: 'Acana', title: 'Acana' })).body.id;
    const list = await myOffers();
    expect(list.length).toBe(1);
    expect(list[0]).toMatchObject({ id: delivery, how: 'delivery', discount: '-20%', shop: { name: 'Pet Corner', city: 'Athens' }, for_pets: ['Rex'] });
    const detail = (await api().get(`/api/offers/${delivery}`).set(maria.auth)).body;
    expect(detail).toMatchObject({ link_url: 'https://wolt.example/petcorner', coupon_code: 'REX20' });
    expect(detail.code).toBeUndefined();
    expect((await api().get(`/api/offers/${other}`).set(maria.auth)).status).toBe(404);
    expect((await api().get(`/api/offers/${delivery}`).set(nikos.auth)).status).toBe(404);
    expect(JSON.stringify(list)).not.toContain(keeper.id);
  });

  test('taps on the order link are counted once per person', async () => {
    await wish(rex, 'brand', 'Royal Canin');
    const id = (await publish({ ...offerBody, how: 'delivery', link_url: 'https://wolt.example/petcorner' })).body.id;
    expect((await api().post(`/api/offers/${id}/tap`).set(maria.auth)).status).toBe(204);
    await api().post(`/api/offers/${id}/tap`).set(maria.auth);
    expect((await api().post(`/api/offers/${id}/tap`).set(nikos.auth)).status).toBe(404);
    expect((await api().get(`/api/shops/${shop}/offers`).set(keeper.auth)).body[0]).toMatchObject({ taps: 1, used: 0 });
  });
});

describe('the code shown in the shop', () => {
  let offer: string;
  let code: string;

  beforeEach(async () => {
    await wish(rex, 'brand', 'Royal Canin');
    offer = (await publish()).body.id;
    code = (await api().get(`/api/offers/${offer}`).set(maria.auth)).body.code;
  });

  test('each owner gets their own, the same every time they look', async () => {
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect((await api().get(`/api/offers/${offer}`).set(maria.auth)).body.code).toBe(code);
  });

  test('the shop marks it used once; a second time, a wrong code and another shop are refused', async () => {
    const rivalShop = await newShop(rival, 'Rival Pets');
    expect((await api().post(`/api/shops/${rivalShop}/redeem`).set(rival.auth).send({ code })).status).toBe(404);
    expect((await api().post(`/api/shops/${shop}/redeem`).set(maria.auth).send({ code })).status).toBe(404);
    const used = await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code: ` ${code.toLowerCase()} ` });
    expect(used.status).toBe(200);
    expect(used.body).toEqual({ offer: 'Maxi Adult 15kg', discount: '-20%' });
    const again = await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('code_used');
    const wrong = await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code: 'ZZZZZZ' });
    expect(wrong.status).toBe(404);
    expect(wrong.body.code).toBe('invalid_code');
    expect((await api().get(`/api/shops/${shop}/offers`).set(keeper.auth)).body[0]).toMatchObject({ used: 1 });
    expect((await api().get(`/api/offers/${offer}`).set(maria.auth)).body.code_used).toBe(true);
  });

  test('a code for an offer that ended or was withdrawn is refused', async () => {
    await api().delete(`/api/shop-offers/${offer}`).set(keeper.auth);
    expect((await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code })).status).toBe(404);
  });

  test('guessing codes is limited', async () => {
    let refused = 0;
    for (let i = 0; i < 35; i++) {
      if ((await api().post(`/api/shops/${shop}/redeem`).set(keeper.auth).send({ code: 'ZZZZZZ' })).status === 429) refused += 1;
    }
    expect(refused).toBeGreaterThanOrEqual(5);
  });
});

describe('what owners are asking for', () => {
  test('a shop sees wishes as counts of owners, most wanted first, with no names, pets or places', async () => {
    const bella = await addPet(nikos.id, 'Bella');
    const max = await addPet(maria.id, 'Max');
    await wish(rex, 'brand', 'Royal Canin');
    await wish(max, 'brand', 'royal canin');
    await wish(bella, 'brand', 'ROYAL CANIN', nikos);
    await wish(bella, 'type', 'Κρεβάτι', nikos);
    const demand = await api().get(`/api/shops/${shop}/demand`).set(keeper.auth);
    expect(demand.status).toBe(200);
    expect(demand.body).toEqual([
      { kind: 'brand', text: expect.stringMatching(/royal canin/i), owners: 2 },
      { kind: 'type', text: 'Κρεβάτι', owners: 1 },
    ]);
    const text = JSON.stringify(demand.body);
    for (const secret of [maria.id, nikos.id, rex, bella, 'Rex', 'Bella', 'maria@example.com']) expect(text).not.toContain(secret);
  });

  test('only the keeper of an approved shop sees it', async () => {
    const pending = await newShop(rival, 'New Shop', false);
    expect((await api().get(`/api/shops/${pending}/demand`).set(rival.auth)).status).toBe(403);
    expect((await api().get(`/api/shops/${shop}/demand`).set(rival.auth)).status).toBe(404);
    expect((await api().get(`/api/shops/${shop}/demand`).set(maria.auth)).status).toBe(404);
  });
});

test('the account export includes wish lists, the reach setting and the shops a person keeps', async () => {
  await wish(rex, 'brand', 'Royal Canin');
  const exported = (await api().get('/api/users/me/export').set(maria.auth)).body;
  expect(exported.pets[0].wishes).toEqual([expect.objectContaining({ kind: 'brand', text: 'Royal Canin' })]);
  expect(exported.offers_reach).toBe('anywhere');
  const keepers = (await api().get('/api/users/me/export').set(keeper.auth)).body;
  expect(keepers.shops.map((s: any) => s.name)).toEqual(['Pet Corner']);
});
