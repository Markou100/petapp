import fs from 'fs';
import path from 'path';
import { createAdmin } from '../src/db/create-admin';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let admin: { Authorization: string };
let maria: TestUser;
let keeper: TestUser;

const cafe = { name: 'Καφέ Πλατεία', kind: 'cafe', address: 'Πλατεία 1', city: 'Athens', hours: '8-24', lat: 37.9757, lng: 23.734, pets_allowed: 'inside', water_bowl: true, size_limit: 'Έως 20 κιλά' };
const addPlace = (body: object = cafe, as: Record<string, string> = admin) => api().post('/api/admin/places').set(as).send(body);

const segment = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  return Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
};
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, 'JFIF\0header'), segment(0xe1, 'Exif\0\0GPS-HOME'), segment(0xdb, 'table'), segment(0xda, 'scan'), Buffer.from('PICTURE'), Buffer.from([0xff, 0xd9])]);

async function approvedShop(): Promise<string> {
  const made = await api().post('/api/shops').set(keeper.auth).send({ name: 'Pet Corner', city: 'Athens', lat: 37.98, lng: 23.73 });
  await api().put(`/api/admin/shops/${made.body.id}/status`).set(admin).send({ status: 'approved' });
  return made.body.id;
}

beforeEach(async () => {
  await resetDatabase();
  [maria, keeper] = await Promise.all([newUser('maria@example.com'), newUser('keeper@example.com')]);
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };
});

describe('places', () => {
  test('only an admin adds, lists or changes a place', async () => {
    const made = await addPlace();
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ ...cafe, hidden: false });
    expect((await addPlace(cafe, maria.auth)).status).toBe(403);
    expect((await api().get('/api/admin/places').set(maria.auth)).status).toBe(403);
    expect((await api().put(`/api/admin/places/${made.body.id}`).set(keeper.auth).send({ name: 'Mine' })).status).toBe(403);
    const changed = await api().put(`/api/admin/places/${made.body.id}`).set(admin).send({ water_bowl: false, pets_allowed: 'outside' });
    expect(changed.body).toMatchObject({ name: 'Καφέ Πλατεία', water_bowl: false, pets_allowed: 'outside' });
    expect((await api().get('/api/admin/places').set(admin)).body.length).toBe(1);
  });

  test.each([
    ['no name', { ...cafe, name: '' }],
    ['an unknown kind', { ...cafe, kind: 'spaceship' }],
    ['an unknown pets rule', { ...cafe, pets_allowed: 'sometimes' }],
    ['a water bowl that is not yes or no', { ...cafe, water_bowl: 'yes' }],
    ['half a position', { ...cafe, lng: undefined }],
    ['a website that is not https', { ...cafe, website: 'http://x.example' }],
  ])('is refused with %s', async (_label, body) => {
    expect((await addPlace(body)).status).toBe(400);
  });
});

describe('the map', () => {
  test('shows places and approved shops, and leaves out hidden places and shops that are not approved', async () => {
    const place = (await addPlace()).body.id;
    const hidden = (await addPlace({ ...cafe, name: 'Hidden Bar', kind: 'bar' })).body.id;
    await api().put(`/api/admin/places/${hidden}/hidden`).set(admin).send({ hidden: true });
    const shop = await approvedShop();
    await api().post('/api/shops').set(keeper.auth).send({ name: 'Pending Shop' });

    const map = await api().get('/api/map').set(maria.auth);
    expect(map.status).toBe(200);
    expect(map.body.map((l: any) => `${l.type}:${l.name}`).sort()).toEqual(['place:Καφέ Πλατεία', 'shop:Pet Corner']);
    const seenPlace = map.body.find((l: any) => l.id === place);
    expect(seenPlace).toMatchObject({ type: 'place', kind: 'cafe', pets_allowed: 'inside', water_bowl: true, size_limit: 'Έως 20 κιλά', lat: 37.9757, visited: false });
    const text = JSON.stringify(map.body);
    expect(text).not.toContain(keeper.id);
    expect(text).not.toContain('keeper@example.com');
    expect(map.body.find((l: any) => l.id === shop).owner_id).toBeUndefined();
    expect((await api().get('/api/map')).status).toBe(401);
  });
});

