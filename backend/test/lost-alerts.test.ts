import { dispatchDue } from '../src/push/dispatcher';
import { alertHelpers, purgeLostLocations } from '../src/lost/alerts';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let carer: TestUser;
let near: TestUser;
let mid: TestUser;
let far: TestUser;
let rex: string;

const spot = { lat: 37.9757, lng: 23.734 };
const KM = 1 / 111; // one kilometre of latitude, roughly
const at = (km: number) => ({ lat: spot.lat + km * KM, lng: spot.lng });
const help = (who: TestUser, body: object) => api().put('/api/users/me/help').set(who.auth).send(body);
const alerted = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE kind = 'lost_pet_nearby'")).rows.map((r) => r.user_id).sort();
const markLost = () => api().post(`/api/pets/${rex}/lost`).set(owner.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), ...spot, description: 'Κόκκινο κολάρο' });
const hours = (h: number) => new Date(Date.now() + h * 3600_000);
// The next midday in Athens at least four hours from now: outside quiet hours whatever time the tests run.
const nextMidday = (extraMinutes = 0) => {
  const at = new Date(Date.now() + 4 * 3600_000);
  if (at.getUTCHours() >= 10) at.setUTCDate(at.getUTCDate() + 1);
  at.setUTCHours(10, extraMinutes, 0, 0);
  return at;
};

beforeEach(async () => {
  await resetDatabase();
  [owner, carer, near, mid, far] = await Promise.all(['owner', 'carer', 'near', 'mid', 'far'].map((n) => newUser(`${n}@example.com`)));
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
  await help(near, { enabled: true, ...at(1) });
  await help(mid, { enabled: true, ...at(5) });
  await help(far, { enabled: true, ...at(20) });
});

describe('agreeing to help', () => {
  test('is off until switched on, needs a place, and never shows the place back', async () => {
    const fresh = await newUser('fresh@example.com');
    expect((await api().get('/api/users/me/help').set(fresh.auth)).body).toEqual({ enabled: false, has_place: false });
    expect((await help(fresh, { enabled: true })).status).toBe(400);
    expect((await help(fresh, { enabled: true, ...at(2) })).body).toEqual({ enabled: true, has_place: true });
    expect((await help(fresh, { enabled: false })).body).toEqual({ enabled: false, has_place: true });
    expect((await help(fresh, { enabled: 'yes' })).status).toBe(400);
  });
});

describe('who is alerted', () => {
  test('at once: helpers within 3 km, and never the pet’s own people', async () => {
    await help(owner, { enabled: true, ...at(0.5) });
    await help(carer, { enabled: true, ...at(0.5) });
    await markLost();
    expect(await alerted()).toEqual([near.id]);
    const row = (await testPool.query("SELECT title_en, body_en, data FROM push_outbox WHERE kind = 'lost_pet_nearby'")).rows[0];
    expect(row.body_en).toContain('Rex went missing near you.');
    expect(typeof row.data.lost_id).toBe('string');
    expect(JSON.stringify(row)).not.toContain('owner@example.com');
  });

  test('the area widens with time when nobody has seen the pet, and nobody is alerted twice', async () => {
    await markLost();
    await alertHelpers(testPool, hours(2));
    expect(await alerted()).toEqual([near.id]);
    await alertHelpers(testPool, hours(3.1));
    expect(await alerted()).toEqual([near.id, mid.id].sort());
    await alertHelpers(testPool, hours(7));
    expect((await alerted()).length).toBe(2);
    await alertHelpers(testPool, hours(13));
    await alertHelpers(testPool, hours(14));
    expect(await alerted()).toEqual([near.id, mid.id, far.id].sort());
  });

  test('once there is a sighting the area stops widening', async () => {
    const token = (await markLost()).body.url.split('/l/')[1];
    await api().post(`/l/${token}/sighting`).type('form').send({ message: 'seen' });
    await alertHelpers(testPool, hours(13));
    expect(await alerted()).toEqual([near.id]);
  });

  test('someone who has not agreed, has switched it off, or switched alerts off is not told', async () => {
    await help(near, { enabled: false });
    const silent = await newUser('silent@example.com');
    await help(silent, { enabled: true, ...at(1) });
    await api().put('/api/notification-settings').set(silent.auth).send({ kinds: { lost_pet_nearby: false } });
    await markLost();
    expect(await alerted()).toEqual([]);
  });

  test('two alert runs at the same moment tell each person once', async () => {
    await markLost();
    await testPool.query("DELETE FROM push_outbox; DELETE FROM lost_alerts; UPDATE lost_reports SET alerted_km = 0");
    await Promise.all([alertHelpers(testPool), alertHelpers(testPool), alertHelpers(testPool)]);
    expect(await alerted()).toEqual([near.id]);
  });

  test('an alert held until morning is not delivered if the pet was found, or the person stopped helping', async () => {
    await api().post('/api/devices').set(near.auth).send({ token: 'near-phone', platform: 'android', locale: 'el' });
    await api().post('/api/devices').set(mid.auth).send({ token: 'mid-phone', platform: 'android', locale: 'el' });
    await markLost();
    await alertHelpers(testPool, hours(3.1));
    await help(mid, { enabled: false });
    const calls: string[] = [];
    const send = async (d: { token: string }) => { calls.push(d.token); return 'sent' as const; };
    await dispatchDue(testPool, send, nextMidday());
    expect(calls).toEqual(['near-phone']);

    await testPool.query("UPDATE push_outbox SET sent_at = NULL, delivered_tokens = '{}'");
    await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
    calls.length = 0;
    await dispatchDue(testPool, send, nextMidday(30));
    expect(calls).toEqual([]);
  });
});

