import fs from 'fs';
import path from 'path';
import { dispatchDue } from '../src/push/dispatcher';
import { addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let finder: TestUser;
let owner: TestUser;
let other: TestUser;
let rex: string;

const spot = { lat: 37.97574321, lng: 23.73398765 };
const segment = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  return Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
};
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, 'JFIF\0x'), segment(0xda, 'h'), Buffer.from('PIXELS'), Buffer.from([0xff, 0xd9])]);
const post = (as: TestUser, where: { lat: number; lng: number } = spot) =>
  api().post('/api/found-posts').set(as.auth).field('lat', String(where.lat)).field('lng', String(where.lng)).attach('photo', jpeg, 'found.jpg');
const list = (as: TestUser, lat: number, lng: number) => api().get(`/api/found-posts?lat=${lat}&lng=${lng}`).set(as.auth);
const markLost = () => api().post(`/api/pets/${rex}/lost`).set(owner.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), ...spot });
const alerts = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE data ? 'found_post_id'")).rows;

beforeEach(async () => {
  await resetDatabase();
  [finder, owner, other] = await Promise.all(['finder', 'owner', 'other'].map((n) => newUser(`${n}@example.com`)));
  rex = await addPet(owner.id, 'Rex');
});

test('the exact place is never kept, so no distance or cut-off can be used to find it', async () => {
  await post(finder);
  const row = (await testPool.query('SELECT lat, lng FROM found_posts')).rows[0];
  expect(row).toEqual({ lat: 37.98, lng: 23.73 });
  // Asked from the exact spot, the distance is to the rounded point, not zero by construction.
  const here = (await list(other, spot.lat, spot.lng)).body[0];
  const there = (await list(other, 37.98, 23.73)).body[0];
  expect(there.distance_km).toBe(0);
  // The centre of the area is some hundreds of metres from the real spot.
  expect(here.distance_km).toBeLessThanOrEqual(1);
});

describe('limits', () => {
  test('three posts sent at the same moment by someone with two open cannot all get through', async () => {
    await post(finder);
    await post(finder);
    const results = await Promise.all([post(finder), post(finder), post(finder)]);
    expect(results.filter((r) => r.status === 201).length).toBe(1);
    expect((await testPool.query('SELECT count(*)::int AS n FROM found_posts WHERE closed_at IS NULL')).rows[0].n).toBe(3);
  });

  test('five a day, even when each is closed straight after', async () => {
    for (let i = 0; i < 5; i++) {
      const made = await post(finder);
      expect(made.status).toBe(201);
      await api().post(`/api/found-posts/${made.body.id}/close`).set(finder.auth);
    }
    expect((await post(finder)).status).toBe(429);
  });
});

describe('alerts to owners of missing pets', () => {
  beforeEach(async () => {
    await markLost();
    await testPool.query('DELETE FROM push_outbox');
  });

  test('an owner hears about found pets at most once every 6 hours, whoever posts', async () => {
    const first = await post(finder);
    await api().post(`/api/found-posts/${first.body.id}/close`).set(finder.auth);
    await post(finder);
    await post(other);
    expect((await alerts()).length).toBe(1);
    await testPool.query("UPDATE push_outbox SET created_at = created_at - interval '7 hours'");
    await post(other);
    expect((await alerts()).length).toBe(2);
  });

  test('an alert for a post that has since been closed is not delivered', async () => {
    await api().post('/api/devices').set(owner.auth).send({ token: 'phone', platform: 'android', locale: 'el' });
    const made = await post(finder);
    await api().post(`/api/found-posts/${made.body.id}/close`).set(finder.auth);
    const calls: string[] = [];
    await dispatchDue(testPool, async (d) => { calls.push(d.token); return 'sent'; });
    expect(calls).toEqual([]);
  });

  test('an alert for an open post is delivered', async () => {
    await api().post('/api/devices').set(owner.auth).send({ token: 'phone', platform: 'android', locale: 'el' });
    await post(finder);
    const calls: string[] = [];
    await dispatchDue(testPool, async (d) => { calls.push(d.token); return 'sent'; });
    expect(calls).toEqual(['phone']);
  });
});

