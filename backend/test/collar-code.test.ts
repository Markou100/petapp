import { dispatchDue } from '../src/push/dispatcher';
import { purgeReportLocations } from '../src/qr/collar';
import { resetRateLimits } from '../src/middleware/rateLimit';
import { addFile, addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let coOwner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

const collar = async (as: TestUser = owner) => api().get(`/api/pets/${rex}/collar-code`).set(as.auth);
const found = (code: string, fields: Record<string, string> = {}) => api().post(`/c/${code}/found`).type('form').send(fields);

beforeEach(async () => {
  await resetDatabase();
  resetRateLimits();
  owner = await newUser('owner@example.com');
  coOwner = await newUser('coowner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  await testPool.query("UPDATE users SET name = 'Maria Papadopoulou' WHERE id = $1", [owner.id]);
  rex = await addPet(owner.id, 'Rex', { breed: 'Labrador', notes: 'Allergic to chicken' });
  await addMember(rex, coOwner.id, 'owner');
  await addMember(rex, carer.id, 'carer');
});

describe('the code', () => {
  test('every pet gets one, the same each time, short and unambiguous', async () => {
    const first = await collar();
    expect(first.status).toBe(200);
    expect(first.body.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
    expect(first.body.url).toBe(`http://localhost:3000/c/${first.body.code}`);
    expect(first.body.phone).toBeNull();
    expect((await collar(carer)).body.code).toBe(first.body.code);
    expect((await collar(stranger)).status).toBe(404);
  });

  test('two requests at the same moment still give one code', async () => {
    const [a, b] = await Promise.all([collar(), collar(coOwner)]);
    expect(a.body.code).toBe(b.body.code);
  });

  test('an owner can replace a lost tag: the old code then shows no pet', async () => {
    const old = (await collar()).body.code;
    expect((await api().post(`/api/pets/${rex}/collar-code/replace`).set(carer.auth)).status).toBe(403);
    const replaced = await api().post(`/api/pets/${rex}/collar-code/replace`).set(owner.auth);
    expect(replaced.status).toBe(200);
    expect(replaced.body.code).not.toBe(old);
    expect((await collar()).body.code).toBe(replaced.body.code);

    const page = await api().get(`/c/${old}`).set('Accept-Language', 'en');
    expect(page.status).toBe(410);
    expect(page.text).toContain('no longer in use');
    expect(page.text).not.toContain('Rex');
    expect((await found(old, { message: 'hello' })).status).toBe(410);
    expect((await api().get(`/c/${replaced.body.code}`)).status).toBe(200);
  });
});

describe('the page a finder sees', () => {
  test('shows the name and photo and a way to tell the owner, and nothing else about the pet or its people', async () => {
    const photo = await addFile(rex, 'photo.png');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [photo, rex]);
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'note', entry_date: '2026-06-01', title: 'Secret diagnosis' });
    const { code } = (await collar()).body;
    const page = await api().get(`/c/${code}`).set('Accept-Language', 'en');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Rex');
    expect(page.text).toContain(`/c/${code}/photo`);
    expect(page.text).toContain(`action="/c/${code}/found"`);
    for (const secret of ['Papadopoulou', 'Maria', 'owner@example.com', 'Secret diagnosis', 'Allergic', 'Labrador', photo, rex, 'tel:']) {
      expect(page.text).not.toContain(secret);
    }
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['content-security-policy']).toContain("form-action 'self'");
  });

  test('is in Greek by default', async () => {
    const { code } = (await collar()).body;
    expect((await api().get(`/c/${code}`)).text).toContain('Βρήκα αυτό το κατοικίδιο');
  });

  test('a phone number appears only when an owner chose to show one', async () => {
    const { code } = (await collar()).body;
    expect((await api().put(`/api/pets/${rex}/collar-code/phone`).set(carer.auth).send({ phone: '6900000000' })).status).toBe(403);
    const set = await api().put(`/api/pets/${rex}/collar-code/phone`).set(owner.auth).send({ phone: '+30 690 000 0000' });
    expect(set.status).toBe(200);
    expect(set.body.phone).toBe('+306900000000');
    expect((await api().get(`/c/${code}`)).text).toContain('href="tel:+306900000000"');

    await api().put(`/api/pets/${rex}/collar-code/phone`).set(owner.auth).send({ phone: null });
    expect((await api().get(`/c/${code}`)).text).not.toContain('tel:');
  });

  test.each(['abc', '123', '+30 69 <script>', '0'.repeat(25), 12345])('a phone that is not a phone number is refused: %s', async (phone) => {
    expect((await api().put(`/api/pets/${rex}/collar-code/phone`).set(owner.auth).send({ phone })).status).toBe(400);
  });

  test('a hostile pet name is shown as text', async () => {
    await testPool.query(`UPDATE pets SET name = '<script>alert(1)</script>' WHERE id = $1`, [rex]);
    const { code } = (await collar()).body;
    const page = await api().get(`/c/${code}`);
    expect(page.text).not.toContain('<script>alert(1)');
    expect(page.text).toContain('&lt;script&gt;');
  });

  test('an unknown code gives the not-available page', async () => {
    expect((await api().get('/c/ABCDEFGHJK')).status).toBe(404);
    expect((await api().get('/c/lower-case!')).status).toBe(404);
    expect((await found('ABCDEFGHJK', { message: 'x' })).status).toBe(404);
  });

  test('the photo opens through the code only; a pet without one gives 404', async () => {
    const { code } = (await collar()).body;
    expect((await api().get(`/c/${code}/photo`)).status).toBe(404);
    const photo = await addFile(rex, 'photo.png');
    await testPool.query('UPDATE pets SET photo_file_id = $1 WHERE id = $2', [photo, rex]);
    // The stored bytes do not exist here; real delivery is covered in stage5-review.test.ts.
    expect((await api().get(`/c/${code}/photo`)).status).toBe(410);
  });
});

