import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { testPool } from './setup';

const realDir = path.join(process.cwd(), 'migrations');
const LONG = `Vet said the limp is from the left hind leg.\nRest for two weeks. ${'Details. '.repeat(60)}`;

let owner: string;
let rex: string;
let bella: string;
let fileId: string;

beforeAll(async () => {
  await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const before = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-before-005-'));
  for (const file of fs.readdirSync(realDir).filter((f) => f < '005')) {
    fs.copyFileSync(path.join(realDir, file), path.join(before, file));
  }
  await migrate(testPool, before);

  owner = (await testPool.query("INSERT INTO users (email) VALUES ('o@example.com') RETURNING id")).rows[0].id;
  rex = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Rex', 'dog') RETURNING id")).rows[0].id;
  bella = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Bella', 'cat') RETURNING id")).rows[0].id;
  await testPool.query(
    `INSERT INTO vaccinations (pet_id, vaccine_name, date_administered, next_due_date) VALUES
     ($1, 'Rabies', '2025-03-01', '2026-03-01'), ($1, 'DHPP', '2025-04-10', NULL), ($2, 'FVRCP', '2025-05-05', NULL)`,
    [rex, bella]
  );
  fileId = (
    await testPool.query("INSERT INTO files (pet_id, stored_name, mime, size_bytes) VALUES ($1, 'xray1', 'image/png', 10) RETURNING id", [rex])
  ).rows[0].id;
  await testPool.query(
    "INSERT INTO medical_history (pet_id, date, description, created_by, attachment_file_id) VALUES ($1, '2025-06-01', 'X-ray of the hip', $2, $3)",
    [rex, owner, fileId]
  );
  await testPool.query("INSERT INTO medical_history (pet_id, date, description) VALUES ($1, '2025-07-01', $2)", [rex, LONG]);

  await migrate(testPool, realDir);
});

const entries = async (pet: string) =>
  (await testPool.query('SELECT * FROM timeline_entries WHERE pet_id = $1 ORDER BY entry_date', [pet])).rows;

test('each vaccination becomes a vaccination entry with its name, date and next-due date', async () => {
  const rows = (await entries(rex)).filter((e) => e.type === 'vaccination');
  expect(rows.map((e) => [e.title, e.entry_date, e.next_due_date])).toEqual([
    ['Rabies', '2025-03-01', '2026-03-01'],
    ['DHPP', '2025-04-10', null],
  ]);
});

test('a history entry becomes a note with its text, and keeps its attachment and author', async () => {
  const note = (await entries(rex)).find((e) => e.title === 'X-ray of the hip');
  expect(note).toMatchObject({ type: 'note', entry_date: '2025-06-01', created_by: owner, notes: null });
  const files = (await testPool.query('SELECT file_id FROM timeline_entry_files WHERE entry_id = $1', [note.id])).rows;
  expect(files).toEqual([{ file_id: fileId }]);
});

test('a long description is kept whole in notes with a one-line title of at most 200 characters', async () => {
  const note = (await entries(rex)).find((e) => e.entry_date === '2025-07-01');
  expect(note.notes).toBe(LONG);
  expect(note.title.length).toBeLessThanOrEqual(200);
  expect(note.title).not.toContain('\n');
  expect(note.title.startsWith('Vet said the limp')).toBe(true);
});

test('entries stay with their own pet', async () => {
  expect((await entries(bella)).map((e) => e.title)).toEqual(['FVRCP']);
  expect((await entries(rex)).length).toBe(4);
});

test('the old tables are gone', async () => {
  for (const table of ['vaccinations', 'medical_history']) {
    expect((await testPool.query('SELECT to_regclass($1) AS t', [`public.${table}`])).rows[0].t).toBeNull();
  }
});

test('the database refuses an unknown type, a weight entry without a weight, and an entry without a title', async () => {
  const insert = (cols: string, values: string) =>
    testPool.query(`INSERT INTO timeline_entries (pet_id, entry_date, ${cols}) VALUES ($1, '2025-01-01', ${values})`, [rex]);
  await expect(insert('type, title', "'surgery', 'x'")).rejects.toThrow();
  await expect(insert('type', "'weight'")).rejects.toThrow();
  await expect(insert('type, weight_kg', "'weight', 0")).rejects.toThrow();
  await expect(insert('type', "'note'")).rejects.toThrow();
  await insert('type, weight_kg', "'weight', 12.5");
  await insert('type, title', "'note', 'ok'");
});
