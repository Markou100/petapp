import { createAdmin } from '../src/db/create-admin';
import { stripImageMetadata } from '../src/qr/metadata';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let admin: { Authorization: string };
let maria: TestUser;
let keeper: TestUser;
const here = { lat: 37.9757, lng: 23.734 };

const segment = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  return Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
};
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

beforeEach(async () => {
  await resetDatabase();
  [maria, keeper] = await Promise.all([newUser('maria@example.com'), newUser('keeper@example.com')]);
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
});

async function approvedShop(): Promise<{ id: string; code: string }> {
  const id = (await api().post('/api/shops').set(keeper.auth).send({ name: 'Pet Corner', ...here })).body.id;
  await api().put(`/api/admin/shops/${id}/status`).set(admin).send({ status: 'approved' });
  return { id, code: (await api().get(`/api/listings/shop/${id}/sticker`).set(admin)).body.code };
}

describe('points at a shop', () => {
  test('a keeper earns nothing by scanning their own shop', async () => {
    const shop = await approvedShop();
    const res = await api().post('/api/checkins').set(keeper.auth).send({ code: shop.code, ...here });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('own_listing');
    expect((await api().get('/api/users/me/points').set(keeper.auth)).body.total).toBe(0);
    expect((await api().post('/api/checkins').set(maria.auth).send({ code: shop.code, ...here })).body.awarded).toBe(true);
  });

  test('moving an approved shop on the map sends it back for approval', async () => {
    const shop = await approvedShop();
    const moved = await api().put(`/api/shops/${shop.id}`).set(keeper.auth).send({ lat: 40.64, lng: 22.94 });
    expect(moved.body.status).toBe('pending');
    const same = await api().put(`/api/shops/${shop.id}`).set(admin).send({ lat: 40.64, lng: 22.94, hours: '9-21' });
    expect(same.body.status).toBe('pending');
  });
});

describe('cleaning a photo', () => {
  const clean = (bytes: Buffer, mime = 'image/jpeg') => stripImageMetadata(bytes, mime)?.toString('latin1') ?? null;

  test('nothing after the end of a JPEG is kept', () => {
    const picture = Buffer.concat([SOI, segment(0xe0, 'JFIF\0x'), segment(0xdb, 'table'), segment(0xda, 'head'), Buffer.from('PIXELS'), EOI]);
    const withTail = Buffer.concat([picture, Buffer.from('<html><script>alert(1)</script></html>PK\x03\x04zip')]);
    const out = clean(withTail)!;
    expect(out).toContain('PIXELS');
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('PK\x03\x04');
    expect(out.endsWith('\xff\xd9')).toBe(true);
  });

  test('location data hidden between the scans of a progressive JPEG is removed too', () => {
    const progressive = Buffer.concat([
      SOI, segment(0xe0, 'JFIF\0x'), segment(0xda, 'scan1'), Buffer.from('AAA\xff\x00BBB', 'latin1'),
      segment(0xe1, 'Exif\0\0GPS-HOME'), segment(0xfe, 'by Maria'), segment(0xc4, 'huffman'),
      segment(0xda, 'scan2'), Buffer.from('CCC\xff\xd0DDD', 'latin1'), EOI,
    ]);
    const out = clean(progressive)!;
    expect(out).not.toContain('GPS-HOME');
    expect(out).not.toContain('Maria');
    for (const kept of ['AAA\xff\x00BBB', 'huffman', 'CCC\xff\xd0DDD']) expect(out).toContain(kept);
  });

  test('a JPEG with no end is refused', () => {
    expect(clean(Buffer.concat([SOI, segment(0xe0, 'JFIF\0x'), segment(0xda, 'head'), Buffer.from('PIXELS-with-no-end')]))).toBeNull();
  });

  test('a PNG keeps only the chunks a picture needs, and nothing after its end', () => {
    const chunk = (type: string, data: string) => {
      const body = Buffer.from(data, 'latin1');
      const length = Buffer.alloc(4);
      length.writeUInt32BE(body.length);
      return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', 'header-13-by'), chunk('gAMA', 'gamm'), chunk('prVt', 'SECRET-PRIVATE-CHUNK'), chunk('iCCP', 'PROFILE-WITH-NAME'),
      chunk('IDAT', 'PIXELS'), chunk('IEND', ''), Buffer.from('<script>trailing</script>'),
    ]);
    const out = clean(png, 'image/png')!;
    expect(out).toContain('PIXELS');
    expect(out).toContain('gAMA');
    for (const gone of ['SECRET-PRIVATE-CHUNK', 'PROFILE-WITH-NAME', 'trailing']) expect(out).not.toContain(gone);
  });

  test('a PNG that does not begin with its header chunk, or has no picture data, is refused', () => {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chunk = (type: string, data: string) => {
      const body = Buffer.from(data, 'latin1');
      const length = Buffer.alloc(4);
      length.writeUInt32BE(body.length);
      return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
    };
    expect(clean(Buffer.concat([sig, chunk('IDAT', 'x'), chunk('IEND', '')]), 'image/png')).toBeNull();
    expect(clean(Buffer.concat([sig, chunk('IHDR', 'header-13-by'), chunk('IEND', '')]), 'image/png')).toBeNull();
  });
});

