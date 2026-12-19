import fs from 'fs';
import path from 'path';
import { deleteAccount, exportAccount } from '../src/users/account';
import { addFile, addMember, addPet, api, newUser, PASSWORD, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const uploads = process.env.UPLOADS_DIR!;

let maria: TestUser;
let nikos: TestUser;
let rex: string;

beforeEach(async () => {
  await resetDatabase();
  maria = await newUser('maria@example.com');
  nikos = await newUser('nikos@example.com');
  rex = await addPet(maria.id, 'Rex');
});

const petExists = async (id: string) => (await testPool.query('SELECT 1 FROM pets WHERE id = $1', [id])).rows.length === 1;

test('deleting the only owner deletes the pet and its files, even when a carer shares it', async () => {
  await addMember(rex, nikos.id, 'carer');
  fs.writeFileSync(path.join(uploads, 'rex-photo'), 'x');
  await addFile(rex, 'rex-photo');

  const res = await api().delete('/api/users/me').set(maria.auth).send({ password: PASSWORD });
  expect(res.status).toBe(204);
  expect(await petExists(rex)).toBe(false);
  expect(fs.existsSync(path.join(uploads, 'rex-photo'))).toBe(false);
  expect((await api().get('/api/pets').set(nikos.auth)).body).toEqual([]);
});

test('deleting one of two owners keeps the pet and its files for the other', async () => {
  await addMember(rex, nikos.id, 'owner');
  fs.writeFileSync(path.join(uploads, 'rex-photo-2'), 'x');
  await addFile(rex, 'rex-photo-2');

  await deleteAccount(testPool, maria.id);

  expect(await petExists(rex)).toBe(true);
  expect(fs.existsSync(path.join(uploads, 'rex-photo-2'))).toBe(true);
  const members = (await testPool.query('SELECT user_id, role FROM pet_members WHERE pet_id = $1', [rex])).rows;
  expect(members).toEqual([{ user_id: nikos.id, role: 'owner' }]);
});

test("deleting a carer's account leaves the pet untouched", async () => {
  await addMember(rex, nikos.id, 'carer');
  await deleteAccount(testPool, nikos.id);
  expect(await petExists(rex)).toBe(true);
  expect((await api().get(`/api/pets/${rex}`).set(maria.auth)).body.members_count).toBe(1);
});

test('export holds pets I own in full, and pets shared with me by name and role only', async () => {
  const bella = await addPet(nikos.id, 'Bella');
  await addMember(bella, maria.id, 'carer');
  await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'note', '2026-02-01', 'Private note about Bella')", [bella]);

  const data = await exportAccount(testPool, maria.id);
  expect(data.pets.map((p: any) => p.name)).toEqual(['Rex']);
  expect(data.shared_with_me).toEqual([{ id: bella, name: 'Bella', role: 'carer' }]);
  expect(JSON.stringify(data)).not.toContain('Private note about Bella');
});

test('a co-owner exports the shared pet in full', async () => {
  await addMember(rex, nikos.id, 'owner');
  const data = await exportAccount(testPool, nikos.id);
  expect(data.pets.map((p: any) => p.name)).toEqual(['Rex']);
});
