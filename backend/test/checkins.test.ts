import { createAdmin } from '../src/db/create-admin';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let admin: { Authorization: string };
let maria: TestUser;
let nikos: TestUser;
let keeper: TestUser;
let place: string;
let code: string;

const here = { lat: 37.9757, lng: 23.734 };
const near = { lat: 37.9765, lng: 23.7345 }; // about 100 m away
const far = { lat: 37.98, lng: 23.74 }; // about 700 m away
const checkin = (as: TestUser, body: object) => api().post('/api/checkins').set(as.auth).send(body);
const points = async (as: TestUser) => (await api().get('/api/users/me/points').set(as.auth)).body;

beforeEach(async () => {
  await resetDatabase();
  [maria, nikos, keeper] = await Promise.all(['maria', 'nikos', 'keeper'].map((n) => newUser(`${n}@example.com`)));
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
  place = (await api().post('/api/admin/places').set(admin).send({ name: 'Καφέ Πλατεία', kind: 'cafe', pets_allowed: 'inside', water_bowl: true, ...here })).body.id;
  code = (await api().get(`/api/listings/place/${place}/sticker`).set(admin)).body.code;
});

describe('scanning a sticker', () => {
  test('the first visit earns 10 points, when the phone is at the place', async () => {
    const res = await checkin(maria, { code, ...near });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ awarded: true, points: 10, total: 10, ask_feedback: true, listing: { type: 'place', id: place, name: 'Καφέ Πλατεία' } });
    expect(await points(maria)).toEqual({ total: 10, visits: 1 });
    expect(await points(nikos)).toEqual({ total: 0, visits: 0 });
    expect((await api().get('/api/map').set(maria.auth)).body[0].visited).toBe(true);
  });

  test('the whole link from the sticker works as well as the bare code', async () => {
    expect((await checkin(maria, { code: `http://localhost:3000/p/${code}`, ...here })).body.awarded).toBe(true);
    expect((await checkin(nikos, { code: ` ${code.toLowerCase()} `, ...here })).body.awarded).toBe(true);
  });

  test('a second scan earns nothing and says so, however many times', async () => {
    await checkin(maria, { code, ...here });
    const again = await checkin(maria, { code, ...here });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ awarded: false, points: 0, total: 10 });
    expect(await points(maria)).toEqual({ total: 10, visits: 1 });
  });

  test('two scans at the same moment earn once', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => checkin(maria, { code, ...here })));
    expect(results.filter((r) => r.body.awarded).length).toBe(1);
    expect((await points(maria)).total).toBe(10);
  });

  test.each([
    ['from far away', far, 'too_far'],
    ['with no position', {}, 'validation_failed'],
    ['with half a position', { lat: 37.9757 }, 'validation_failed'],
    ['with a position that is not numbers', { lat: '37.9757', lng: '23.734' }, 'validation_failed'],
  ])('earns nothing %s', async (_label, position, errorCode) => {
    const res = await checkin(maria, { code, ...position });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(errorCode);
    expect((await points(maria)).total).toBe(0);
  });

  test('an unknown code, a replaced sticker and a hidden place earn nothing', async () => {
    expect((await checkin(maria, { code: 'ABCDEFGHJK', ...here })).status).toBe(404);
    const replaced = (await api().post(`/api/listings/place/${place}/sticker`).set(admin)).body.code;
    expect((await checkin(maria, { code, ...here })).status).toBe(404);
    await api().put(`/api/admin/places/${place}/hidden`).set(admin).send({ hidden: true });
    expect((await checkin(maria, { code: replaced, ...here })).status).toBe(404);
    expect((await points(maria)).total).toBe(0);
  });

  test('a listing with no place on the map cannot be checked into', async () => {
    const nowhere = (await api().post('/api/admin/places').set(admin).send({ name: 'No pin', kind: 'bar', pets_allowed: 'outside', water_bowl: false })).body.id;
    const itsCode = (await api().get(`/api/listings/place/${nowhere}/sticker`).set(admin)).body.code;
    const res = await checkin(maria, { code: itsCode, ...here });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('no_position');
  });

  test('a shop sticker earns points too, with no question afterwards', async () => {
    const shop = (await api().post('/api/shops').set(keeper.auth).send({ name: 'Pet Corner', ...here })).body.id;
    await api().put(`/api/admin/shops/${shop}/status`).set(admin).send({ status: 'approved' });
    const shopCode = (await api().get(`/api/listings/shop/${shop}/sticker`).set(admin)).body.code;
    const res = await checkin(maria, { code: shopCode, ...here });
    expect(res.body).toMatchObject({ awarded: true, ask_feedback: false, listing: { type: 'shop' } });
  });

  test('scanning is limited to 20 a minute', async () => {
    let refused = 0;
    for (let i = 0; i < 25; i++) if ((await checkin(maria, { code: 'ABCDEFGHJK', ...here })).status === 429) refused += 1;
    expect(refused).toBe(5);
  });
});

