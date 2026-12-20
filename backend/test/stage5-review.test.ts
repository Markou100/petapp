import fs from 'fs';
import path from 'path';
import { loadEnv } from '../src/config/env';
import { stripImageMetadata } from '../src/qr/metadata';
import { resetRateLimits } from '../src/middleware/rateLimit';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let coOwner: TestUser;
let rex: string;

const tokenOf = (url: string) => url.split('/v/')[1];
const segment = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  const head = Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]);
  return Buffer.concat([head, data]);
};
// A small file shaped like a JPEG: where it was taken (APP1), a comment, then the picture itself.
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  segment(0xe0, 'JFIF\0header'),
  segment(0xe1, 'Exif\0\0GPS-37.9757-HOME-ADDRESS'),
  segment(0xfe, 'taken by Maria'),
  segment(0xdb, 'quantisation-table'),
  segment(0xda, 'scan-header'),
  Buffer.from('PICTURE-BYTES', 'latin1'),
  Buffer.from([0xff, 0xd9]),
]);

async function storeFile(petId: string, name: string, bytes: Buffer, mime: string): Promise<string> {
  fs.writeFileSync(path.join(process.env.UPLOADS_DIR!, name), bytes);
  return (await testPool.query('INSERT INTO files (pet_id, stored_name, original_name, mime, size_bytes) VALUES ($1, $2, $2, $3, $4) RETURNING id', [petId, name, mime, bytes.length])).rows[0].id;
}

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await newUser('owner@example.com');
  coOwner = await newUser('coowner@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, coOwner.id, 'owner');
});

describe('the public photo', () => {
  test('is served without where and by whom it was taken, with the picture intact', async () => {
    const photo = await storeFile(rex, 'photo.jpg', jpeg, 'image/jpeg');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [photo, rex]);
    const { code } = (await api().get(`/api/pets/${rex}/collar-code`).set(owner.auth)).body;
    const res = await api().get(`/c/${code}/photo`).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const body = (res.body as Buffer).toString('latin1');
    expect(body).not.toContain('HOME-ADDRESS');
    expect(body).not.toContain('Maria');
    expect(body).toContain('quantisation-table');
    expect(body).toContain('PICTURE-BYTES');
    expect(body.startsWith('\xff\xd8')).toBe(true);
  });

  test('a PNG loses its text and location chunks; a kind that cannot be cleaned is not shown at all', () => {
    const chunk = (type: string, data: string) => {
      const body = Buffer.from(data, 'latin1');
      const length = Buffer.alloc(4);
      length.writeUInt32BE(body.length);
      return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', 'header-13-by'),
      chunk('tEXt', 'Author\0Maria'),
      chunk('eXIf', 'GPS-HOME'),
      chunk('IDAT', 'PIXELS'),
      chunk('IEND', ''),
    ]);
    const cleaned = stripImageMetadata(png, 'image/png')!.toString('latin1');
    expect(cleaned).not.toContain('Maria');
    expect(cleaned).not.toContain('GPS-HOME');
    expect(cleaned).toContain('PIXELS');
    expect(cleaned).toContain('IEND');

    expect(stripImageMetadata(Buffer.from('anything'), 'image/heic')).toBeNull();
    expect(stripImageMetadata(Buffer.from('anything'), 'image/webp')).toBeNull();
    expect(stripImageMetadata(Buffer.from('not a jpeg'), 'image/jpeg')).toBeNull();
  });
});

test('a file on the timeline is really delivered through the vet link, and stops with the link', async () => {
  const file = await storeFile(rex, 'booklet.pdf', Buffer.from('%PDF-1.4 booklet'), 'application/pdf');
  const entry = (await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'document', entry_date: '2026-01-10', title: 'Booklet' })).body;
  await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry.id, file]);
  const code = (await api().post(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
  const res = await api().get(`/v/${tokenOf(code.url)}/files/${file}`).buffer(true).parse((r, done) => {
    let text = '';
    r.on('data', (c: Buffer) => (text += c.toString()));
    r.on('end', () => done(null, text));
  });
  expect(res.status).toBe(200);
  expect(res.body).toBe('%PDF-1.4 booklet');
  expect(res.headers['content-type']).toBe('application/pdf');
  // A PDF is handed over as a download with a proper name: browsers will not show one inside
  // the locked-down frame that pictures are shown in, and a download cannot run in the site.
  expect(res.headers['content-disposition']).toBe('attachment; filename="booklet.pdf"');
  expect(res.headers['cache-control']).toBe('no-store');

  await api().delete(`/api/vet-codes/${code.id}`).set(owner.auth);
  expect((await api().get(`/v/${tokenOf(code.url)}/files/${file}`)).status).toBe(404);
});

