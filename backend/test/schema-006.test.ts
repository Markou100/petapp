import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { testPool } from './setup';

const realDir = path.join(process.cwd(), 'migrations');
let member: string;
let rex: string;

beforeAll(async () => {
  await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const before = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-before-006-'));
  for (const file of fs.readdirSync(realDir).filter((f) => f < '006')) {
    fs.copyFileSync(path.join(realDir, file), path.join(before, file));
  }
  await migrate(testPool, before);

  member = (await testPool.query("INSERT INTO users (email) VALUES ('m@example.com') RETURNING id")).rows[0].id;
  const former = (await testPool.query("INSERT INTO users (email) VALUES ('f@example.com') RETURNING id")).rows[0].id;
  rex = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Rex', 'dog') RETURNING id")).rows[0].id;
  await testPool.query("INSERT INTO pet_members (pet_id, user_id, role) VALUES ($1, $2, 'owner')", [rex, member]);
  await testPool.query(
    `INSERT INTO reminders (user_id, pet_id, title, date) VALUES
     ($1, $3, 'Buy food', '2027-01-15'), ($1, NULL, 'Dentist', '2027-01-16'), ($2, $3, 'Left over', '2027-01-17')`,
    [member, former, rex]
  );
  await migrate(testPool, realDir);
});

test('an old reminder on a pet its user shares becomes a custom reminder on that pet with its date', async () => {
  const rows = (await testPool.query('SELECT pet_id, type, title, repeat_kind, next_due_on, created_by, time_of_day FROM reminders')).rows;
  expect(rows).toEqual([
    { pet_id: rex, type: 'custom', title: 'Buy food', repeat_kind: 'none', next_due_on: '2027-01-15', created_by: member, time_of_day: '09:00:00' },
  ]);
});

test('old reminders without a pet, or for a pet the user no longer shares, are dropped', async () => {
  const titles = (await testPool.query('SELECT title FROM reminders')).rows.map((r) => r.title);
  expect(titles).not.toContain('Dentist');
  expect(titles).not.toContain('Left over');
});

test('the database refuses nonsense', async () => {
  const insert = (cols: string, values: string) =>
    testPool.query(`INSERT INTO reminders (pet_id, title, ${cols}) VALUES ($1, 'x', ${values})`, [rex]);
  await expect(insert('type', "'party'")).rejects.toThrow();
  await expect(insert('type, repeat_kind, repeat_every', "'custom', 'every_n_days', 0")).rejects.toThrow();
  await expect(insert('type, repeat_kind', "'custom', 'every_n_days'")).rejects.toThrow();
  await expect(insert('type, repeat_kind, repeat_every', "'custom', 'daily', 3")).rejects.toThrow();
  await expect(insert('type', "'food'")).rejects.toThrow();
  await expect(insert('type, food_bag_grams, food_daily_grams, food_started_on', "'custom', 2000, 100, '2027-01-01'")).rejects.toThrow();
  await expect(insert('type, remind_days_before', "'custom', 99")).rejects.toThrow();

  const entry = (await testPool.query("INSERT INTO timeline_entries (pet_id, type, entry_date, title) VALUES ($1, 'vaccination', '2026-01-01', 'Rabies') RETURNING id", [rex])).rows[0].id;
  await testPool.query("INSERT INTO reminders (pet_id, title, type, source_entry_id) VALUES ($1, 'a', 'vaccination', $2)", [rex, entry]);
  await expect(testPool.query("INSERT INTO reminders (pet_id, title, type, source_entry_id) VALUES ($1, 'b', 'vaccination', $2)", [rex, entry])).rejects.toThrow();
});