describe('was it as described?', () => {
  test('one answer per visit, from the visitor only', async () => {
    const id = (await checkin(maria, { code, ...here })).body.checkin_id;
    expect((await api().post(`/api/checkins/${id}/feedback`).set(nikos.auth).send({ as_described: false })).status).toBe(404);
    expect((await api().post(`/api/checkins/${id}/feedback`).set(maria.auth).send({ as_described: 'no' })).status).toBe(400);
    expect((await api().post(`/api/checkins/${id}/feedback`).set(maria.auth).send({ as_described: true })).status).toBe(204);
    expect((await api().post(`/api/checkins/${id}/feedback`).set(maria.auth).send({ as_described: false })).status).toBe(409);
    expect((await checkin(maria, { code, ...here })).body.ask_feedback).toBe(false);
  });

  test('three "no" answers from different people flag the place for the admin; two do not', async () => {
    const third = await newUser('third@example.com');
    const answer = async (who: TestUser, value: boolean) => {
      const id = (await checkin(who, { code, ...here })).body.checkin_id;
      await api().post(`/api/checkins/${id}/feedback`).set(who.auth).send({ as_described: value });
    };
    await answer(maria, false);
    await answer(nikos, false);
    expect((await api().get('/api/admin/flagged').set(admin)).body).toEqual([]);
    await answer(third, false);
    const flagged = await api().get('/api/admin/flagged').set(admin);
    expect(flagged.body).toEqual([expect.objectContaining({ id: place, name: 'Καφέ Πλατεία', no_answers: 3, yes_answers: 0 })]);
    expect((await api().get('/api/admin/flagged').set(maria.auth)).status).toBe(403);
  });
});

describe('reporting a listing', () => {
  const report = (as: TestUser, reason: unknown = 'Δεν δέχονται σκύλους') => api().post(`/api/listings/place/${place}/reports`).set(as.auth).send({ reason });

  test('an owner reports with a reason; the admin sees it and can close it; others cannot', async () => {
    expect((await report(maria)).status).toBe(201);
    expect((await report(maria, '')).status).toBe(400);
    expect((await report(maria, 'x'.repeat(501))).status).toBe(400);
    expect((await api().get('/api/admin/reports').set(maria.auth)).status).toBe(403);

    const list = await api().get('/api/admin/reports').set(admin);
    expect(list.body).toEqual([expect.objectContaining({ type: 'place', listing_id: place, listing_name: 'Καφέ Πλατεία', reason: 'Δεν δέχονται σκύλους', reporter_email: 'maria@example.com' })]);
    expect((await api().put(`/api/admin/reports/${list.body[0].id}/resolve`).set(maria.auth)).status).toBe(403);
    expect((await api().put(`/api/admin/reports/${list.body[0].id}/resolve`).set(admin)).status).toBe(204);
    expect((await api().get('/api/admin/reports').set(admin)).body).toEqual([]);
  });

  test('one open report per person per listing, so one account cannot pile them up', async () => {
    await report(maria);
    const again = await report(maria, 'Και πάλι');
    expect(again.status).toBe(200);
    await report(nikos);
    expect((await api().get('/api/admin/reports').set(admin)).body.length).toBe(2);
  });

  test('a hidden or unknown listing cannot be reported', async () => {
    await api().put(`/api/admin/places/${place}/hidden`).set(admin).send({ hidden: true });
    expect((await report(maria)).status).toBe(404);
    expect((await api().post('/api/listings/shop/00000000-0000-4000-8000-000000000000/reports').set(maria.auth).send({ reason: 'x' })).status).toBe(404);
  });
});

test('the account export includes visits and reports', async () => {
  await checkin(maria, { code, ...here });
  await api().post(`/api/listings/place/${place}/reports`).set(maria.auth).send({ reason: 'Κλειστό' });
  const exported = (await api().get('/api/users/me/export').set(maria.auth)).body;
  expect(exported.visits).toEqual([expect.objectContaining({ listing_name: 'Καφέ Πλατεία', points: 10 })]);
  expect(exported.listing_reports).toEqual([expect.objectContaining({ reason: 'Κλειστό' })]);
});
