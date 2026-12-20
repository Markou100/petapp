import { createAdmin } from '../src/db/create-admin';
import { api, newUser, PASSWORD, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let keeper: TestUser;
let other: TestUser;
let admin: { Authorization: string };

const details = { name: 'Pet Corner', address: 'Ermou 10', city: 'Athens', postal_code: '10563', phone: '2101234567', website: 'https://petcorner.example', hours: 'Mon-Fri 9-21', brands: ['Royal Canin', 'Acana'], lat: 37.9757, lng: 23.734 };
const register = (as: TestUser = keeper, body: object = details) => api().post('/api/shops').set(as.auth).send(body);

beforeEach(async () => {
  await resetDatabase();
  keeper = await newUser('keeper@example.com');
  other = await newUser('other@example.com');
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  const login = await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' });
  admin = { Authorization: `Bearer ${login.body.token}` };
});

describe('registering a shop', () => {
  test('it starts as pending and belongs to the person who registered it', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ...details, status: 'pending' });
    const mine = await api().get('/api/shops/mine').set(keeper.auth);
    expect(mine.body.map((s: any) => s.id)).toEqual([res.body.id]);
    expect((await api().get('/api/shops/mine').set(other.auth)).body).toEqual([]);
    expect((await api().post('/api/shops').send(details)).status).toBe(401);
  });

  test.each([
    ['no name', { ...details, name: ' ' }],
    ['a website that is not https', { ...details, website: 'javascript:alert(1)' }],
    ['brands that are not a list of text', { ...details, brands: 'Acana' }],
    ['too many brands', { ...details, brands: Array.from({ length: 101 }, (_, i) => `b${i}`) }],
    ['a latitude off the map', { ...details, lat: 120 }],
    ['a position with only one half', { ...details, lng: undefined }],
    ['a name that is not text', { ...details, name: ['x'] }],
  ])('is refused with %s', async (_label, body) => {
    expect((await register(keeper, body)).status).toBe(400);
  });

  test('status, owner and approval cannot be set by the person registering', async () => {
    const res = await register(keeper, { ...details, status: 'approved', owner_id: other.id, approved_at: '2020-01-01' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    const row = (await testPool.query('SELECT owner_id, approved_at FROM shops')).rows[0];
    expect(row.owner_id).toBe(keeper.id);
    expect(row.approved_at).toBeNull();
  });

  test('one person can have at most 5 shops waiting or approved', async () => {
    for (let i = 0; i < 5; i++) expect((await register(keeper, { ...details, name: `Shop ${i}` })).status).toBe(201);
    expect((await register(keeper, { ...details, name: 'One more' })).status).toBe(400);
  });
});

describe('who can see a shop', () => {
  test('a pending shop is seen by its keeper and an admin; to anyone else it does not exist', async () => {
    const id = (await register()).body.id;
    expect((await api().get(`/api/shops/${id}`).set(keeper.auth)).status).toBe(200);
    expect((await api().get(`/api/shops/${id}`).set(admin)).status).toBe(200);
    expect((await api().get(`/api/shops/${id}`).set(other.auth)).status).toBe(404);
  });

  test('an approved shop is seen by any signed-in person, without who keeps it', async () => {
    const id = (await register()).body.id;
    await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'approved' });
    const seen = await api().get(`/api/shops/${id}`).set(other.auth);
    expect(seen.status).toBe(200);
    expect(seen.body.name).toBe('Pet Corner');
    expect(seen.body.owner_id).toBeUndefined();
    expect(JSON.stringify(seen.body)).not.toContain(keeper.id);
    expect(JSON.stringify(seen.body)).not.toContain('keeper@example.com');
  });
});

