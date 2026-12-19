import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createApp } from '../src/app';
import { createAdmin } from '../src/db/create-admin';
import { deleteAccount, exportAccount } from '../src/users/account';
import { resetDatabase, testPool } from './setup';

const PASSWORD = 'correct-horse-9';

async function newOwner(email: string) {
  const res = await request(createApp()).post('/api/auth/register').send({ email, password: PASSWORD, accepted_terms: true });
  return { id: res.body.user.id as string, auth: { Authorization: `Bearer ${res.body.token}` } };
}

async function addPet(ownerId: string, name: string, photo?: string): Promise<string> {
  const res = await testPool.query(
    "INSERT INTO pets (owner_id, name, species, photo_url) VALUES ($1, $2, 'dog', $3) RETURNING id",
    [ownerId, name, photo || null]
  );
  return res.rows[0].id;
}

function containsKey(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((v) => containsKey(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k === key || containsKey(v, key));
  }
  return false;
}

let maria: Awaited<ReturnType<typeof newOwner>>;
let nikos: Awaited<ReturnType<typeof newOwner>>;

beforeEach(async () => {
  await resetDatabase();
  maria = await newOwner('maria@example.com');
  nikos = await newOwner('nikos@example.com');
});

test("export contains the owner's profile, pets with their records, reminders, and nothing of another owner's", async () => {
  const rex = await addPet(maria.id, 'Rex');
  await addPet(nikos.id, 'Bella');
  await testPool.query("INSERT INTO vaccinations (pet_id, vaccine_name, date_administered) VALUES ($1, 'Rabies', '2026-01-10')", [rex]);
  await testPool.query("INSERT INTO medical_history (pet_id, date, description) VALUES ($1, '2026-02-01', 'Check-up')", [rex]);
  await testPool.query("INSERT INTO reminders (user_id, pet_id, title, date) VALUES ($1, $2, 'Food', '2026-03-01')", [maria.id, rex]);

  const res = await request(createApp()).get('/api/users/me/export').set(maria.auth);
  expect(res.status).toBe(200);
  expect(res.headers['content-disposition']).toContain('petapp-export.json');
  expect(res.body.user.email).toBe('maria@example.com');
  expect(res.body.user.terms_version).toBe('2026-12');
  expect(res.body.pets.map((p: any) => p.name)).toEqual(['Rex']);
  expect(res.body.pets[0].vaccinations[0].vaccine_name).toBe('Rabies');
  expect(res.body.pets[0].medical_history[0].description).toBe('Check-up');
  expect(res.body.reminders[0].title).toBe('Food');
  expect(JSON.stringify(res.body)).not.toContain('Bella');
  expect(JSON.stringify(res.body)).not.toContain('nikos@example.com');
});

test('export never contains a password or reset data', async () => {
  const data = await exportAccount(testPool, maria.id);
  expect(containsKey(data, 'password')).toBe(false);
  expect(containsKey(data, 'code_hash')).toBe(false);
  expect(containsKey(data, 'tokens_valid_after')).toBe(false);
});

test('export requires signing in', async () => {
  expect((await request(createApp()).get('/api/users/me/export')).status).toBe(401);
});

test('delete with the wrong or a missing password answers 401 and deletes nothing', async () => {
  for (const body of [{ password: 'wrong-password' }, {}]) {
    const res = await request(createApp()).delete('/api/users/me').set(maria.auth).send(body);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('invalid_credentials');
  }
  expect((await testPool.query('SELECT 1 FROM users WHERE id = $1', [maria.id])).rows.length).toBe(1);
});

test('delete with the right password removes the user, pets and records, and nothing of others', async () => {
  const rex = await addPet(maria.id, 'Rex');
  await addPet(nikos.id, 'Bella');
  await testPool.query("INSERT INTO vaccinations (pet_id, vaccine_name, date_administered) VALUES ($1, 'Rabies', '2026-01-10')", [rex]);

  const res = await request(createApp()).delete('/api/users/me').set(maria.auth).send({ password: PASSWORD });
  expect(res.status).toBe(204);
  expect((await testPool.query('SELECT 1 FROM users WHERE id = $1', [maria.id])).rows.length).toBe(0);
  expect((await testPool.query('SELECT name FROM pets')).rows).toEqual([{ name: 'Bella' }]);
  expect((await testPool.query('SELECT 1 FROM vaccinations')).rows.length).toBe(0);
});

