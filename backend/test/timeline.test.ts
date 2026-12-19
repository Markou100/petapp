import fs from 'fs';
import path from 'path';
import { todayInAthens } from '../src/http/dates';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const uploads = process.env.UPLOADS_DIR!;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n');
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(128)]);

let owner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

const filesOnDisk = () => fs.readdirSync(uploads);
const add = (body: object, as: TestUser = owner, pet: string = rex) =>
  api().post(`/api/pets/${pet}/timeline`).set(as.auth).send(body);
const list = (as: TestUser = owner, query = '') => api().get(`/api/pets/${rex}/timeline${query}`).set(as.auth);
const attach = (entry: string, buffer: Buffer, name: string, as: TestUser = owner) =>
  api().post(`/api/timeline/${entry}/files`).set(as.auth).attach('file', buffer, name);
const currentWeight = async () => {
  const w = (await testPool.query('SELECT weight_kg FROM pets WHERE id = $1', [rex])).rows[0].weight_kg;
  return w === null ? null : Number(w);
};

beforeEach(async () => {
  await resetDatabase();
  for (const f of filesOnDisk()) fs.unlinkSync(path.join(uploads, f));
  owner = await newUser('owner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
});

test('an owner adds one entry of each type and reads them newest first', async () => {
  const entries = [
    { type: 'vaccination', entry_date: '2026-01-10', title: 'Rabies', next_due_date: '2027-01-10' },
    { type: 'vet_visit', entry_date: '2026-02-01', title: 'Annual check-up', notes: 'All fine' },
    { type: 'medication', entry_date: '2026-03-05', title: 'Antibiotic', next_due_date: '2026-03-12' },
    { type: 'weight', entry_date: '2026-04-01', weight_kg: 12.4 },
    { type: 'document', entry_date: '2026-05-01', title: 'Blood test results' },
    { type: 'note', entry_date: '2026-06-01', title: 'Started new food' },
  ];
  for (const entry of entries) {
    const res = await add(entry);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject(entry);
    expect(res.body.files).toEqual([]);
  }
  const got = await list();
  expect(got.body.map((e: any) => e.type)).toEqual(['note', 'document', 'weight', 'medication', 'vet_visit', 'vaccination']);
  expect(got.body[2].weight_kg).toBe(12.4);
  expect(got.body[5].next_due_date).toBe('2027-01-10');
});

test('filtering by type, and an unknown type is refused', async () => {
  await add({ type: 'note', entry_date: '2026-01-01', title: 'A' });
  await add({ type: 'weight', entry_date: '2026-01-02', weight_kg: 10 });
  expect((await list(owner, '?type=weight')).body.map((e: any) => e.type)).toEqual(['weight']);
  expect((await list(owner, '?type=surgery')).status).toBe(400);
});

test('a weight entry needs a weight and no title; other types need a title', async () => {
  expect((await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: 9.5 })).status).toBe(201);
  expect((await add({ type: 'weight', entry_date: '2026-01-01' })).status).toBe(400);
  expect((await add({ type: 'note', entry_date: '2026-01-01' })).status).toBe(400);
  expect((await add({ type: 'note', entry_date: '2026-01-01', title: '   ' })).status).toBe(400);
});

test.each([
  ['a date in the future', { type: 'note', entry_date: '2999-01-01', title: 'x' }],
  ['an impossible date', { type: 'note', entry_date: '2026-02-31', title: 'x' }],
  ['no date', { type: 'note', title: 'x' }],
  ['a weight of 0', { type: 'weight', entry_date: '2026-01-01', weight_kg: 0 }],
  ['a weight of 900', { type: 'weight', entry_date: '2026-01-01', weight_kg: 900 }],
  ['a weight on a note', { type: 'note', entry_date: '2026-01-01', title: 'x', weight_kg: 5 }],
  ['notes of 6000 characters', { type: 'note', entry_date: '2026-01-01', title: 'x', notes: 'a'.repeat(6000) }],
  ['a title of 201 characters', { type: 'note', entry_date: '2026-01-01', title: 'a'.repeat(201) }],
  ['next due before the date', { type: 'vaccination', entry_date: '2026-03-01', title: 'x', next_due_date: '2026-02-01' }],
  ['next due on a note', { type: 'note', entry_date: '2026-01-01', title: 'x', next_due_date: '2026-06-01' }],
  ['an unknown type', { type: 'surgery', entry_date: '2026-01-01', title: 'x' }],
  ['a title that is a list', { type: 'note', entry_date: '2026-01-01', title: ['x'] }],
])('%s is refused', async (_label, body) => {
  const res = await add(body);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
  expect((await testPool.query('SELECT 1 FROM timeline_entries')).rows.length).toBe(0);
});