describe('stickers', () => {
  test('each listing has one code; an admin can see it, print it and replace it', async () => {
    const place = (await addPlace()).body.id;
    const first = await api().get(`/api/listings/place/${place}/sticker`).set(admin);
    expect(first.status).toBe(200);
    expect(first.body.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
    expect(first.body.url).toBe(`http://localhost:3000/p/${first.body.code}`);
    expect((await api().get(`/api/listings/place/${place}/sticker`).set(admin)).body.code).toBe(first.body.code);

    const svg = await api().get(`/api/listings/place/${place}/sticker.svg`).set(admin);
    expect(svg.status).toBe(200);
    expect(svg.headers['content-type']).toContain('image/svg+xml');
    expect(String(svg.body)).toContain('<svg');

    expect((await api().post(`/api/listings/place/${place}/sticker`).set(maria.auth)).status).toBe(403);
    const replaced = await api().post(`/api/listings/place/${place}/sticker`).set(admin);
    expect(replaced.body.code).not.toBe(first.body.code);
    expect((await api().get(`/p/${first.body.code}`)).status).toBe(404);
    expect((await api().get(`/p/${replaced.body.code}`)).status).toBe(200);
  });

  test("a keeper can see their own approved shop's sticker; nobody else's, and no place's", async () => {
    const shop = await approvedShop();
    const place = (await addPlace()).body.id;
    expect((await api().get(`/api/listings/shop/${shop}/sticker`).set(keeper.auth)).status).toBe(200);
    expect((await api().get(`/api/listings/shop/${shop}/sticker`).set(maria.auth)).status).toBe(404);
    expect((await api().get(`/api/listings/place/${place}/sticker`).set(keeper.auth)).status).toBe(404);
    expect((await api().get(`/api/listings/spaceship/${place}/sticker`).set(admin)).status).toBe(404);
  });
});

describe('the page behind a sticker', () => {
  test('tells anyone about the place, in Greek or English, and nothing private', async () => {
    const place = (await addPlace({ ...cafe, name: '<b>Καφέ</b>' })).body.id;
    const { code } = (await api().get(`/api/listings/place/${place}/sticker`).set(admin)).body;
    const greek = await api().get(`/p/${code}`);
    expect(greek.status).toBe(200);
    expect(greek.text).toContain('&lt;b&gt;Καφέ&lt;/b&gt;');
    expect(greek.text).not.toContain('<b>Καφέ');
    expect(greek.text).toContain('Πλατεία 1');
    expect(greek.text).toContain('Έως 20 κιλά');
    expect(greek.text).toMatch(/μέσα/);
    expect(greek.text).toMatch(/νερό/);
    expect(greek.headers['cache-control']).toBe('no-store');
    const english = await api().get(`/p/${code}`).set('Accept-Language', 'en');
    expect(english.text).toMatch(/inside/i);
    expect(english.text).toMatch(/water bowl/i);
    expect(english.text).toMatch(/app/i);
  });

  test("a shop's page does not say who keeps it; a hidden place, a suspended shop and an unknown code give nothing", async () => {
    const shop = await approvedShop();
    const shopCode = (await api().get(`/api/listings/shop/${shop}/sticker`).set(admin)).body.code;
    const page = await api().get(`/p/${shopCode}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Pet Corner');
    expect(page.text).not.toContain('keeper@example.com');
    await api().put(`/api/admin/shops/${shop}/status`).set(admin).send({ status: 'suspended' });
    expect((await api().get(`/p/${shopCode}`)).status).toBe(404);

    const place = (await addPlace()).body.id;
    const placeCode = (await api().get(`/api/listings/place/${place}/sticker`).set(admin)).body.code;
    await api().put(`/api/admin/places/${place}/hidden`).set(admin).send({ hidden: true });
    expect((await api().get(`/p/${placeCode}`)).status).toBe(404);
    expect((await api().get('/p/ABCDEFGHJK')).status).toBe(404);
  });
});

describe('photos', () => {
  test('an admin adds a photo to a place; it is served to anyone, without where it was taken', async () => {
    const place = (await addPlace()).body.id;
    const up = await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', jpeg, 'cafe.jpg');
    expect(up.status).toBe(200);
    expect(up.body.photo_url).toMatch(/^\/media\/[a-f0-9]{32}\.jpg$/);
    const got = await api().get(up.body.photo_url).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/jpeg');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect((got.body as Buffer).toString('latin1')).not.toContain('GPS-HOME');
    expect((got.body as Buffer).toString('latin1')).toContain('PICTURE');
    expect((await api().get('/api/map').set(maria.auth)).body[0].photo_url).toBe(up.body.photo_url);
  });

  test('a new photo replaces the old one, whose file is removed', async () => {
    const place = (await addPlace()).body.id;
    const first = (await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', jpeg, 'a.jpg')).body.photo_url;
    const second = (await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', jpeg, 'b.jpg')).body.photo_url;
    expect(second).not.toBe(first);
    expect((await api().get(first)).status).toBe(404);
    const stored = fs.readdirSync(path.join(process.env.UPLOADS_DIR!, 'public'));
    expect(stored).toContain(second.split('/').pop());
    expect(stored).not.toContain(first.split('/').pop());
  });

  test("a keeper adds a photo to their own shop; not to another's, and not to a place", async () => {
    const shop = await approvedShop();
    const place = (await addPlace()).body.id;
    expect((await api().post(`/api/listings/shop/${shop}/photo`).set(keeper.auth).attach('photo', jpeg, 'a.jpg')).status).toBe(200);
    expect((await api().post(`/api/listings/shop/${shop}/photo`).set(maria.auth).attach('photo', jpeg, 'a.jpg')).status).toBe(404);
    expect((await api().post(`/api/listings/place/${place}/photo`).set(keeper.auth).attach('photo', jpeg, 'a.jpg')).status).toBe(404);
  });

  test.each([
    ['a web page named like a photo', Buffer.from('<html><script>alert(1)</script></html>')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['a PDF', Buffer.from('%PDF-1.4 something long enough')],
    ['a broken JPEG that cannot be cleaned', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from('garbage-without-structure')])],
    ['a file over 5 MB', Buffer.concat([jpeg.subarray(0, jpeg.length - 2), Buffer.alloc(5 * 1024 * 1024 + 10), Buffer.from([0xff, 0xd9])])],
  ])('refuses %s', async (_label, bytes) => {
    const place = (await addPlace()).body.id;
    const res = await api().post(`/api/listings/place/${place}/photo`).set(admin).attach('photo', bytes, 'photo.jpg');
    expect(res.status).toBe(400);
  });

  test('only names the server made are served', async () => {
    for (const name of ['..%2F..%2Fetc%2Fpasswd', 'x.jpg', `${'a'.repeat(32)}.svg`, `${'a'.repeat(32)}.jpg`]) {
      expect((await api().get(`/media/${name}`)).status).toBe(404);
    }
  });
});
