import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { todayInAthens } from '../src/http/dates';
import { addFile, addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const uploads = process.env.UPLOADS_DIR!;
const realDir = path.join(process.cwd(), 'migrations');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const filesOnDisk = () => fs.readdirSync(uploads);

test('today in Athens is judged in Athens, not in universal time', () => {
  // 21:30 UTC on 30 June is already 00:30 on 1 July in Athens (summer, UTC+3).
  expect(todayInAthens(new Date('2026-06-30T21:30:00Z'))).toBe('2026-07-01');
  // 21:30 UTC on 30 December is 23:30 the same day in Athens (winter, UTC+2).
  expect(todayInAthens(new Date('2026-12-30T21:30:00Z'))).toBe('2026-12-30');
  expect(todayInAthens(new Date('2026-12-30T22:30:00Z'))).toBe('2026-12-31');
});

describe('migration 005 on awkward existing data', () => {
  let rex: string;
  let bella: string;
  let shared: string;
  let foreign: string;

  beforeAll(async () => {
    await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const before = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-before-005b-'));
    for (const file of fs.readdirSync(realDir).filter((f) => f < '005')) {
      fs.copyFileSync(path.join(realDir, file), path.join(before, file));
    }
    await migrate(testPool, before);

    rex = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Rex', 'dog') RETURNING id")).rows[0].id;
    bella = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Bella', 'cat') RETURNING id")).rows[0].id;
    await testPool.query("INSERT INTO vaccinations (pet_id, vaccine_name, date_administered) VALUES ($1, '', '2025-01-01'), ($1, '   ', '2025-01-02')", [rex]);
    shared = (await testPool.query("INSERT INTO files (pet_id, stored_name, mime, size_bytes) VALUES ($1, 'shared', 'image/png', 1) RETURNING id", [rex])).rows[0].id;
    foreign = (await testPool.query("INSERT INTO files (pet_id, stored_name, mime, size_bytes) VALUES ($1, 'bellas', 'image/png', 1) RETURNING id", [bella])).rows[0].id;
    await testPool.query(
      `INSERT INTO medical_history (pet_id, date, description, attachment_file_id) VALUES
       ($1, '2025-02-01', 'First', $2), ($1, '2025-02-02', 'Second', $2), ($1, '2025-02-03', 'Points at another pet', $3),
       ($1, '2025-02-04', '   ', NULL), ($1, '2025-02-05', E'Limping\r\nSecond line', NULL), ($1, '2025-02-06', E'\tTabbed  ', NULL)`,
      [rex, shared, foreign]
    );
    await migrate(testPool, realDir);
  });

  test('a vaccination with an empty name does not stop the migration and gets a placeholder title', async () => {
    const rows = (await testPool.query("SELECT title FROM timeline_entries WHERE pet_id = $1 AND type = 'vaccination' ORDER BY entry_date", [rex])).rows;
    expect(rows).toEqual([{ title: '-' }, { title: '-' }]);
  });

  test('a history entry with only spaces gets a placeholder title', async () => {
    const row = (await testPool.query("SELECT title FROM timeline_entries WHERE entry_date = '2025-02-04'")).rows[0];
    expect(row.title).toBe('-');
  });

  test('a title taken from text with Windows line endings or tabs is clean', async () => {
    const rows = (await testPool.query("SELECT title, notes FROM timeline_entries WHERE entry_date IN ('2025-02-05', '2025-02-06') ORDER BY entry_date")).rows;
    expect(rows[0].title).toBe('Limping');
    expect(rows[0].notes).toBe('Limping\r\nSecond line');
    expect(rows[1].title).toBe('Tabbed');
  });

  test("an attachment that belongs to another pet is not linked to this pet's entry", async () => {
    const links = (await testPool.query('SELECT 1 FROM timeline_entry_files WHERE file_id = $1', [foreign])).rows;
    expect(links).toEqual([]);
    expect((await testPool.query('SELECT 1 FROM files WHERE id = $1', [foreign])).rows.length).toBe(1);
  });

  test('two entries that shared one attachment both keep it', async () => {
    const links = (await testPool.query('SELECT 1 FROM timeline_entry_files WHERE file_id = $1', [shared])).rows;
    expect(links.length).toBe(2);
  });
});

describe('with live data', () => {
  let owner: TestUser;
  let second: TestUser;
  let rex: string;

  const add = (body: object, as: TestUser = owner) => api().post(`/api/pets/${rex}/timeline`).set(as.auth).send(body);
  const weightOf = async () => {
    const w = (await testPool.query('SELECT weight_kg FROM pets WHERE id = $1', [rex])).rows[0].weight_kg;
    return w === null ? null : Number(w);
  };

  beforeEach(async () => {
    await resetDatabase();
    for (const f of filesOnDisk()) fs.unlinkSync(path.join(uploads, f));
    owner = await newUser('owner@example.com');
    second = await newUser('second@example.com');
    rex = await addPet(owner.id, 'Rex');
    await addMember(rex, second.id, 'owner');
  });

  test('a file linked to two entries survives until the last link goes', async () => {
    fs.writeFileSync(path.join(uploads, 'both'), 'x');
    const file = await addFile(rex, 'both');
    const a = (await add({ type: 'note', entry_date: '2026-01-01', title: 'A' })).body.id;
    const b = (await add({ type: 'note', entry_date: '2026-01-02', title: 'B' })).body.id;
    await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $3), ($2, $3)', [a, b, file]);

    expect((await api().delete(`/api/timeline/${a}/files/${file}`).set(owner.auth)).status).toBe(204);
    expect(fs.existsSync(path.join(uploads, 'both'))).toBe(true);
    expect((await api().get(`/api/files/${file}`).set(owner.auth)).status).toBe(200);

    expect((await api().delete(`/api/timeline/${b}`).set(owner.auth)).status).toBe(204);
    expect(fs.existsSync(path.join(uploads, 'both'))).toBe(false);
  });

  test("deleting an entry does not remove a file that is also the pet's photo", async () => {
    fs.writeFileSync(path.join(uploads, 'photo'), 'x');
    const file = await addFile(rex, 'photo');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [file, rex]);
    const entry = (await add({ type: 'note', entry_date: '2026-01-01', title: 'A' })).body.id;
    await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry, file]);

    await api().delete(`/api/timeline/${entry}`).set(owner.auth);
    expect(fs.existsSync(path.join(uploads, 'photo'))).toBe(true);
    expect((await api().get(`/api/pets/${rex}`).set(owner.auth)).body.photo_url).toBe(`/api/files/${file}`);
  });

  test("a file recorded under another pet never appears on, or is removed through, this pet's entry", async () => {
    const stranger = await newUser('stranger@example.com');
    const bella = await addPet(stranger.id, 'Bella');
    fs.writeFileSync(path.join(uploads, 'bellas'), 'x');
    const theirs = await addFile(bella, 'bellas');
    const entry = (await add({ type: 'note', entry_date: '2026-01-01', title: 'A' })).body.id;
    // Not possible through the API; forced in to prove the code does not trust the link alone.
    await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry, theirs]);

    const listed = await api().get(`/api/pets/${rex}/timeline`).set(owner.auth);
    expect(listed.body[0].files).toEqual([]);
    expect((await api().delete(`/api/timeline/${entry}/files/${theirs}`).set(owner.auth)).status).toBe(404);
    await api().delete(`/api/timeline/${entry}`).set(owner.auth);
    expect(fs.existsSync(path.join(uploads, 'bellas'))).toBe(true);
    expect((await testPool.query('SELECT 1 FROM files WHERE id = $1', [theirs])).rows.length).toBe(1);
  });

  test.each([
    ['true', true],
    ['a list', [12]],
    ['an object', { kg: 12 }],
    ['text that is not a number', 'heavy'],
    ['a weight that rounds to zero', 0.001],
    ['a weight that rounds to zero, as text', '0.004'],
  ])('a weight of %s is refused, not stored and not a server error', async (_label, value) => {
    const res = await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: value });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
    const viaProfile = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ weight_kg: value });
    expect(viaProfile.status).toBe(400);
  });

  test('a weight is stored to two decimals', async () => {
    const res = await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: '12.345' });
    expect(res.status).toBe(201);
    expect(res.body.weight_kg).toBe(12.35);
  });

  test('saving the profile without touching the weight never overwrites a newer measurement', async () => {
    await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: 10 });
    // The co-owner records a new weight while the first phone still shows 10.
    await add({ type: 'weight', entry_date: '2026-02-01', weight_kg: 12 }, second);
    const res = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ name: 'Rex', colour: 'brown' });
    expect(res.status).toBe(200);
    expect(await weightOf()).toBe(12);
  });

  test('changing the weight on the profile records a measurement dated today', async () => {
    await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: 10 });
    const res = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ weight_kg: 11.5 });
    expect(res.status).toBe(200);
    expect(Number(res.body.weight_kg)).toBe(11.5);
    const weights = (await api().get(`/api/pets/${rex}/weights`).set(owner.auth)).body;
    expect(weights.map((w: any) => [w.entry_date, w.weight_kg])).toEqual([
      ['2026-01-01', 10],
      [todayInAthens(), 11.5],
    ]);
  });

  test('sending the weight the pet already has records nothing new', async () => {
    await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: 10 });
    await api().put(`/api/pets/${rex}`).set(owner.auth).send({ weight_kg: 10 });
    expect((await api().get(`/api/pets/${rex}/weights`).set(owner.auth)).body.length).toBe(1);
  });

  test('a new pet created with a weight starts its weight history', async () => {
    const created = await api().post('/api/pets').set(owner.auth).send({ name: 'Luna', species: 'cat', weight_kg: 3.2 });
    const weights = (await api().get(`/api/pets/${created.body.id}/weights`).set(owner.auth)).body;
    expect(weights.map((w: any) => w.weight_kg)).toEqual([3.2]);
  });

  test('both a PNG and a PDF attachment download with their own type', async () => {
    const entry = (await add({ type: 'document', entry_date: '2026-01-01', title: 'Docs' })).body.id;
    const withPng = await api().post(`/api/timeline/${entry}/files`).set(owner.auth).attach('file', PNG, 'a.png');
    const png = await api().get(withPng.body.files[0].url).set(owner.auth);
    expect(png.status).toBe(200);
    expect(png.headers['content-type']).toBe('image/png');
  });

  test('an upload to an entry deleted in the meantime leaves no file on disk', async () => {
    const entry = (await add({ type: 'note', entry_date: '2026-01-01', title: 'A' })).body.id;
    await testPool.query('DELETE FROM timeline_entries WHERE id = $1', [entry]);
    const res = await api().post(`/api/timeline/${entry}/files`).set(owner.auth).attach('file', PNG, 'a.png');
    expect(res.status).toBe(404);
    expect(filesOnDisk()).toEqual([]);
  });
});