test("today's date in Athens is accepted", async () => {
  expect((await add({ type: 'note', entry_date: todayInAthens(), title: 'Today' })).status).toBe(201);
});

describe('who may do what', () => {
  let entry: string;
  let file: string;

  beforeEach(async () => {
    entry = (await add({ type: 'note', entry_date: '2026-01-01', title: 'Original' })).body.id;
    file = (await attach(entry, PNG, 'a.png')).body.files[0].id;
  });

  test('a carer reads but cannot add, change, delete, attach or detach', async () => {
    const read = await list(carer);
    expect(read.status).toBe(200);
    expect(read.body[0].files.length).toBe(1);
    expect((await api().get(`/api/pets/${rex}/weights`).set(carer.auth)).status).toBe(200);
    for (const call of [
      add({ type: 'note', entry_date: '2026-01-01', title: 'x' }, carer),
      api().put(`/api/timeline/${entry}`).set(carer.auth).send({ title: 'Changed' }),
      api().delete(`/api/timeline/${entry}`).set(carer.auth),
      attach(entry, PNG, 'b.png', carer),
      api().delete(`/api/timeline/${entry}/files/${file}`).set(carer.auth),
    ]) {
      expect((await call).status).toBe(403);
    }
    expect(filesOnDisk().length).toBe(1);
  });

  test('a stranger gets 404 on every route, including by entry id, and nothing changes', async () => {
    for (const call of [
      list(stranger),
      api().get(`/api/pets/${rex}/weights`).set(stranger.auth),
      add({ type: 'note', entry_date: '2026-01-01', title: 'x' }, stranger),
      api().put(`/api/timeline/${entry}`).set(stranger.auth).send({ title: 'Hacked' }),
      api().delete(`/api/timeline/${entry}`).set(stranger.auth),
      attach(entry, PNG, 'b.png', stranger),
      api().delete(`/api/timeline/${entry}/files/${file}`).set(stranger.auth),
      api().get(`/api/files/${file}`).set(stranger.auth),
    ]) {
      expect((await call).status).toBe(404);
    }
    expect((await list()).body[0].title).toBe('Original');
    expect(filesOnDisk().length).toBe(1);
  });

  test('a file of another entry or another pet cannot be detached through this entry', async () => {
    const other = (await add({ type: 'note', entry_date: '2026-01-02', title: 'Other' })).body.id;
    const res = await api().delete(`/api/timeline/${other}/files/${file}`).set(owner.auth);
    expect(res.status).toBe(404);

    // An owner of a different pet cannot reach this file through their own entry either.
    const bella = await addPet(stranger.id, 'Bella');
    const theirs = (await add({ type: 'note', entry_date: '2026-01-01', title: 'Mine' }, stranger, bella)).body.id;
    expect((await api().delete(`/api/timeline/${theirs}/files/${file}`).set(stranger.auth)).status).toBe(404);

    expect((await api().get(`/api/files/${file}`).set(owner.auth)).status).toBe(200);
    expect(filesOnDisk().length).toBe(1);
  });

  test('changing an entry keeps what was not sent, null clears notes, and the type cannot change', async () => {
    await api().put(`/api/timeline/${entry}`).set(owner.auth).send({ notes: 'Some detail' });
    const changed = await api().put(`/api/timeline/${entry}`).set(owner.auth).send({ title: 'Renamed' });
    expect(changed.body).toMatchObject({ title: 'Renamed', notes: 'Some detail', entry_date: '2026-01-01' });
    expect(changed.body.files.length).toBe(1);
    const cleared = await api().put(`/api/timeline/${entry}`).set(owner.auth).send({ notes: null });
    expect(cleared.body.notes).toBeNull();
    expect((await api().put(`/api/timeline/${entry}`).set(owner.auth).send({ title: null })).status).toBe(400);
    expect((await api().put(`/api/timeline/${entry}`).set(owner.auth).send({ type: 'weight', weight_kg: 5 })).status).toBe(400);
  });

  test('detaching removes the file from disk; deleting the entry removes the rest', async () => {
    await attach(entry, PDF, 'b.pdf');
    expect(filesOnDisk().length).toBe(2);
    expect((await api().delete(`/api/timeline/${entry}/files/${file}`).set(owner.auth)).status).toBe(204);
    expect(filesOnDisk().length).toBe(1);
    expect((await api().delete(`/api/timeline/${entry}`).set(owner.auth)).status).toBe(204);
    expect(filesOnDisk()).toEqual([]);
    expect((await testPool.query('SELECT 1 FROM files')).rows.length).toBe(0);
  });

  test('deleting the pet removes its timeline files from disk', async () => {
    await api().delete(`/api/pets/${rex}`).set(owner.auth);
    expect(filesOnDisk()).toEqual([]);
  });
});