describe('lost pets near me', () => {
  test('a helper sees open reports nearby with what the public page shows, and not their own pets', async () => {
    await markLost();
    const list = await api().get('/api/lost/nearby').set(near.auth);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([expect.objectContaining({ pet_name: 'Rex', description: 'Κόκκινο κολάρο' })]);
    expect(list.body[0].url).toMatch(/\/l\//);
    expect(list.body[0].distance_km).toBeLessThan(2);
    expect(JSON.stringify(list.body)).not.toContain(owner.id);
    expect(JSON.stringify(list.body)).not.toContain(rex);

    await help(owner, { enabled: true, ...at(0.5) });
    expect((await api().get('/api/lost/nearby').set(owner.auth)).body).toEqual([]);
    const off = await newUser('off@example.com');
    expect((await api().get('/api/lost/nearby').set(off.auth)).body).toEqual([]);
    const away = await newUser('away@example.com');
    await help(away, { enabled: true, ...at(60) });
    expect((await api().get('/api/lost/nearby').set(away.auth)).body).toEqual([]);
  });

  test('a sighting from the app reaches the owners, and its author is thanked when the pet is found', async () => {
    const id = (await markLost()).body.id;
    const sent = await api().post(`/api/lost/${id}/sightings`).set(near.auth).send({ message: 'Στο πάρκο', ...at(0.3) });
    expect(sent.status).toBe(201);
    const report = (await api().get(`/api/pets/${rex}/lost`).set(owner.auth)).body;
    expect(report.sightings[0]).toMatchObject({ source: 'app', message: 'Στο πάρκο' });
    expect((await testPool.query("SELECT count(*)::int AS n FROM push_outbox WHERE kind = 'own_pet_alert'")).rows[0].n).toBe(1);

    await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
    const thanks = (await testPool.query("SELECT user_id, body_en FROM push_outbox WHERE kind = 'lost_pet_found'")).rows;
    expect(thanks).toEqual([{ user_id: near.id, body_en: 'Rex is back home. Thank you for helping.' }]);
    expect((await api().post(`/api/lost/${id}/sightings`).set(near.auth).send({ message: 'late' })).status).toBe(404);
  });

  test('sightings from the app are limited to 10 an hour per person, and an unknown report is refused', async () => {
    const id = (await markLost()).body.id;
    let refused = 0;
    for (let i = 0; i < 12; i++) if ((await api().post(`/api/lost/${id}/sightings`).set(near.auth).send({ message: `${i}` })).status === 429) refused += 1;
    expect(refused).toBe(2);
    expect((await api().post('/api/lost/00000000-0000-4000-8000-000000000000/sightings').set(mid.auth).send({ message: 'x' })).status).toBe(404);
  });
});

describe('locations are not kept', () => {
  test('sighting locations go after 30 days; everything about where goes 30 days after the pet is found', async () => {
    const report = (await markLost()).body;
    const token = report.url.split('/l/')[1];
    await api().post(`/l/${token}/sighting`).type('form').send({ message: 'old', lat: '37.98', lng: '23.73' });
    await api().post(`/l/${token}/sighting`).type('form').send({ message: 'new', lat: '37.98', lng: '23.73' });
    await testPool.query("UPDATE sightings SET created_at = NOW() - interval '31 days' WHERE message = 'old'");
    await purgeLostLocations(testPool);
    let rows = (await testPool.query('SELECT message, lat FROM sightings ORDER BY message')).rows;
    expect(rows).toEqual([{ message: 'new', lat: 37.98 }, { message: 'old', lat: null }]);
    expect((await testPool.query('SELECT lat FROM lost_reports')).rows[0].lat).not.toBeNull();

    await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
    await purgeLostLocations(testPool, hours(24 * 31));
    rows = (await testPool.query('SELECT lat FROM sightings')).rows;
    expect(rows.every((r) => r.lat === null)).toBe(true);
    expect((await testPool.query('SELECT lat, lng FROM lost_reports')).rows[0]).toEqual({ lat: null, lng: null });
  });
});

test('the account export includes the help setting, lost reports of owned pets and sightings the person sent', async () => {
  const id = (await markLost()).body.id;
  await api().post(`/api/lost/${id}/sightings`).set(near.auth).send({ message: 'Στο πάρκο' });
  const mine = (await api().get('/api/users/me/export').set(owner.auth)).body;
  expect(mine.pets[0].lost_reports[0].sightings[0].message).toBe('Στο πάρκο');
  const theirs = (await api().get('/api/users/me/export').set(near.auth)).body;
  expect(theirs.help_nearby).toBe(true);
  expect(theirs.sightings_sent).toEqual([expect.objectContaining({ message: 'Στο πάρκο' })]);
});