describe('a vet link whose maker stopped being an owner', () => {
  test.each(['removed', 'demoted'])('stays dead even if they become an owner again: %s', async (how) => {
    const code = (await api().post(`/api/pets/${rex}/vet-codes`).set(coOwner.auth)).body;
    if (how === 'removed') {
      await api().delete(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth);
      await addMember(rex, coOwner.id, 'owner');
    } else {
      await api().put(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth).send({ role: 'carer' });
      await api().put(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth).send({ role: 'owner' });
    }
    expect((await api().get(`/v/${tokenOf(code.url)}`)).status).toBe(404);
    const list = (await api().get(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    expect(list[0].status).toBe('cancelled');
  });
});

describe('the phone number on the collar page', () => {
  const setPhone = (as: TestUser) => api().put(`/api/pets/${rex}/collar-code/phone`).set(as.auth).send({ phone: '6900000000' });
  const shown = async () => (await testPool.query('SELECT collar_phone FROM pets WHERE id = $1', [rex])).rows[0].collar_phone;

  test('goes when the owner who put it there is removed', async () => {
    await setPhone(coOwner);
    await api().delete(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth);
    expect(await shown()).toBeNull();
  });

  test('goes when they are made a carer', async () => {
    await setPhone(coOwner);
    await api().put(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth).send({ role: 'carer' });
    expect(await shown()).toBeNull();
  });

  test('goes when they delete their account, and stays when someone else leaves', async () => {
    await setPhone(coOwner);
    const third = await newUser('third@example.com');
    await addMember(rex, third.id, 'owner');
    await api().delete(`/api/pets/${rex}/members/${third.id}`).set(owner.auth);
    expect(await shown()).toBe('6900000000');
    await api().delete('/api/users/me').set(coOwner.auth).send({ password: 'correct-horse-9' });
    expect(await shown()).toBeNull();
  });
});

describe('the found form', () => {
  test('guessing codes through the form is limited like the pages are', async () => {
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let refused = 0;
    for (let i = 0; i < 130; i++) {
      const code = 'AAAAAAAA' + alphabet[Math.floor(i / 31) % 31] + alphabet[i % 31];
      if ((await api().post(`/c/${code}/found`).type('form').send({})).status === 429) refused += 1;
    }
    expect(refused).toBeGreaterThanOrEqual(10);
  });

  test('the location script sends a place only while the box is still ticked', async () => {
    const script = (await api().get('/c/found.js')).text;
    // The answer from the phone arrives later: it must look at the box again.
    expect(script).toMatch(/getCurrentPosition\(function\(p\)\{if\(!box\.checked\)return;/);
    // And the form waits for it, so a ticked box never sends an empty place by accident.
    expect(script).toContain('disabled');
  });

  test('HEAD requests, which link previews send, do not count as the record being opened', async () => {
    const code = (await api().post(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    await api().head(`/v/${tokenOf(code.url)}`);
    const list = (await api().get(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    expect(list[0].open_count).toBe(0);
  });
});

test('in production the public address must be https', () => {
  const production = { DATABASE_URL: 'postgresql://x/y', JWT_SECRET: 'a'.repeat(32), NODE_ENV: 'production', SMTP_URL: 'smtp://u:p@mail.example:587', MAIL_FROM: 'a@b.gr' };
  expect(() => loadEnv({ ...production, PUBLIC_URL: 'http://pets.example' })).toThrow(/PUBLIC_URL/);
  expect(loadEnv({ ...production, PUBLIC_URL: 'https://pets.example' }).publicUrl).toBe('https://pets.example');
});

test('a picture through the vet link is shown in place, locked down; the pet JSON does not say who set the phone', async () => {
  const file = await storeFile(rex, 'xray.jpg', jpeg, 'image/jpeg');
  const entry = (await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'document', entry_date: '2026-01-10', title: 'X-ray' })).body;
  await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry.id, file]);
  const code = (await api().post(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
  const res = await api().get(`/v/${tokenOf(code.url)}/files/${file}`);
  expect(res.status).toBe(200);
  expect(res.headers['content-disposition']).toBe('inline');
  expect(res.headers['content-security-policy']).toContain('sandbox');

  await api().put(`/api/pets/${rex}/collar-code/phone`).set(owner.auth).send({ phone: '6900000000' });
  const pet = (await api().get(`/api/pets/${rex}`).set(coOwner.auth)).body;
  expect(pet.collar_phone_by).toBeUndefined();
});