describe('telling the owner', () => {
  test('a report is kept with what the finder wrote and where they were, and thanks them', async () => {
    const { code } = (await collar()).body;
    const res = await found(code, { message: 'He is at the kiosk on Ermou', contact: '6911111111', lat: '37.9757', lng: '23.7340' });
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/Ευχαριστούμε|Thank you/);
    const reports = (await api().get(`/api/pets/${rex}/found-reports`).set(carer.auth)).body;
    expect(reports.length).toBe(1);
    expect(reports[0]).toMatchObject({ message: 'He is at the kiosk on Ermou', contact: '6911111111', lat: 37.9757, lng: 23.734 });
    expect((await api().get(`/api/pets/${rex}/found-reports`).set(stranger.auth)).status).toBe(404);
  });

  test('every owner is told at once, even at night, without the finder\'s words on the lock screen', async () => {
    const { code } = (await collar()).body;
    await found(code, { message: 'private words', contact: '6911111111' });
    const rows = (await testPool.query("SELECT user_id, kind, body_en, body_el, data, send_after, created_at FROM push_outbox WHERE kind = 'own_pet_alert'")).rows;
    expect(rows.map((r) => r.user_id).sort()).toEqual([owner.id, coOwner.id].sort());
    expect(rows[0].body_en).toBe('Someone scanned the collar and says they found Rex');
    expect(rows[0].send_after).toEqual(rows[0].created_at);
    expect(JSON.stringify(rows)).not.toContain('private words');
    expect(JSON.stringify(rows)).not.toContain('6911111111');
    expect(rows[0].data.pet_id).toBe(rex);
    expect(typeof rows[0].data.report_id).toBe('string');
  });

  test('the alert is still delivered at send time', async () => {
    await api().post('/api/devices').set(owner.auth).send({ token: 'phone', platform: 'android', locale: 'el' });
    const { code } = (await collar()).body;
    await found(code, {});
    const calls: string[] = [];
    await dispatchDue(testPool, async (device) => { calls.push(device.token); return 'sent'; });
    expect(calls).toEqual(['phone']);
  });

  test('an empty report is accepted; bad coordinates are dropped; long text is cut', async () => {
    const { code } = (await collar()).body;
    expect((await found(code, {})).status).toBe(200);
    expect((await found(code, { lat: '999', lng: 'abc', message: 'x'.repeat(5000), contact: 'y'.repeat(900) })).status).toBe(200);
    const reports = (await api().get(`/api/pets/${rex}/found-reports`).set(owner.auth)).body;
    expect(reports.length).toBe(2);
    expect(reports[0].lat).toBeNull();
    expect(reports[0].message.length).toBe(1000);
    expect(reports[0].contact.length).toBe(200);
  });

  test('one address cannot flood an owner: after 5 reports in an hour the rest are refused', async () => {
    const { code } = (await collar()).body;
    for (let i = 0; i < 5; i++) expect((await found(code, { message: `${i}` })).status).toBe(200);
    expect((await found(code, { message: 'again' })).status).toBe(429);
    const count = (await testPool.query('SELECT count(*)::int AS n FROM found_reports')).rows[0].n;
    expect(count).toBe(5);
  });

  test('a pet cannot be flooded from many addresses either: 20 reports a day', async () => {
    const { code } = (await collar()).body;
    await testPool.query(`INSERT INTO found_reports (pet_id) SELECT $1 FROM generate_series(1, 20)`, [rex]);
    expect((await found(code, { message: 'x' })).status).toBe(429);
  });

  test('where finders were is removed after 30 days; the rest of the report stays', async () => {
    const { code } = (await collar()).body;
    await found(code, { message: 'old', lat: '37.9', lng: '23.7' });
    await found(code, { message: 'new', lat: '37.9', lng: '23.7' });
    await testPool.query("UPDATE found_reports SET created_at = NOW() - interval '31 days' WHERE message = 'old'");
    await purgeReportLocations(testPool);
    const rows = (await testPool.query('SELECT message, lat FROM found_reports ORDER BY message')).rows;
    expect(rows).toEqual([{ message: 'new', lat: 37.9 }, { message: 'old', lat: null }]);
  });
});

test('the account export includes found reports and the collar code of pets the person owns', async () => {
  const { code } = (await collar()).body;
  await found(code, { message: 'seen' });
  const exported = (await api().get('/api/users/me/export').set(owner.auth)).body;
  const text = JSON.stringify(exported);
  expect(text).toContain(code);
  expect(text).toContain('seen');
});
