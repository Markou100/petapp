import { dispatchDue } from '../src/push/dispatcher';
import { alertHelpers } from '../src/lost/alerts';
import { addFile, addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let near: TestUser;
let rex: string;

const spot = { lat: 37.9757, lng: 23.734 };
const KM = 1 / 111;
const at = (km: number) => ({ lat: spot.lat + km * KM, lng: spot.lng });
const help = (who: TestUser, body: object) => api().put('/api/users/me/help').set(who.auth).send(body);
const markLost = (pet: string = rex, as: TestUser = owner, where: object = spot) =>
  api().post(`/api/pets/${pet}/lost`).set(as.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), ...where });
const found = () => api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
const alerted = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE kind = 'lost_pet_nearby'")).rows.map((r) => r.user_id).sort();
const hours = (h: number) => new Date(Date.now() + h * 3600_000);
const tokenOf = (url: string) => url.split('/l/')[1];

beforeEach(async () => {
  await resetDatabase();
  [owner, near] = await Promise.all([newUser('owner@example.com'), newUser('near@example.com')]);
  rex = await addPet(owner.id, 'Rex');
  await help(near, { enabled: true, ...at(1) });
});

describe('after the pet is found', () => {
  test('the old link shows no photo, now or later', async () => {
    const photo = await addFile(rex, 'photo.png');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [photo, rex]);
    const token = tokenOf((await markLost()).body.url);
    expect((await api().get(`/l/${token}`)).text).toContain(`/l/${token}/photo`);
    await found();
    expect((await api().get(`/l/${token}`)).text).not.toContain('/photo');
    expect((await api().get(`/l/${token}/photo`)).status).toBe(404);
    expect((await api().get(`/l/${token}/poster`)).status).toBe(404);
  });
});

describe('alerting cannot be stalled', () => {
  test('many reports that are not due to widen do not keep a new one from its first alert', async () => {
    await testPool.query(
      `WITH pets_made AS (INSERT INTO pets (name, species) SELECT 'Old' || n, 'dog' FROM generate_series(1, 120) n RETURNING id)
       INSERT INTO lost_reports (pet_id, token, last_seen_at, lat, lng, alerted_km, created_at)
       SELECT id, 'tok' || row_number() OVER (), NOW(), 10, 10, 3, NOW() - interval '1 hour' FROM pets_made`
    );
    await markLost();
    expect(await alerted()).toEqual([near.id]);
  });

  test('a report made a moment after the run began does not break the run', async () => {
    await markLost();
    await testPool.query("DELETE FROM push_outbox; DELETE FROM lost_alerts; UPDATE lost_reports SET alerted_km = 0");
    await expect(alertHelpers(testPool, new Date(Date.now() - 60_000))).resolves.toBeUndefined();
    await alertHelpers(testPool);
    expect(await alerted()).toEqual([near.id]);
  });
});

describe('an alert that waited is checked again in full', () => {
  const send = (calls: string[]) => async (d: { token: string }) => { calls.push(d.token); return 'sent' as const; };
  beforeEach(async () => {
    await api().post('/api/devices').set(near.auth).send({ token: 'near-phone', platform: 'android', locale: 'el' });
    await markLost();
  });

  test('not delivered to someone who has since joined the pet', async () => {
    await addMember(rex, near.id, 'carer');
    const calls: string[] = [];
    await dispatchDue(testPool, send(calls), hours(30));
    expect(calls).toEqual([]);
  });

  test('not delivered to someone who has since moved their place far away', async () => {
    await help(near, { enabled: true, ...at(200) });
    const calls: string[] = [];
    await dispatchDue(testPool, send(calls), hours(30));
    expect(calls).toEqual([]);
  });
});