describe('uploading a photo', () => {
  const jpeg = Buffer.concat([SOI, segment(0xe0, 'JFIF\0x'), segment(0xda, 'head'), Buffer.from('PIXELS'), EOI]);

  test('someone with no right to the listing is turned away before their file is read', async () => {
    const place = (await api().post('/api/admin/places').set(admin).send({ name: 'Καφέ', kind: 'cafe', pets_allowed: 'inside', water_bowl: false })).body.id;
    // A body far over the limit: if it were read first, the answer would be "too large".
    const huge = Buffer.concat([jpeg, Buffer.alloc(6 * 1024 * 1024)]);
    const res = await api().post(`/api/listings/place/${place}/photo`).set(maria.auth).attach('photo', huge, 'x.jpg');
    expect(res.status).toBe(404);
  });

  test('a photo over 5 MB is refused as too large, not buffered whole', async () => {
    const place = (await api().post('/api/admin/places').set(admin).send({ name: 'Καφέ', kind: 'cafe', pets_allowed: 'inside', water_bowl: false })).body.id;
    const res = await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', Buffer.concat([jpeg, Buffer.alloc(6 * 1024 * 1024)]), 'x.jpg');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('file_too_large');
  });
});

describe('who may publish a photo', () => {
  const jpeg = Buffer.concat([SOI, segment(0xe0, 'JFIF\0x'), segment(0xda, 'head'), Buffer.from('PIXELS'), EOI]);

  test('a shop that is not approved cannot publish one', async () => {
    const pending = (await api().post('/api/shops').set(keeper.auth).send({ name: 'Pending' })).body.id;
    expect((await api().post(`/api/listings/shop/${pending}/photo`).set(keeper.auth).attach('photo', jpeg, 'a.jpg')).status).toBe(404);
    expect((await api().post(`/api/listings/shop/${pending}/photo`).set(admin).attach('photo', jpeg, 'a.jpg')).status).toBe(200);
  });

  test('an admin can take a photo down; the file stops being served; a keeper cannot', async () => {
    const shop = await approvedShop();
    const url = (await api().post(`/api/listings/shop/${shop.id}/photo`).set(keeper.auth).attach('photo', jpeg, 'a.jpg')).body.photo_url;
    expect((await api().get(url)).status).toBe(200);
    expect((await api().delete(`/api/listings/shop/${shop.id}/photo`).set(keeper.auth)).status).toBe(403);
    expect((await api().delete(`/api/listings/shop/${shop.id}/photo`).set(admin)).status).toBe(204);
    expect((await api().get(url)).status).toBe(404);
    expect((await api().get('/api/map').set(maria.auth)).body[0].photo_url).toBeNull();
  });

  test('a photo is not kept for a year by browsers, so one taken down goes away', async () => {
    const shop = await approvedShop();
    const url = (await api().post(`/api/listings/shop/${shop.id}/photo`).set(keeper.auth).attach('photo', jpeg, 'a.jpg')).body.photo_url;
    expect((await api().get(url)).headers['cache-control']).toBe('public, max-age=3600');
  });

  test('an APP2 block is kept only when it is a colour profile', () => {
    const file = Buffer.concat([SOI, segment(0xe2, 'ICC_PROFILE\0colour'), segment(0xe2, 'MPF\0index-of-hidden-pictures'), segment(0xda, 'h'), Buffer.from('PIX'), EOI]);
    const out = stripImageMetadata(file, 'image/jpeg')!.toString('latin1');
    expect(out).toContain('ICC_PROFILE');
    expect(out).not.toContain('hidden-pictures');
  });
});
