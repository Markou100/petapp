import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createApp } from '../src/app';
import { createAdmin } from '../src/db/create-admin';
import { deleteAccount, exportAccount } from '../src/users/account';
import { addFile, addPet as addPetRow, newUser, PASSWORD } from './helpers';
import { resetDatabase, testPool } from './setup';

const newOwner = (email: string) => newUser(email);

function containsKey(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((v) => containsKey(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k === key || containsKey(v, key));
  }
  return false;
}

// A pet with an optional stored photo file.
async function addPet(ownerId: string, name: string, storedName?: string): Promise<string> {
  const pet = await addPetRow(ownerId, name);
  if (storedName) {
    const file = await addFile(pet, storedName);
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [file, pet]);
  }
  return pet;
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
  await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'vaccination', '2026-01-10', 'Rabies')", [rex]);
  await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'vet_visit', '2026-02-01', 'Check-up')", [rex]);
  await testPool.query("INSERT INTO reminders (pet_id, type, title, next_due_on) VALUES ($1, 'custom', 'Food', '2026-03-01')", [rex]);

  const res = await request(createApp()).get('/api/users/me/export').set(maria.auth);
  expect(res.status).toBe(200);
  expect(res.headers['content-disposition']).toContain('petapp-export.json');
  expect(res.body.user.email).toBe('maria@example.com');
  expect(res.body.user.terms_version).toBe('2026-12');
  expect(res.body.pets.map((p: any) => p.name)).toEqual(['Rex']);
  expect(res.body.pets[0].timeline.map((e: any) => e.title)).toEqual(['Check-up', 'Rabies']);
  expect(res.body.pets[0].reminders[0].title).toBe('Food');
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
  await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'vaccination', '2026-01-10', 'Rabies')", [rex]);

  const res = await request(createApp()).delete('/api/users/me').set(maria.auth).send({ password: PASSWORD });
  expect(res.status).toBe(204);
  expect((await testPool.query('SELECT 1 FROM users WHERE id = $1', [maria.id])).rows.length).toBe(0);
  expect((await testPool.query('SELECT name FROM pets')).rows).toEqual([{ name: 'Bella' }]);
  expect((await testPool.query('SELECT 1 FROM timeline_entries')).rows.length).toBe(0);
});

test('after deletion the old token is refused', async () => {
  await request(createApp()).delete('/api/users/me').set(maria.auth).send({ password: PASSWORD });
  expect((await request(createApp()).get('/api/users/me').set(maria.auth)).status).toBe(401);
});

test("deleting removes the owner's files and leaves another owner's file", async () => {
  const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-uploads-'));
  for (const f of ['mine', 'result', 'theirs']) fs.writeFileSync(path.join(uploads, f), 'x');
  const rex = await addPet(maria.id, 'Rex', 'mine');
  await addPet(nikos.id, 'Bella', 'theirs');
  const attachment = await addFile(rex, 'result');
  const entry = await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'document', '2026-02-01', 'X-ray') RETURNING id", [rex]);
  await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry.rows[0].id, attachment]);

  await deleteAccount(testPool, maria.id, uploads);

  expect(fs.existsSync(path.join(uploads, 'mine'))).toBe(false);
  expect(fs.existsSync(path.join(uploads, 'result'))).toBe(false);
  expect(fs.existsSync(path.join(uploads, 'theirs'))).toBe(true);
});

test('a stored name pointing outside the uploads folder is not deleted, and a missing file is not an error', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-uploads-'));
  const uploads = path.join(base, 'uploads');
  fs.mkdirSync(uploads);
  const outside = path.join(base, 'outside.txt');
  fs.writeFileSync(outside, 'keep me');
  await addPet(maria.id, 'Rex', '../outside.txt');
  await addPet(maria.id, 'Max', 'never-existed');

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
