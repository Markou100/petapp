import request from 'supertest';
import { createApp } from '../src/app';
import { createAdmin } from '../src/db/create-admin';
import { resetDatabase, testPool } from './setup';

beforeAll(resetDatabase);

async function register(email: string, extra: object = {}) {
  return request(createApp())
    .post('/api/auth/register')
    .send({ email, password: 'correct-horse-9', accepted_terms: true, ...extra });
}

let rexId: string;

test('an owner can register, add a pet and list it', async () => {
  const app = createApp();
  const reg = await register('a@example.com');
  expect(reg.status).toBe(201);
  const auth = { Authorization: `Bearer ${reg.body.token}` };
  const pet = await request(app).post('/api/pets').set(auth).field('name', 'Rex').field('species', 'dog');
  expect(pet.status).toBe(201);
  rexId = pet.body.id;
  const list = await request(app).get('/api/pets').set(auth);
  expect(list.body.map((p: any) => p.name)).toEqual(['Rex']);
});

test('registering with role vet or admin still creates an owner', async () => {
  for (const role of ['vet', 'admin']) {
    const res = await register(`${role}@example.com`, { role });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('owner');
  }
});

test("one owner cannot read another owner's pet", async () => {
  const reg = await register('b@example.com');
  const res = await request(createApp())
    .get(`/api/pets/${rexId}`)
    .set({ Authorization: `Bearer ${reg.body.token}` });
  expect(res.status).toBe(404);
});

test("one owner cannot read another owner's medical history", async () => {
  const login = await request(createApp())
    .post('/api/auth/login')
    .send({ email: 'b@example.com', password: 'correct-horse-9' });
  const res = await request(createApp())
    .get(`/api/medical/pets/${rexId}/history`)
    .set({ Authorization: `Bearer ${login.body.token}` });
  expect(res.status).toBe(403);
});

test('an owner can read and update their profile', async () => {
  const login = await request(createApp())
    .post('/api/auth/login')
    .send({ email: 'a@example.com', password: 'correct-horse-9' });
  const auth = { Authorization: `Bearer ${login.body.token}` };
  const put = await request(createApp()).put('/api/users/me').set(auth).send({ name: 'Maria' });
  expect(put.status).toBe(200);
  const me = await request(createApp()).get('/api/users/me').set(auth);
  expect(me.body).toMatchObject({ email: 'a@example.com', role: 'owner', name: 'Maria' });
});

test('createAdmin makes an account that can log in as admin, and is repeatable', async () => {
  await createAdmin(testPool, 'admin@example.com', 'a-long-admin-password');
  await createAdmin(testPool, 'admin@example.com', 'a-long-admin-password');
  const res = await request(createApp())
    .post('/api/auth/login')
    .send({ email: 'admin@example.com', password: 'a-long-admin-password' });
  expect(res.status).toBe(200);
  expect(res.body.user.role).toBe('admin');
  const count = await testPool.query("SELECT count(*)::int AS n FROM users WHERE email = 'admin@example.com'");
  expect(count.rows[0].n).toBe(1);
});

test('createAdmin treats the email without regard to case', async () => {
  await createAdmin(testPool, 'Boss@Example.com', 'a-long-admin-password');
  await createAdmin(testPool, 'boss@example.com', 'another-long-password');
  const rows = await testPool.query("SELECT email, role FROM users WHERE lower(email) = 'boss@example.com'");
  expect(rows.rows).toEqual([{ email: 'boss@example.com', role: 'admin' }]);
});