describe('changing a shop', () => {
  test('the keeper can change its details; nobody else can', async () => {
    const id = (await register()).body.id;
    const changed = await api().put(`/api/shops/${id}`).set(keeper.auth).send({ hours: 'Every day 9-21', brands: ['Orijen'] });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ hours: 'Every day 9-21', brands: ['Orijen'], name: 'Pet Corner' });
    expect((await api().put(`/api/shops/${id}`).set(other.auth).send({ name: 'Mine now' })).status).toBe(404);
  });

  test('a keeper cannot approve their own shop or hand it to someone, whatever they send', async () => {
    const id = (await register()).body.id;
    const res = await api().put(`/api/shops/${id}`).set(keeper.auth).send({ status: 'approved', owner_id: other.id, 'status = \'approved\' --': 1, approved_by: keeper.id });
    expect(res.status).toBe(200);
    const row = (await testPool.query('SELECT status, owner_id, approved_by FROM shops WHERE id = $1', [id])).rows[0];
    expect(row).toEqual({ status: 'pending', owner_id: keeper.id, approved_by: null });
  });

  test('changing the name or address of an approved shop sends it back for approval', async () => {
    const id = (await register()).body.id;
    await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'approved' });
    expect((await api().put(`/api/shops/${id}`).set(keeper.auth).send({ hours: '24/7' })).body.status).toBe('approved');
    expect((await api().put(`/api/shops/${id}`).set(keeper.auth).send({ name: 'Totally Different' })).body.status).toBe('pending');
  });
});

describe('the admin', () => {
  test('lists shops by status and approves, rejects or suspends them; nobody else can', async () => {
    const id = (await register()).body.id;
    expect((await api().get('/api/admin/shops?status=pending').set(keeper.auth)).status).toBe(403);
    expect((await api().put(`/api/admin/shops/${id}/status`).set(keeper.auth).send({ status: 'approved' })).status).toBe(403);

    const pending = await api().get('/api/admin/shops?status=pending').set(admin);
    expect(pending.body.map((s: any) => s.id)).toEqual([id]);
    expect(pending.body[0].owner_email).toBe('keeper@example.com');

    const approved = await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'approved' });
    expect(approved.body.status).toBe('approved');
    expect((await api().get('/api/admin/shops?status=pending').set(admin)).body).toEqual([]);
    expect((await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'suspended', note: 'Reported' })).body.status).toBe('suspended');
    expect((await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'wonderful' })).status).toBe(400);
    expect((await api().get('/api/admin/shops?status=nonsense').set(admin)).status).toBe(400);
  });

  test('can give a shop to the account with a given email, and gets a clear answer when there is none', async () => {
    const id = (await register()).body.id;
    expect((await api().put(`/api/admin/shops/${id}/owner`).set(admin).send({ email: 'nobody@example.com' })).status).toBe(404);
    await testPool.query('UPDATE users SET email_verified_at = NOW()');
    const moved = await api().put(`/api/admin/shops/${id}/owner`).set(admin).send({ email: 'OTHER@example.com' });
    expect(moved.status).toBe(200);
    expect((await api().get('/api/shops/mine').set(other.auth)).body.length).toBe(1);
    expect((await api().get('/api/shops/mine').set(keeper.auth)).body).toEqual([]);
  });

  test('can register a shop for someone and approve it in one go', async () => {
    const made = await api().post('/api/shops').set(admin).send(details);
    await testPool.query('UPDATE users SET email_verified_at = NOW()');
    await api().put(`/api/admin/shops/${made.body.id}/owner`).set(admin).send({ email: 'keeper@example.com' });
    await api().put(`/api/admin/shops/${made.body.id}/status`).set(admin).send({ status: 'approved' });
    expect((await api().get('/api/shops/mine').set(keeper.auth)).body[0].status).toBe('approved');
  });
});

test('a shop outlives the account that kept it', async () => {
  const id = (await register()).body.id;
  expect((await api().delete('/api/users/me').set(keeper.auth).send({ password: PASSWORD })).status).toBe(204);
  expect((await testPool.query('SELECT owner_id FROM shops WHERE id = $1', [id])).rows).toEqual([{ owner_id: null }]);
});

test('the old catalogue is gone', async () => {
  for (const table of ['stores', 'products', 'user_favorites', 'store_integrations', 'price_history']) {
    const found = await testPool.query('SELECT to_regclass($1) AS t', [`public.${table}`]);
    expect(found.rows[0].t).toBeNull();
  }
  expect((await api().get('/api/stores').set(keeper.auth)).status).toBe(404);
});
