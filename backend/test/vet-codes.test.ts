import { addFile, addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

const tokenOf = (url: string) => url.split('/v/')[1];
const create = async (as: TestUser = owner) => api().post(`/api/pets/${rex}/vet-codes`).set(as.auth);

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex', { breed: 'Labrador' });
  await addMember(rex, carer.id, 'carer');
});

describe('making a code', () => {
  test('an owner gets a link that lasts 24 hours', async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^http:\/\/localhost:3000\/v\/[A-Za-z0-9_-]{43}$/);
    const hours = (new Date(res.body.expires_at).getTime() - Date.now()) / 3600000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
  });

  test('a carer may not, and a stranger learns nothing', async () => {
    expect((await create(carer)).status).toBe(403);
    expect((await create(stranger)).status).toBe(404);
    expect((await api().post(`/api/pets/${rex}/vet-codes`)).status).toBe(401);
  });

  test('a new code cancels the one before it', async () => {
    const first = (await create()).body;
    const second = (await create()).body;
    expect((await api().get(`/v/${tokenOf(first.url)}`)).status).toBe(404);
    expect((await api().get(`/v/${tokenOf(second.url)}`)).status).toBe(200);
  });
});

describe('the page', () => {
  test('shows the pet and its timeline, newest first, with a disclaimer, and can change nothing', async () => {
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'vaccination', entry_date: '2026-01-10', title: 'Rabies', next_due_date: '2027-01-10' });
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'note', entry_date: '2026-06-01', title: 'Limping', notes: 'Left front paw' });
    const { url } = (await create()).body;
    const page = await api().get(`/v/${tokenOf(url)}`).set('Accept-Language', 'en');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.text).toContain('Rex');
    expect(page.text).toContain('Labrador');
    expect(page.text.indexOf('Limping')).toBeLessThan(page.text.indexOf('Rabies'));
    expect(page.text).toContain('Left front paw');
    expect(page.text).toContain('2027-01-10');
    expect(page.text).toMatch(/not .*advice|entered by the owner/i);
    expect(page.text).not.toContain('<form');
    expect(page.text).not.toContain('owner@example.com');
    for (const method of ['post', 'put', 'delete'] as const) {
      expect((await (api() as any)[method](`/v/${tokenOf(url)}`)).status).toBe(404);
    }
  });

  test('is in Greek unless the browser asks for English', async () => {
    const { url } = (await create()).body;
    expect((await api().get(`/v/${tokenOf(url)}`)).text).toContain('Ιστορικό');
    expect((await api().get(`/v/${tokenOf(url)}`).set('Accept-Language', 'en-GB,en;q=0.9')).text).toContain('Record');
  });

  test('text typed by the owner is shown as text, never run', async () => {
    await testPool.query(`UPDATE pets SET name = '<script>alert(1)</script>' WHERE id = $1`, [rex]);
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'note', entry_date: '2026-06-01', title: '<img src=x onerror=alert(2)>', notes: '"><b>bold</b>' });
    const { url } = (await create()).body;
    const page = await api().get(`/v/${tokenOf(url)}`);
    expect(page.text).not.toContain('<script>alert(1)');
    expect(page.text).toContain('&lt;script&gt;alert(1)');
    expect(page.text).not.toContain('<img src=x');
    expect(page.text).not.toContain('<b>bold');
  });

  test('is sent with headers that keep it private', async () => {
    const { url } = (await create()).body;
    const page = await api().get(`/v/${tokenOf(url)}`);
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['x-robots-tag']).toContain('noindex');
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
    expect(page.headers['x-frame-options']).toBe('DENY');
  });
});