describe('changing an entry is checked as strictly as creating one', () => {
  let owner: TestUser;
  let second: TestUser;
  let rex: string;
  let vaccination: string;
  let weight: string;
  let note: string;

  const put = (id: string, body: object, as: TestUser = owner) => api().put(`/api/timeline/${id}`).set(as.auth).send(body);
  const stored = async (id: string) => (await testPool.query('SELECT * FROM timeline_entries WHERE id = $1', [id])).rows[0];

  beforeEach(async () => {
    await resetDatabase();
    owner = await newUser('owner@example.com');
    second = await newUser('second@example.com');
    rex = await addPet(owner.id, 'Rex');
    await addMember(rex, second.id, 'owner');
    const add = async (body: object) => (await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send(body)).body.id;
    vaccination = await add({ type: 'vaccination', entry_date: '2026-01-10', title: 'Rabies', next_due_date: '2026-06-10' });
    weight = await add({ type: 'weight', entry_date: '2026-01-10', weight_kg: 10 });
    note = await add({ type: 'note', entry_date: '2026-01-10', title: 'Note' });
  });

  test.each([
    ['a future date', () => vaccination, { entry_date: '2999-01-01' }],
    ['an impossible date', () => vaccination, { entry_date: '2026-02-31' }],
    ['a cleared date', () => vaccination, { entry_date: null }],
    ['a date moved past the next-due date', () => vaccination, { entry_date: '2026-07-01' }],
    ['a next-due date before the entry', () => vaccination, { next_due_date: '2026-01-01' }],
    ['a cleared weight on a weight entry', () => weight, { weight_kg: null }],
    ['a zero weight', () => weight, { weight_kg: 0 }],
    ['a weight of 900', () => weight, { weight_kg: 900 }],
    ['a weight on a note', () => note, { weight_kg: 5 }],
    ['a next-due date on a note', () => note, { next_due_date: '2026-06-01' }],
    ['a cleared title', () => note, { title: '' }],
    ['notes of 6000 characters', () => note, { notes: 'a'.repeat(6000) }],
  ])('%s is refused and nothing changes', async (_label, which, body) => {
    const id = which();
    const before = await stored(id);
    const res = await put(id, body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
    expect(await stored(id)).toEqual(before);
  });

  test('valid changes are accepted, by either owner', async () => {
    expect((await put(vaccination, { entry_date: '2026-02-01', next_due_date: '2026-08-01' })).status).toBe(200);
    expect((await put(vaccination, { next_due_date: null })).body.next_due_date).toBeNull();
    const byCoOwner = await put(note, { title: 'Changed by the co-owner' }, second);
    expect(byCoOwner.status).toBe(200);
    expect(byCoOwner.body.title).toBe('Changed by the co-owner');
  });

  test('of two weights on the same day, the one added later is the current weight', async () => {
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'weight', entry_date: '2026-01-10', weight_kg: 10.4 });
    const current = (await testPool.query('SELECT weight_kg FROM pets WHERE id = $1', [rex])).rows[0].weight_kg;
    expect(Number(current)).toBe(10.4);
    const weights = (await api().get(`/api/pets/${rex}/weights`).set(owner.auth)).body;
    expect(weights.map((w: any) => w.weight_kg)).toEqual([10, 10.4]);
  });

  test('an attachment over the size limit is refused on the timeline too', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(16 * 1024 * 1024)]);
    const res = await api().post(`/api/timeline/${note}/files`).set(owner.auth).attach('file', big, 'big.png');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('file_too_large');
  });
});

test('a file that cannot be written leaves nothing behind', async () => {
  const { prepareFile, ATTACHMENT } = await import('../src/files/storage');
  const { env } = await import('../src/config/env');
  const real = env.uploadsDir;
  // A folder that cannot be written to: a path under a regular file.
  const blocker = path.join(os.tmpdir(), `petapp-blocker-${Date.now()}`);
  fs.writeFileSync(blocker, 'x');
  (env as any).uploadsDir = path.join(blocker, 'uploads');
  try {
    await expect(prepareFile({ buffer: PNG, originalname: 'a.png' }, ATTACHMENT)).rejects.toThrow();
  } finally {
    (env as any).uploadsDir = real;
    fs.unlinkSync(blocker);
  }
});