describe('a public photo is served only while something still shows it', () => {
  test('a file left on disk after its post closed is not served, and is not kept by browsers', async () => {
    const made = (await post(finder)).body;
    const got = await api().get(made.photo_url);
    expect(got.status).toBe(200);
    expect(got.headers['cache-control']).toBe('no-store');
    const name = made.photo_url.split('/').pop();
    const file = path.join(process.env.UPLOADS_DIR!, 'public', name);
    const bytes = fs.readFileSync(file);
    await api().post(`/api/found-posts/${made.id}/close`).set(finder.auth);
    // As if deleting the file had failed.
    fs.writeFileSync(file, bytes);
    expect((await api().get(made.photo_url)).status).toBe(404);
  });

  test('a listing photo is still served as before', async () => {
    const { createAdmin } = await import('../src/db/create-admin');
    await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
    const admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
    const place = (await api().post('/api/admin/places').set(admin).send({ name: 'Καφέ', kind: 'cafe', pets_allowed: 'inside', water_bowl: false })).body.id;
    const url = (await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', jpeg, 'a.jpg')).body.photo_url;
    const got = await api().get(url);
    expect(got.status).toBe(200);
    expect(got.headers['cache-control']).toBe('public, max-age=3600');
  });
});

test('the author sees their own post wherever they are', async () => {
  const made = (await post(finder)).body;
  expect((await list(finder, 40.64, 22.94)).body).toEqual([]);
  expect((await api().get('/api/found-posts/mine').set(finder.auth)).body.map((p: any) => p.id)).toEqual([made.id]);
});

test('a request that is not a proper form is refused, not an error on the server', async () => {
  const res = await api().post('/api/found-posts').set(finder.auth).set('Content-Type', 'multipart/form-data').send('not a form');
  expect(res.status).toBe(400);
  const twice = await api().post('/api/found-posts').set(finder.auth).field('lat', '37.9').field('lat', '38.1').field('lng', '23.7').attach('photo', jpeg, 'x.jpg');
  expect(twice.status).toBe(400);
});

test('the day a pet joined the family cannot be before it was born', async () => {
  await api().put(`/api/pets/${rex}`).set(owner.auth).send({ date_of_birth: '2022-05-01' });
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: '2021-01-01' })).status).toBe(400);
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: '2022-07-01' })).status).toBe(200);
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ date_of_birth: '2023-01-01' })).status).toBe(400);
});

describe('reporting a found-pet post', () => {
  test('anyone signed in can report one with a reason, once; the admin sees open posts with their reports and can remove one', async () => {
    const { createAdmin } = await import('../src/db/create-admin');
    await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
    const admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
    const made = (await post(finder)).body;

    expect((await api().post(`/api/found-posts/${made.id}/report`).set(other.auth).send({ reason: '' })).status).toBe(400);
    expect((await api().post(`/api/found-posts/${made.id}/report`).set(other.auth).send({ reason: 'Δεν είναι κατοικίδιο' })).status).toBe(201);
    expect((await api().post(`/api/found-posts/${made.id}/report`).set(other.auth).send({ reason: 'ξανά' })).status).toBe(200);
    expect((await api().post('/api/found-posts/00000000-0000-4000-8000-000000000000/report').set(other.auth).send({ reason: 'x' })).status).toBe(404);

    expect((await api().get('/api/admin/found-posts').set(other.auth)).status).toBe(403);
    const list = await api().get('/api/admin/found-posts').set(admin);
    expect(list.body).toEqual([expect.objectContaining({ id: made.id, author_email: 'finder@example.com', reports: 1, reasons: ['Δεν είναι κατοικίδιο'] })]);
    expect(list.body[0].photo_url).toMatch(/^\/media\//);
    await api().delete(`/api/admin/found-posts/${made.id}`).set(admin);
    expect((await api().get('/api/admin/found-posts').set(admin)).body).toEqual([]);
  });
});
