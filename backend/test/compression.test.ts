import http from 'http';
import { AddressInfo } from 'net';
import zlib from 'zlib';
import { createApp } from '../src/app';
import { addPet, api, newUser } from './helpers';
import { resetDatabase, testPool } from './setup';

// Most of what an owner waits for on a phone is the data travelling, not the server
// working. Large answers go out compressed.
test('a large answer is sent compressed when the phone accepts it, and reads back the same', async () => {
  await resetDatabase();
  const maria = await newUser('maria@example.com');
  const rex = await addPet(maria.id, 'Rex');
  await testPool.query(
    `INSERT INTO timeline_entries (pet_id, type, entry_date, title, notes) SELECT $1, 'note', CURRENT_DATE - g, 'Entry ' || g, repeat('note ', 30) FROM generate_series(1, 200) g`,
    [rex]
  );
  const plain = await api().get(`/api/pets/${rex}/timeline`).set(maria.auth).set('Accept-Encoding', 'identity');
  expect(plain.headers['content-encoding']).toBeUndefined();

  // Asked over a real connection, so nothing unpacks the answer before it is measured.
  const server = createApp().listen(0);
  try {
    const port = (server.address() as AddressInfo).port;
    const packed = await new Promise<{ headers: http.IncomingHttpHeaders; raw: Buffer }>((resolve, reject) => {
      http
        .get({ port, path: `/api/pets/${rex}/timeline`, headers: { ...maria.auth, 'Accept-Encoding': 'gzip' } }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => resolve({ headers: res.headers, raw: Buffer.concat(chunks) }));
        })
        .on('error', reject);
    });
    expect(packed.headers['content-encoding']).toBe('gzip');
    expect(packed.raw.length).toBeLessThan(Buffer.byteLength(plain.text) / 5);
    expect(JSON.parse(zlib.gunzipSync(packed.raw).toString())).toEqual(plain.body);
  } finally {
    server.close();
  }
});

test('a small answer is left as it is: compressing it would cost more than it saves', async () => {
  const res = await api().get('/health').set('Accept-Encoding', 'gzip');
  expect(res.headers['content-encoding']).toBeUndefined();
});

test('pictures are never compressed again', async () => {
  await resetDatabase();
  const res = await api().get(`/media/${'a'.repeat(32)}.jpg`).set('Accept-Encoding', 'gzip');
  expect(res.headers['content-encoding']).toBeUndefined();
});
