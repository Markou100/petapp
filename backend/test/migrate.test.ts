import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { testPool } from './setup';

async function emptyDatabase() {
  await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}

async function tableExists(name: string): Promise<boolean> {
  const res = await testPool.query('SELECT to_regclass($1) AS t', [`public.${name}`]);
  return res.rows[0].t !== null;
}

function tempDirWith(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-migrations-'));
  for (const [name, sql] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), sql);
  }
  return dir;
}

test('applies all migrations to an empty database', async () => {
  await emptyDatabase();
  const applied = await migrate(testPool);
  expect(applied).toEqual(['001_initial.sql', '002_accounts.sql', '003_email_proven.sql', '004_pets_sharing.sql', '005_timeline.sql', '006_reminders.sql', '007_push.sql', '008_qr.sql', '009_shops.sql', '010_places.sql', '011_lost.sql', '012_found_posts.sql']);
  for (const t of ['users', 'pets', 'timeline_entries', 'reminders', 'notifications', 'shops']) {
    expect(await tableExists(t)).toBe(true);
  }
  for (const t of ['vet_connections', 'messages', 'appointments', 'community_posts', 'vaccinations', 'medical_history']) {
    expect(await tableExists(t)).toBe(false);
  }
});

test('running again applies nothing', async () => {
  expect(await migrate(testPool)).toEqual([]);
});

test('refuses a database from the old setup and changes nothing', async () => {
  await emptyDatabase();
  await testPool.query('CREATE TABLE users (id int)');
  await expect(migrate(testPool)).rejects.toThrow(/old setup/);
  expect(await tableExists('schema_migrations')).toBe(false);
});

test('a failing migration applies nothing from that file', async () => {
  await emptyDatabase();
  const dir = tempDirWith({
    '001_ok.sql': 'CREATE TABLE a (id int);',
    '002_bad.sql': 'CREATE TABLE b (id int); SELECT nonsense_function();',
  });
  await expect(migrate(testPool, dir)).rejects.toThrow();
  expect(await tableExists('a')).toBe(true);
  expect(await tableExists('b')).toBe(false);
  const rows = await testPool.query('SELECT filename FROM schema_migrations');
  expect(rows.rows.map((r) => r.filename)).toEqual(['001_ok.sql']);
});