test('the place for helping and the place for nearby offers are kept apart', async () => {
  await api().put('/api/users/me/offer-reach').set(near.auth).send({ reach: 'nearby', lat: 40.64, lng: 22.94 });
  await help(near, { enabled: true, ...at(1) });
  const row = (await testPool.query('SELECT home_lat, help_lat FROM users WHERE id = $1', [near.id])).rows[0];
  expect(row.home_lat).toBe(40.64);
  expect(row.help_lat).toBeCloseTo(spot.lat + KM, 5);
  await markLost();
  expect(await alerted()).toEqual([near.id]);
});

describe('repeated broadcasts', () => {
  test('a pet can be marked missing at most 3 times in 7 days', async () => {
    for (let i = 0; i < 3; i++) {
      expect((await markLost()).status).toBe(201);
      await found();
    }
    const fourth = await markLost();
    expect(fourth.status).toBe(429);
    expect(fourth.body.code).toBe('rate_limited');
  });

  test('a helper already alerted about a pet this week is not alerted again when it is marked missing once more', async () => {
    await markLost();
    await found();
    await markLost();
    expect(await alerted()).toEqual([near.id]);
  });
});

describe('sightings', () => {
  let token: string;
  let id: string;
  beforeEach(async () => {
    const made = (await markLost()).body;
    token = tokenOf(made.url);
    id = made.id;
  });

  test('one that says nothing and shows no place is not accepted, and tells nobody', async () => {
    expect((await api().post(`/l/${token}/sighting`).type('form').send({})).status).toBe(400);
    expect((await api().post(`/l/${token}/sighting`).type('form').send({ message: '   ', lat: 'x' })).status).toBe(400);
    expect((await api().post(`/api/lost/${id}/sightings`).set(near.auth).send({})).status).toBe(400);
    expect((await testPool.query("SELECT count(*)::int AS n FROM push_outbox WHERE kind = 'own_pet_alert'")).rows[0].n).toBe(0);
    expect((await api().post(`/l/${token}/sighting`).type('form').send({ lat: '37.98', lng: '23.73' })).status).toBe(200);
  });

  test('the collar form does not get round the daily ceiling of sightings', async () => {
    const code = (await api().get(`/api/pets/${rex}/collar-code`).set(owner.auth)).body.code;
    await testPool.query("INSERT INTO sightings (lost_report_id, source, message) SELECT $1, 'link', 'x' FROM generate_series(1, 50)", [id]);
    await api().post(`/c/${code}/found`).type('form').send({ message: 'over the ceiling' });
    expect((await testPool.query('SELECT count(*)::int AS n FROM sightings')).rows[0].n).toBe(50);
  });
});

describe('what a helper can learn about where', () => {
  test('distance is worked out from the rounded spot, in whole kilometres, so it cannot be used to pin the place', async () => {
    await markLost(rex, owner, { lat: 37.97574321, lng: 23.73398765 });
    const list = (await api().get('/api/lost/nearby').set(near.auth)).body;
    // About a kilometre: an area to search, not a doorstep.
    expect(list[0].lat).toBe(37.98);
    expect(list[0].lng).toBe(23.73);
    expect(Number.isInteger(list[0].distance_km)).toBe(true);
  });

  test('the public page links to an area of about a kilometre, never the exact spot (often the owner’s home)', async () => {
    const token = tokenOf((await markLost(rex, owner, { lat: 37.97574321, lng: 23.73398765 })).body.url);
    const page = (await api().get(`/l/${token}`)).text;
    expect(page).toContain('query=37.98,23.73');
    expect(page).not.toContain('37.975');
    expect(page).not.toContain('37.976');
  });

  test('the alert does not promise what tapping it cannot show', async () => {
    await markLost();
    const row = (await testPool.query("SELECT body_en FROM push_outbox WHERE kind = 'lost_pet_nearby'")).rows[0];
    expect(row.body_en).toBe('Rex went missing near you. Open the app to see it under "Lost pets near you".');
  });
});

test('a pet marked as passed away cannot be marked missing', async () => {
  await testPool.query('UPDATE pets SET deceased_at = CURRENT_DATE WHERE id = $1', [rex]);
  expect((await markLost()).status).toBe(400);
});
