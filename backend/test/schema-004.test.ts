import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { testPool } from './setup';

const realDir = path.join(process.cwd(), 'migrations');

async function columns(table: string): Promise<string[]> {
  const res = await testPool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
    [table]
  );
  return res.rows.map((r) => r.column_name);
}

let ownerId: string;
let petId: string;

beforeAll(async () => {
  await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

  // Bring the database to where it was before this migration, with data in the old shape.
  const before = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-before-004-'));
  for (const file of ['001_initial.sql', '002_accounts.sql', '003_email_proven.sql']) {
    fs.copyFileSync(path.join(realDir, file), path.join(before, file));
  }
  await migrate(testPool, before);

  ownerId = (await testPool.query("INSERT INTO users (email, password) VALUES ('old@example.com', 'x') RETURNING id")).rows[0].id;
  petId = (
    await testPool.query(
      "INSERT INTO pets (owner_id, name, species, photo_url) VALUES ($1, 'Rex', 'dog', 'uploads/abc123') RETURNING id",
      [ownerId]
    )
  ).rows[0].id;
  await testPool.query(
    "INSERT INTO medical_history (pet_id, date, description, attachment_url, created_by) VALUES ($1, '2026-01-01', 'X-ray', 'uploads/def456', $2)",
    [petId, ownerId]
  );

  // Stop at 004: later migrations change these tables again.
  const upTo004 = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-upto-004-'));
  for (const file of fs.readdirSync(realDir).filter((f) => f <= '004_pets_sharing.sql')) {
    fs.copyFileSync(path.join(realDir, file), path.join(upTo004, file));
  }
  await migrate(testPool, upTo004);
});

test('an existing pet gets its owner as a member with role owner', async () => {
  const rows = (await testPool.query('SELECT user_id, role FROM pet_members WHERE pet_id = $1', [petId])).rows;
  expect(rows).toEqual([{ user_id: ownerId, role: 'owner' }]);
});

test('an existing photo path becomes a files row linked from the pet', async () => {
  const row = (
    await testPool.query(
      'SELECT f.stored_name, f.pet_id FROM pets p JOIN files f ON f.id = p.photo_file_id WHERE p.id = $1',
      [petId]
    )
  ).rows[0];
  expect(row).toEqual({ stored_name: 'abc123', pet_id: petId });
});

test('an existing attachment path becomes a files row linked from the history entry', async () => {
  const row = (
    await testPool.query('SELECT f.stored_name FROM medical_history h JOIN files f ON f.id = h.attachment_file_id WHERE h.pet_id = $1', [petId])
  ).rows[0];
  expect(row.stored_name).toBe('def456');
});

test('the new species are accepted and an unknown one is refused', async () => {
  for (const species of ['rabbit', 'bird', 'rodent', 'reptile', 'fish']) {
    await testPool.query('INSERT INTO pets (name, species) VALUES ($1, $2)', [species, species]);
  }
  await expect(testPool.query("INSERT INTO pets (name, species) VALUES ('x', 'dragon')")).rejects.toThrow();
  expect((await testPool.query('SELECT species FROM pets WHERE id = $1', [petId])).rows[0].species).toBe('dog');
});

test('a microchip must be 15 digits and unique', async () => {
  await expect(testPool.query("INSERT INTO pets (name, species, microchip) VALUES ('a', 'dog', '12345')")).rejects.toThrow();
  await expect(testPool.query("INSERT INTO pets (name, species, microchip) VALUES ('a', 'dog', '12345678901234X')")).rejects.toThrow();
  await testPool.query("INSERT INTO pets (name, species, microchip) VALUES ('a', 'dog', '123456789012345')");
  await expect(testPool.query("INSERT INTO pets (name, species, microchip) VALUES ('b', 'dog', '123456789012345')")).rejects.toThrow();
});

test('the old columns are gone', async () => {
  const pets = await columns('pets');
  expect(pets).not.toContain('owner_id');
  expect(pets).not.toContain('photo_url');
  expect(pets).toEqual(expect.arrayContaining(['sex', 'colour', 'neutered', 'microchip', 'deceased_at', 'photo_file_id']));
  expect(await columns('medical_history')).not.toContain('attachment_url');
});
