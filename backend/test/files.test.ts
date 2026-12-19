import fs from 'fs';
import path from 'path';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

// test/setup.ts points uploads at a throwaway folder before the application starts.
const uploads = process.env.UPLOADS_DIR!;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(32)]);
const HEIC = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(32)]);
const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n');
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(128)]);
const TEXT = Buffer.from('just some text pretending to be a picture');

let owner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

const filesOnDisk = () => fs.readdirSync(uploads);

beforeEach(async () => {
  await resetDatabase();
  for (const f of filesOnDisk()) fs.unlinkSync(path.join(uploads, f));
  owner = await newUser('owner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
});

const uploadPhoto = (buffer: Buffer, name: string, as: TestUser = owner) =>
  api().post(`/api/pets/${rex}/photo`).set(as.auth).attach('photo', buffer, name);

test('file types are recognised by content, not by name', async () => {
  const { detectType } = await import('../src/files/storage');
  expect(detectType(PNG)).toBe('image/png');
  expect(detectType(JPEG)).toBe('image/jpeg');
  expect(detectType(WEBP)).toBe('image/webp');
  expect(detectType(HEIC)).toBe('image/heic');
  expect(detectType(PDF)).toBe('application/pdf');
  expect(detectType(EXE)).toBeNull();
  expect(detectType(TEXT)).toBeNull();
  expect(detectType(Buffer.alloc(0))).toBeNull();
});

test('uploading a real PNG as a pet photo stores it and the pet points at it', async () => {
  const res = await uploadPhoto(PNG, 'rex.png');
  expect(res.status).toBe(200);
  expect(res.body.photo_url).toMatch(/^\/api\/files\/[0-9a-f-]{36}$/);
  expect((await api().get(`/api/pets/${rex}`).set(owner.auth)).body.photo_url).toBe(res.body.photo_url);
  const names = filesOnDisk();
  expect(names.length).toBe(1);
  expect(names[0]).not.toContain('.');
  expect(names[0]).not.toContain('rex');
});

test('a member downloads it with the right type and safe headers', async () => {
  const url = (await uploadPhoto(PNG, 'rex.png')).body.photo_url;
  for (const user of [owner, carer]) {
    const res = await api().get(url).set(user.auth).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toContain('private');
    expect(Buffer.compare(res.body, PNG)).toBe(0);
  }
});

test('a stranger gets 404 and a signed-out caller 401', async () => {
  const url = (await uploadPhoto(PNG, 'rex.png')).body.photo_url;
  expect((await api().get(url).set(stranger.auth)).status).toBe(404);
  expect((await api().get(url)).status).toBe(401);
  expect((await api().get('/api/files/00000000-0000-4000-8000-000000000000').set(owner.auth)).status).toBe(404);
});

test('a removed member can no longer download it', async () => {
  const url = (await uploadPhoto(PNG, 'rex.png')).body.photo_url;
  expect((await api().get(url).set(carer.auth)).status).toBe(200);
  await api().delete(`/api/pets/${rex}/members/${carer.id}`).set(owner.auth);
  expect((await api().get(url).set(carer.auth)).status).toBe(404);
});

test('an executable named photo.jpg is refused and nothing is written to disk', async () => {
  for (const [buffer, name] of [[EXE, 'photo.jpg'], [TEXT, 'photo.png']] as const) {
    const res = await uploadPhoto(buffer, name);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('file_rejected');
  }
  expect(filesOnDisk()).toEqual([]);
  expect((await testPool.query('SELECT 1 FROM files')).rows.length).toBe(0);
});

test('a PDF is refused as a pet photo and accepted as a history attachment', async () => {
  const asPhoto = await uploadPhoto(PDF, 'scan.pdf');
  expect(asPhoto.status).toBe(400);
  expect(asPhoto.body.code).toBe('file_rejected');

  const entry = await api()
    .post(`/api/medical/pets/${rex}/history`)
    .set(owner.auth)
    .field('date', '2026-02-01')
    .field('description', 'Blood test')
    .attach('attachment', PDF, 'result.pdf');
  expect(entry.status).toBe(201);
  expect(entry.body.attachment_url).toMatch(/^\/api\/files\//);
  const got = await api().get(entry.body.attachment_url).set(carer.auth);
  expect(got.headers['content-type']).toBe('application/pdf');
});

test('a history entry without a file still works, as JSON', async () => {
  const entry = await api().post(`/api/medical/pets/${rex}/history`).set(owner.auth).send({ date: '2026-02-01', description: 'Check-up' });
  expect(entry.status).toBe(201);
  expect(entry.body.attachment_url).toBeNull();
});

test('an 11 MB image is refused as a photo with file_too_large and nothing is kept', async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(11 * 1024 * 1024)]);
  const res = await uploadPhoto(big, 'big.png');
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('file_too_large');
  expect(filesOnDisk()).toEqual([]);
});

