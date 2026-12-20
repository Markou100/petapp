import { createAdmin } from '../src/db/create-admin';
import { purgeFoundPosts } from '../src/lost/found-posts';
import { addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let finder: TestUser;
let owner: TestUser;
let other: TestUser;
let admin: { Authorization: string };
let rex: string;

const spot = { lat: 37.97574321, lng: 23.73398765 };
const segment = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  return Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
};
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, 'JFIF\0x'), segment(0xe1, 'Exif\0\0GPS-HOME'), segment(0xda, 'h'), Buffer.from('PIXELS'), Buffer.from([0xff, 0xd9])]);

function post(as: TestUser, fields: Record<string, string> = {}, photo: Buffer | null = jpeg) {
  let req = api().post('/api/found-posts').set(as.auth);
  for (const [key, value] of Object.entries({ lat: String(spot.lat), lng: String(spot.lng), ...fields })) req = req.field(key, value);
  return photo ? req.attach('photo', photo, 'found.jpg') : req;
}
const list = (as: TestUser, lat = spot.lat, lng = spot.lng) => api().get(`/api/found-posts?lat=${lat}&lng=${lng}`).set(as.auth);

beforeEach(async () => {
  await resetDatabase();
  [finder, owner, other] = await Promise.all(['finder', 'owner', 'other'].map((n) => newUser(`${n}@example.com`)));
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
  rex = await addPet(owner.id, 'Rex');
});

describe('posting a found pet', () => {
  test('needs a photo and a place; the answer shows the area only and a cleaned public photo', async () => {
    const res = await post(finder, { description: 'Μικρός καφέ σκύλος, χωρίς κολάρο', species: 'dog', contact: '6911111111' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ description: 'Μικρός καφέ σκύλος, χωρίς κολάρο', species: 'dog', contact: '6911111111', lat: 37.98, lng: 23.73, mine: true });
    expect(res.body.photo_url).toMatch(/^\/media\/[a-f0-9]{32}\.jpg$/);
    const photo = await api().get(res.body.photo_url).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect((photo.body as Buffer).toString('latin1')).not.toContain('GPS-HOME');
    expect((await post(finder, {}, null)).status).toBe(400);
    expect((await api().post('/api/found-posts').set(finder.auth).attach('photo', jpeg, 'x.jpg')).status).toBe(400);
    expect((await api().post('/api/found-posts').attach('photo', jpeg, 'x.jpg')).status).toBe(401);
  });

  test.each([
    ['a place off the map', { lat: '99' }],
    ['a species that is not one', { species: 'dragon' }],
    ['a description that is too long', { description: 'x'.repeat(1001) }],
  ])('is refused with %s', async (_label, fields) => {
    expect((await post(finder, fields)).status).toBe(400);
  });

  test('a file that is not a picture is refused', async () => {
    expect((await post(finder, {}, Buffer.from('<html><script>alert(1)</script></html>'))).status).toBe(400);
  });

  test('one person has at most 3 open posts', async () => {
    for (let i = 0; i < 3; i++) expect((await post(finder)).status).toBe(201);
    const fourth = await post(finder);
    expect(fourth.status).toBe(429);
  });
});

describe('who sees a found pet', () => {
  test('people within 25 km, nearest first, without who posted it or the exact place', async () => {
    const id = (await post(finder, { description: '<b>Καφέ</b>' })).body.id;
    const near = await list(other, spot.lat + 0.05, spot.lng);
    expect(near.status).toBe(200);
    expect(near.body).toEqual([expect.objectContaining({ id, description: '<b>Καφέ</b>', lat: 37.98, lng: 23.73, mine: false })]);
    expect(near.body[0].distance_km).toBeGreaterThanOrEqual(4);
    const text = JSON.stringify(near.body);
    for (const secret of [finder.id, 'finder@example.com', '37.975', '23.7339']) expect(text).not.toContain(secret);
    expect((await list(other, 40.64, 22.94)).body).toEqual([]);
    expect((await api().get('/api/found-posts').set(other.auth)).status).toBe(400);
    expect((await list(finder)).body[0].mine).toBe(true);
  });

  test('owners of a pet missing within 10 km are told at once, once, without the words on the lock screen; others are not', async () => {
    await api().post(`/api/pets/${rex}/lost`).set(owner.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), lat: spot.lat + 0.03, lng: spot.lng });
    const farPet = await addPet(other.id, 'Bella');
    await api().post(`/api/pets/${farPet}/lost`).set(other.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), lat: 40.64, lng: 22.94 });
    await testPool.query('DELETE FROM push_outbox');
    await post(finder, { description: 'private words' });
    const rows = (await testPool.query("SELECT user_id, kind, body_en, data FROM push_outbox")).rows;
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ user_id: owner.id, kind: 'own_pet_alert', body_en: 'Someone found a pet near where Rex went missing. Open the app to see the photo.' });
    expect(JSON.stringify(rows)).not.toContain('private words');
    expect(typeof rows[0].data.found_post_id).toBe('string');
  });

  test('someone who finds their own missing pet posted is not told about their own post', async () => {
    await api().post(`/api/pets/${rex}/lost`).set(owner.auth).send({ last_seen_at: new Date(Date.now() - 600_000).toISOString(), ...spot });
    await testPool.query('DELETE FROM push_outbox');
    await post(owner);
    expect((await testPool.query('SELECT 1 FROM push_outbox')).rows).toEqual([]);
  });
});

describe('closing', () => {
  test('its author closes it; nobody else can; it leaves the list and its photo stops being served', async () => {
    const made = (await post(finder)).body;
    expect((await api().post(`/api/found-posts/${made.id}/close`).set(other.auth)).status).toBe(404);
    expect((await api().post(`/api/found-posts/${made.id}/close`).set(finder.auth)).status).toBe(204);
    expect((await list(other)).body).toEqual([]);
    expect((await api().get(made.photo_url)).status).toBe(404);
    expect((await api().get('/api/found-posts/mine').set(finder.auth)).body).toEqual([]);
    expect((await post(finder)).status).toBe(201);
  });

  test('an admin can remove one; a post goes by itself after 30 days', async () => {
    const first = (await post(finder)).body;
    const second = (await post(finder)).body;
    expect((await api().delete(`/api/admin/found-posts/${first.id}`).set(finder.auth)).status).toBe(403);
    expect((await api().delete(`/api/admin/found-posts/${first.id}`).set(admin)).status).toBe(204);
    expect((await list(other)).body.map((p: any) => p.id)).toEqual([second.id]);

    await purgeFoundPosts(testPool, new Date(Date.now() + 29 * 86400_000));
    expect((await list(other)).body.length).toBe(1);
    await purgeFoundPosts(testPool, new Date(Date.now() + 31 * 86400_000));
    expect((await list(other)).body).toEqual([]);
    expect((await api().get(second.photo_url)).status).toBe(404);
  });

  test('a post goes with its author’s account', async () => {
    const made = (await post(finder)).body;
    await api().delete('/api/users/me').set(finder.auth).send({ password: 'correct-horse-9' });
    expect((await list(other)).body).toEqual([]);
    expect((await api().get(made.photo_url)).status).toBe(404);
  });
});

test('a pet can carry the day it joined the family', async () => {
  const saved = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: '2024-03-15' });
  expect(saved.status).toBe(200);
  expect(saved.body.joined_on).toBe('2024-03-15');
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: '2024-02-30' })).status).toBe(400);
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: '2999-01-01' })).status).toBe(400);
  expect((await api().put(`/api/pets/${rex}`).set(owner.auth).send({ joined_on: null })).body.joined_on).toBeNull();
});