test('after deletion the old token is refused', async () => {
  await request(createApp()).delete('/api/users/me').set(maria.auth).send({ password: PASSWORD });
  expect((await request(createApp()).get('/api/users/me').set(maria.auth)).status).toBe(401);
});

test("deleting removes the owner's files and leaves another owner's file", async () => {
  const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-uploads-'));
  const mine = path.join(uploads, 'mine.jpg');
  const attachment = path.join(uploads, 'result.pdf');
  const theirs = path.join(uploads, 'theirs.jpg');
  for (const f of [mine, attachment, theirs]) fs.writeFileSync(f, 'x');
  const rex = await addPet(maria.id, 'Rex', mine);
  await addPet(nikos.id, 'Bella', theirs);
  await testPool.query("INSERT INTO medical_history (pet_id, date, description, attachment_url) VALUES ($1, '2026-02-01', 'X-ray', $2)", [rex, attachment]);

  await deleteAccount(testPool, maria.id, uploads);

  expect(fs.existsSync(mine)).toBe(false);
  expect(fs.existsSync(attachment)).toBe(false);
  expect(fs.existsSync(theirs)).toBe(true);
});

test('a stored path outside the uploads folder is not deleted, and a missing file is not an error', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-uploads-'));
  const uploads = path.join(base, 'uploads');
  fs.mkdirSync(uploads);
  const outside = path.join(base, 'outside.txt');
  fs.writeFileSync(outside, 'keep me');
  await addPet(maria.id, 'Rex', path.join(uploads, '..', 'outside.txt'));
  await addPet(maria.id, 'Max', path.join(uploads, 'never-existed.jpg'));

  await deleteAccount(testPool, maria.id, uploads);

  expect(fs.existsSync(outside)).toBe(true);
  expect((await testPool.query('SELECT 1 FROM users WHERE id = $1', [maria.id])).rows.length).toBe(0);
});

test('an admin cannot delete their account here', async () => {
  await createAdmin(testPool, 'admin@example.com', 'a-long-admin-password');
  const login = await request(createApp()).post('/api/auth/login').send({ email: 'admin@example.com', password: 'a-long-admin-password' });
  const res = await request(createApp())
    .delete('/api/users/me')
    .set({ Authorization: `Bearer ${login.body.token}` })
    .send({ password: 'a-long-admin-password' });
  expect(res.status).toBe(403);
  expect(res.body.code).toBe('forbidden');
});

test('a store owned by the deleted user survives with no owner', async () => {
  await testPool.query("INSERT INTO stores (owner_id, name, email, postal_code) VALUES ($1, 'Pet Corner', 'shop@example.com', '10431')", [maria.id]);
  await deleteAccount(testPool, maria.id);
  expect((await testPool.query('SELECT name, owner_id FROM stores')).rows).toEqual([{ name: 'Pet Corner', owner_id: null }]);
});

test('an account without a password is deleted by confirming its email', async () => {
  await testPool.query('UPDATE users SET password = NULL WHERE id = $1', [maria.id]);
  const wrong = await request(createApp()).delete('/api/users/me').set(maria.auth).send({ confirm_email: 'other@example.com' });
  expect(wrong.status).toBe(400);
  expect(wrong.body.code).toBe('validation_failed');
  const ok = await request(createApp()).delete('/api/users/me').set(maria.auth).send({ confirm_email: 'MARIA@example.com' });
  expect(ok.status).toBe(204);
});

test('the profile says whether the account has a password, without revealing it', async () => {
  const withPassword = await request(createApp()).get('/api/users/me').set(maria.auth);
  expect(withPassword.body.has_password).toBe(true);
  expect(withPassword.body.password).toBeUndefined();
  await testPool.query('UPDATE users SET password = NULL WHERE id = $1', [nikos.id]);
  const without = await request(createApp()).get('/api/users/me').set(nikos.auth);
  expect(without.body.has_password).toBe(false);
});