test('a 20 MB upload is refused before it is read in full', async () => {
  const huge = Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024)]);
  const res = await api()
    .post(`/api/medical/pets/${rex}/history`)
    .set(owner.auth)
    .field('date', '2026-02-01')
    .field('description', 'Huge')
    .attach('attachment', huge, 'huge.pdf');
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('file_too_large');
  expect(filesOnDisk()).toEqual([]);
});

test('nothing is served under /uploads', async () => {
  await uploadPhoto(PNG, 'rex.png');
  const stored = filesOnDisk()[0];
  expect((await api().get(`/uploads/${stored}`)).status).toBe(404);
  expect((await api().get(`/uploads/${stored}`).set(owner.auth)).status).toBe(404);
});

test('replacing the photo deletes the old file, and removing it leaves none', async () => {
  await uploadPhoto(PNG, 'one.png');
  const first = filesOnDisk()[0];
  await uploadPhoto(JPEG, 'two.jpg');
  expect(filesOnDisk().length).toBe(1);
  expect(filesOnDisk()[0]).not.toBe(first);

  expect((await api().delete(`/api/pets/${rex}/photo`).set(owner.auth)).status).toBe(204);
  expect(filesOnDisk()).toEqual([]);
  expect((await api().get(`/api/pets/${rex}`).set(owner.auth)).body.photo_url).toBeNull();
});

test('deleting a history entry or the pet deletes their files from disk', async () => {
  await uploadPhoto(PNG, 'rex.png');
  const entry = await api()
    .post(`/api/medical/pets/${rex}/history`)
    .set(owner.auth)
    .field('date', '2026-02-01')
    .field('description', 'X-ray')
    .attach('attachment', PNG, 'xray.png');
  expect(filesOnDisk().length).toBe(2);

  await api().delete(`/api/medical/history/${entry.body.id}`).set(owner.auth);
  expect(filesOnDisk().length).toBe(1);

  await api().delete(`/api/pets/${rex}`).set(owner.auth);
  expect(filesOnDisk()).toEqual([]);
});

test('a carer or a stranger cannot upload or remove a photo', async () => {
  expect((await uploadPhoto(PNG, 'rex.png', carer)).status).toBe(403);
  expect((await uploadPhoto(PNG, 'rex.png', stranger)).status).toBe(404);
  expect((await api().delete(`/api/pets/${rex}/photo`).set(carer.auth)).status).toBe(403);
  expect(filesOnDisk()).toEqual([]);
});

test('a download name cannot break out of its header', async () => {
  const res = await uploadPhoto(PNG, 'evil"\r\nSet-Cookie: x=1.png');
  expect(res.status).toBe(200);
  const got = await api().get(res.body.photo_url).set(owner.auth);
  expect(got.headers['set-cookie']).toBeUndefined();
  expect(got.headers['content-disposition']).toMatch(/^inline; filename="[A-Za-z0-9._ -]*"$/);
});
