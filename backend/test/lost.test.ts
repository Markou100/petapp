import { addFile, addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let coOwner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

const seen = { last_seen_at: new Date(Date.now() - 3600_000).toISOString(), lat: 37.9757, lng: 23.734, description: 'Κόκκινο κολάρο, φοβάται τα αυτοκίνητα' };
const markLost = (as: TestUser = owner, body: object = seen) => api().post(`/api/pets/${rex}/lost`).set(as.auth).send(body);
const tokenOf = (url: string) => url.split('/l/')[1];
const sighting = (token: string, fields: Record<string, string> = {}) => api().post(`/l/${token}/sighting`).type('form').send(fields);

beforeEach(async () => {
  await resetDatabase();
  [owner, coOwner, carer, stranger] = await Promise.all(['owner', 'coowner', 'carer', 'stranger'].map((n) => newUser(`${n}@example.com`)));
  await testPool.query("UPDATE users SET name = 'Maria Papadopoulou' WHERE id = $1", [owner.id]);
  rex = await addPet(owner.id, 'Rex', { breed: 'Labrador', notes: 'Allergic to chicken' });
  await addMember(rex, coOwner.id, 'owner');
  await addMember(rex, carer.id, 'carer');
});

describe('marking a pet missing', () => {
  test('an owner does, and gets a link to share; a carer and a stranger cannot', async () => {
    const res = await markLost();
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^http:\/\/localhost:3000\/l\/[A-Za-z0-9_-]{22}$/);
    expect(res.body).toMatchObject({ status: 'missing', description: seen.description, lat: 37.9757, sightings: [] });
    expect((await markLost(carer)).status).toBe(403);
    expect((await markLost(stranger)).status).toBe(404);
  });

  test('a pet has one open report: marking it again returns the same one', async () => {
    const first = (await markLost()).body;
    const again = await markLost(coOwner);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.id);
  });

  test.each([
    ['no place', { ...seen, lat: undefined, lng: undefined }],
    ['a place off the map', { ...seen, lat: 99 }],
    ['a time in the future', { ...seen, last_seen_at: new Date(Date.now() + 86400_000).toISOString() }],
    ['a time that is not a time', { ...seen, last_seen_at: 'yesterday' }],
    ['a time long ago', { ...seen, last_seen_at: '2020-01-01T00:00:00Z' }],
    ['a description that is too long', { ...seen, description: 'x'.repeat(1001) }],
  ])('is refused with %s', async (_label, body) => {
    expect((await markLost(owner, body)).status).toBe(400);
  });

  test('every member can see the report; a stranger cannot', async () => {
    await markLost();
    expect((await api().get(`/api/pets/${rex}/lost`).set(carer.auth)).body.status).toBe('missing');
    expect((await api().get(`/api/pets/${rex}/lost`).set(stranger.auth)).status).toBe(404);
  });

  test('a pet that is not missing has no report', async () => {
    const res = await api().get(`/api/pets/${rex}/lost`).set(owner.auth);
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
  });
});

describe('the public page', () => {
  test('shows the pet, when and roughly where it was last seen, and nothing about its people or record', async () => {
    const photo = await addFile(rex, 'photo.png');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [photo, rex]);
    const token = tokenOf((await markLost()).body.url);
    const page = await api().get(`/l/${token}`).set('Accept-Language', 'en');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Rex');
    expect(page.text).toMatch(/missing/i);
    expect(page.text).toContain('Κόκκινο κολάρο');
    expect(page.text).toContain(`/l/${token}/photo`);
    expect(page.text).toContain(`action="/l/${token}/sighting"`);
    for (const secret of ['Papadopoulou', 'Maria', 'owner@example.com', 'Allergic', rex, photo, 'tel:']) expect(page.text).not.toContain(secret);
    expect(page.headers['cache-control']).toBe('no-store');
    expect((await api().get(`/l/${token}`)).text).toContain('Χάθηκε');
  });

  test('shows a phone number only if an owner chose to show one', async () => {
    const token = tokenOf((await markLost()).body.url);
    await api().put(`/api/pets/${rex}/collar-code/phone`).set(owner.auth).send({ phone: '6900000000' });
    expect((await api().get(`/l/${token}`)).text).toContain('href="tel:6900000000"');
  });

  test('hostile text in the description is shown as text', async () => {
    const token = tokenOf((await markLost(owner, { ...seen, description: '<script>alert(1)</script>' })).body.url);
    const page = await api().get(`/l/${token}`);
    expect(page.text).not.toContain('<script>alert(1)');
    expect(page.text).toContain('&lt;script&gt;');
  });

  test('an unknown link gives the not-available page', async () => {
    expect((await api().get(`/l/${'A'.repeat(22)}`)).status).toBe(404);
    expect((await sighting('A'.repeat(22), { message: 'x' })).status).toBe(404);
  });

  test('the poster is a page to print, with the pet, the link as a QR and the same care', async () => {
    const token = tokenOf((await markLost()).body.url);
    const poster = await api().get(`/l/${token}/poster`);
    expect(poster.status).toBe(200);
    expect(poster.text).toContain('Rex');
    expect(poster.text).toContain('<svg');
    expect(poster.text).toContain(`localhost:3000/l/${token}`);
    expect(poster.text).not.toContain('Papadopoulou');
  });

  test('the collar page now carries a missing banner, and loses it when the pet is found', async () => {
    const code = (await api().get(`/api/pets/${rex}/collar-code`).set(owner.auth)).body.code;
    expect((await api().get(`/c/${code}`)).text).not.toContain('Χάθηκε');
    await markLost();
    expect((await api().get(`/c/${code}`)).text).toContain('Χάθηκε');
    await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
    expect((await api().get(`/c/${code}`)).text).not.toContain('Χάθηκε');
  });
});