test('files: a PNG and a PDF are accepted and read by members; an executable and an eleventh file are refused', async () => {
  const entry = (await add({ type: 'document', entry_date: '2026-01-01', title: 'Results' })).body.id;
  expect((await attach(entry, PNG, 'scan.png')).status).toBe(201);
  const withPdf = await attach(entry, PDF, 'results.pdf');
  expect(withPdf.body.files.map((f: any) => f.mime)).toEqual(['image/png', 'application/pdf']);
  expect(withPdf.body.files[1]).toMatchObject({ name: 'results.pdf' });
  const got = await api().get(withPdf.body.files[1].url).set(carer.auth);
  expect(got.headers['content-type']).toBe('application/pdf');

  const exe = await attach(entry, EXE, 'photo.jpg');
  expect(exe.status).toBe(400);
  expect(exe.body.code).toBe('file_rejected');
  expect(filesOnDisk().length).toBe(2);

  for (let i = 0; i < 8; i++) expect((await attach(entry, PNG, `p${i}.png`)).status).toBe(201);
  const eleventh = await attach(entry, PNG, 'eleventh.png');
  expect(eleventh.status).toBe(400);
  expect(eleventh.body.code).toBe('validation_failed');
  expect(filesOnDisk().length).toBe(10);
});

test('attaching to an entry that does not exist leaves nothing on disk', async () => {
  const res = await attach('00000000-0000-4000-8000-000000000000', PNG, 'a.png');
  expect(res.status).toBe(404);
  expect(filesOnDisk()).toEqual([]);
});

test("the pet's current weight follows the latest-dated weight entry through add, edit and delete", async () => {
  const march = (await add({ type: 'weight', entry_date: '2026-03-01', weight_kg: 12 })).body.id;
  expect(await currentWeight()).toBe(12);
  await add({ type: 'weight', entry_date: '2026-01-01', weight_kg: 10 });
  expect(await currentWeight()).toBe(12);
  const may = (await add({ type: 'weight', entry_date: '2026-05-01', weight_kg: 13.5 })).body.id;
  expect(await currentWeight()).toBe(13.5);
  await api().put(`/api/timeline/${may}`).set(owner.auth).send({ weight_kg: 14 });
  expect(await currentWeight()).toBe(14);
  await api().put(`/api/timeline/${may}`).set(owner.auth).send({ entry_date: '2026-02-01' });
  expect(await currentWeight()).toBe(12);
  await api().delete(`/api/timeline/${march}`).set(owner.auth);
  expect(await currentWeight()).toBe(14);
});

test('weights come back in date order whatever order they were added in', async () => {
  for (const [date, kg] of [['2026-03-01', 12], ['2026-01-01', 10], ['2026-02-01', 11]] as const) {
    await add({ type: 'weight', entry_date: date, weight_kg: kg });
  }
  const res = await api().get(`/api/pets/${rex}/weights`).set(owner.auth);
  expect(res.body.map((w: any) => [w.entry_date, w.weight_kg])).toEqual([
    ['2026-01-01', 10], ['2026-02-01', 11], ['2026-03-01', 12],
  ]);
});

test('due vaccinations still list a vaccination with a next-due date', async () => {
  await add({ type: 'vaccination', entry_date: '2025-01-10', title: 'Rabies', next_due_date: '2026-01-10' });
  await add({ type: 'vaccination', entry_date: '2025-01-10', title: 'No due date' });
  const res = await api().get('/api/reminders/due-vaccinations').set(carer.auth);
  expect(res.body.map((v: any) => [v.vaccine_name, v.pet_name, v.next_due_date])).toEqual([['Rabies', 'Rex', '2026-01-10']]);
  expect((await api().get('/api/reminders/due-vaccinations').set(stranger.auth)).body).toEqual([]);
});

test("account export carries the timeline with file addresses, and no other owner's entries", async () => {
  const entry = (await add({ type: 'note', entry_date: '2026-01-01', title: 'Mine' })).body.id;
  await attach(entry, PNG, 'a.png');
  const bella = await addPet(stranger.id, 'Bella');
  await add({ type: 'note', entry_date: '2026-01-01', title: 'Private to stranger' }, stranger, bella);

  const res = await api().get('/api/users/me/export').set(owner.auth);
  const pet = res.body.pets[0];
  expect(pet.timeline.map((e: any) => e.title)).toEqual(['Mine']);
  expect(pet.timeline[0].files[0].url).toMatch(/^\/api\/files\//);
  expect(JSON.stringify(res.body)).not.toContain('Private to stranger');
});

test('nothing answers under /api/medical', async () => {
  expect((await api().get(`/api/medical/pets/${rex}/vaccinations`).set(owner.auth)).status).toBe(404);
});