describe('a code that should no longer work', () => {
  const gone = async (token: string) => {
    const res = await api().get(`/v/${token}`);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('Rex');
    return res.text;
  };

  test('unknown, expired and cancelled codes all give the same page', async () => {
    const unknown = await gone('A'.repeat(43));
    const expired = (await create()).body;
    await testPool.query("UPDATE vet_codes SET expires_at = NOW() - interval '1 second'");
    expect(await gone(tokenOf(expired.url))).toBe(unknown);

    const cancelled = (await create()).body;
    expect((await api().delete(`/api/vet-codes/${cancelled.id}`).set(owner.auth)).status).toBe(204);
    expect(await gone(tokenOf(cancelled.url))).toBe(unknown);
  });

  test('only an owner of that pet can cancel', async () => {
    const code = (await create()).body;
    expect((await api().delete(`/api/vet-codes/${code.id}`).set(carer.auth)).status).toBe(403);
    expect((await api().delete(`/api/vet-codes/${code.id}`).set(stranger.auth)).status).toBe(404);
    expect((await api().get(`/v/${tokenOf(code.url)}`)).status).toBe(200);
  });

  test('deleting the pet ends it', async () => {
    const code = (await create()).body;
    await api().delete(`/api/pets/${rex}`).set(owner.auth);
    await gone(tokenOf(code.url));
  });

  test('it ends when the person who made it stops being an owner', async () => {
    const other = await newUser('second@example.com');
    await addMember(rex, other.id, 'owner');
    const code = (await create(other)).body;
    await api().delete(`/api/pets/${rex}/members/${other.id}`).set(owner.auth);
    await gone(tokenOf(code.url));
  });
});

describe('what the owner sees', () => {
  test('the active code with its link, and when and how often it was opened', async () => {
    const code = (await create()).body;
    let list = (await api().get(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    expect(list[0]).toMatchObject({ id: code.id, status: 'active', url: code.url, open_count: 0, first_opened_at: null });

    await api().get(`/v/${tokenOf(code.url)}`);
    await api().get(`/v/${tokenOf(code.url)}`);
    list = (await api().get(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    expect(list[0].open_count).toBe(2);
    expect(list[0].first_opened_at).not.toBeNull();
    expect(list[0].last_opened_at).not.toBeNull();
  });

  test('past codes are listed without their links', async () => {
    const first = (await create()).body;
    await create();
    const list = (await api().get(`/api/pets/${rex}/vet-codes`).set(owner.auth)).body;
    expect(list.length).toBe(2);
    const old = list.find((c: any) => c.id === first.id);
    expect(old.status).toBe('cancelled');
    expect(old.url).toBeUndefined();
    expect(JSON.stringify(old)).not.toContain(tokenOf(first.url));
    expect((await api().get(`/api/pets/${rex}/vet-codes`).set(carer.auth)).status).toBe(403);
  });
});

describe('files', () => {
  test("a file on the pet's timeline opens through the link; anything else does not", async () => {
    const onTimeline = await addFile(rex, 'a.png');
    const loose = await addFile(rex, 'b.png');
    const entry = (await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'document', entry_date: '2026-01-10', title: 'Booklet' })).body;
    await testPool.query('INSERT INTO timeline_entry_files (entry_id, file_id) VALUES ($1, $2)', [entry.id, onTimeline]);
    const otherPet = await addPet(stranger.id, 'Bella');
    const foreign = await addFile(otherPet, 'c.png');

    const token = tokenOf((await create()).body.url);
    const page = await api().get(`/v/${token}`);
    expect(page.text).toContain(`/v/${token}/files/${onTimeline}`);
    expect(page.text).not.toContain('/api/files/');

    // The stored bytes do not exist in tests, so "found" here means it got past the checks.
    const ok = await api().get(`/v/${token}/files/${onTimeline}`);
    expect([200, 410]).toContain(ok.status);
    expect((await api().get(`/v/${token}/files/${loose}`)).status).toBe(404);
    expect((await api().get(`/v/${token}/files/${foreign}`)).status).toBe(404);
    expect((await api().get(`/v/${'A'.repeat(43)}/files/${onTimeline}`)).status).toBe(404);
    expect((await api().get(`/v/${token}/files/not-a-uuid`)).status).toBe(404);
  });
});