describe('sightings through the link', () => {
  let token: string;
  beforeEach(async () => { token = tokenOf((await markLost()).body.url); });

  test('one is kept, shown to members newest first, and every owner is told at once without the words on the lock screen', async () => {
    expect((await sighting(token, { message: 'Στο πάρκο', contact: '6911111111', lat: '37.98', lng: '23.73' })).status).toBe(200);
    await sighting(token, { message: 'Τώρα στην πλατεία' });
    const report = (await api().get(`/api/pets/${rex}/lost`).set(carer.auth)).body;
    expect(report.sightings.map((s: any) => s.message)).toEqual(['Τώρα στην πλατεία', 'Στο πάρκο']);
    expect(report.sightings[1]).toMatchObject({ source: 'link', contact: '6911111111', lat: 37.98, lng: 23.73 });

    const rows = (await testPool.query("SELECT user_id, body_en, data FROM push_outbox WHERE kind = 'own_pet_alert'")).rows;
    expect(rows.length).toBe(4);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([owner.id, coOwner.id]));
    expect(rows[0].body_en).toBe('Someone says they saw Rex');
    expect(JSON.stringify(rows)).not.toContain('Στο πάρκο');
    expect(rows[0].data.pet_id).toBe(rex);
  });

  test('a report through the collar code also appears among the sightings', async () => {
    const code = (await api().get(`/api/pets/${rex}/collar-code`).set(owner.auth)).body.code;
    await api().post(`/c/${code}/found`).type('form').send({ message: 'Τον έχω εγώ' });
    const report = (await api().get(`/api/pets/${rex}/lost`).set(owner.auth)).body;
    expect(report.sightings).toEqual([expect.objectContaining({ source: 'collar', message: 'Τον έχω εγώ' })]);
  });

  test('one address cannot flood: 5 an hour, and a report takes at most 50 a day', async () => {
    for (let i = 0; i < 5; i++) expect((await sighting(token, { message: `${i}` })).status).toBe(200);
    expect((await sighting(token, { message: 'again' })).status).toBe(429);
    const { resetRateLimits } = await import('../src/middleware/rateLimit');
    await resetRateLimits();
    await testPool.query('INSERT INTO sightings (lost_report_id, source) SELECT id, $1 FROM lost_reports, generate_series(1, 45)', ['link']);
    expect((await sighting(token, { message: 'over' })).status).toBe(429);
  });

  test('long text is cut, bad coordinates dropped, hostile text kept as text', async () => {
    await sighting(token, { message: '<b>x</b>' + 'y'.repeat(2000), contact: 'z'.repeat(500), lat: 'abc', lng: '999' });
    const [s] = (await api().get(`/api/pets/${rex}/lost`).set(owner.auth)).body.sightings;
    expect(s.message.length).toBe(1000);
    expect(s.contact.length).toBe(200);
    expect(s.lat).toBeNull();
  });
});

describe('marking the pet found', () => {
  test('only an owner can; the page then says found and takes no more sightings', async () => {
    const token = tokenOf((await markLost()).body.url);
    expect((await api().post(`/api/pets/${rex}/lost/found`).set(carer.auth)).status).toBe(403);
    expect((await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth)).status).toBe(200);
    const page = await api().get(`/l/${token}`).set('Accept-Language', 'en');
    expect(page.status).toBe(200);
    expect(page.text).toMatch(/found/i);
    expect(page.text).not.toContain('<form');
    expect(page.text).not.toContain('/photo');
    expect((await sighting(token, { message: 'late' })).status).toBe(410);
    expect((await api().get(`/api/pets/${rex}/lost`).set(owner.auth)).body).toBeNull();
    expect((await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth)).status).toBe(404);
  });

  test('a pet can go missing again later, with a new link', async () => {
    const first = (await markLost()).body;
    await api().post(`/api/pets/${rex}/lost/found`).set(owner.auth);
    const second = await markLost();
    expect(second.status).toBe(201);
    expect(second.body.url).not.toBe(first.url);
  });

  test('deleting the pet takes its page with it', async () => {
    const token = tokenOf((await markLost()).body.url);
    await api().delete(`/api/pets/${rex}`).set(owner.auth);
    expect((await api().get(`/l/${token}`)).status).toBe(404);
  });
});
