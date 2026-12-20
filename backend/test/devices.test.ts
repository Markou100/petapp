import { deleteAccount } from '../src/users/account';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let maria: TestUser;
let nikos: TestUser;

const register = (as: TestUser, body: object) => api().post('/api/devices').set(as.auth).send(body);
const devices = async () => (await testPool.query('SELECT user_id, token, platform, locale FROM devices ORDER BY token')).rows;
const good = { token: 'token-aaa', platform: 'android', locale: 'el' };

beforeEach(async () => {
  await resetDatabase();
  maria = await newUser('maria@example.com');
  nikos = await newUser('nikos@example.com');
});

test('a signed-in person registers a token with platform and language', async () => {
  const res = await register(maria, good);
  expect(res.status).toBe(204);
  expect(await devices()).toEqual([{ user_id: maria.id, token: 'token-aaa', platform: 'android', locale: 'el' }]);
});

test('registering the same token again updates it and keeps one row', async () => {
  await register(maria, good);
  await register(maria, { ...good, locale: 'en' });
  expect(await devices()).toEqual([{ user_id: maria.id, token: 'token-aaa', platform: 'android', locale: 'en' }]);
});

test('a token registered by another account moves to that account', async () => {
  await register(maria, good);
  await register(nikos, good);
  expect(await devices()).toEqual([{ user_id: nikos.id, token: 'token-aaa', platform: 'android', locale: 'el' }]);
});

test.each([
  ['an empty token', { ...good, token: '' }],
  ['a token over 4096 characters', { ...good, token: 'a'.repeat(4097) }],
  ['a token that is a list', { ...good, token: ['a'] }],
  ['an unknown platform', { ...good, platform: 'windows' }],
  ['an unknown language', { ...good, locale: 'de' }],
  ['no platform', { token: 'x', locale: 'el' }],
])('%s is refused', async (_label, body) => {
  const res = await register(maria, body);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
  expect(await devices()).toEqual([]);
});

test("a person deletes their own token; someone else's token is left alone and the answer is the same", async () => {
  await register(maria, good);
  const byOther = await api().delete('/api/devices').set(nikos.auth).send({ token: 'token-aaa' });
  expect(byOther.status).toBe(204);
  expect((await devices()).length).toBe(1);
  const byOwner = await api().delete('/api/devices').set(maria.auth).send({ token: 'token-aaa' });
  expect(byOwner.status).toBe(204);
  expect(await devices()).toEqual([]);
});

test('signed-out callers get 401', async () => {
  expect((await api().post('/api/devices').send(good)).status).toBe(401);
  expect((await api().delete('/api/devices').send({ token: 'x' })).status).toBe(401);
  expect((await api().get('/api/notification-settings')).status).toBe(401);
});

test('settings default to everything on with quiet hours 22:00 to 08:00', async () => {
  const res = await api().get('/api/notification-settings').set(maria.auth);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    kinds: { pet_shared: true, offer: true, lost_pet_nearby: true, own_pet_alert: true },
    quiet_start: '22:00',
    quiet_end: '08:00',
  });
});

test('switching a kind off and changing quiet hours is stored and returned', async () => {
  const put = await api().put('/api/notification-settings').set(maria.auth).send({ kinds: { offer: false }, quiet_start: '23:30', quiet_end: '07:00' });
  expect(put.status).toBe(200);
  const got = await api().get('/api/notification-settings').set(maria.auth);
  expect(got.body).toEqual({
    kinds: { pet_shared: true, offer: false, lost_pet_nearby: true, own_pet_alert: true },
    quiet_start: '23:30',
    quiet_end: '07:00',
  });
  // Another change keeps what was not sent.
  await api().put('/api/notification-settings').set(maria.auth).send({ kinds: { lost_pet_nearby: false, offer: true } });
  const after = await api().get('/api/notification-settings').set(maria.auth);
  expect(after.body.kinds).toEqual({ pet_shared: true, offer: true, lost_pet_nearby: false, own_pet_alert: true });
  expect(after.body.quiet_start).toBe('23:30');
  // Someone else's settings are untouched.
  expect((await api().get('/api/notification-settings').set(nikos.auth)).body.kinds.lost_pet_nearby).toBe(true);
});

test.each([
  ['an unknown kind', { kinds: { gossip: false } }],
  ['a kind that cannot be switched off', { kinds: { reminders_changed: false } }],
  ['a switch that is not true or false', { kinds: { offer: 'no' } }],
  ['a time of 25:00', { quiet_start: '25:00' }],
  ['a time that is not a time', { quiet_end: 'morning' }],
  ['kinds that is a list', { kinds: ['offer'] }],
])('%s is refused', async (_label, body) => {
  const res = await api().put('/api/notification-settings').set(maria.auth).send(body);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
});

test('deleting an account removes its devices, settings and queued notifications', async () => {
  await register(maria, good);
  await api().put('/api/notification-settings').set(maria.auth).send({ kinds: { offer: false } });
  await testPool.query(
    "INSERT INTO push_outbox (user_id, kind, title_el, title_en, body_el, body_en, send_after) VALUES ($1, 'pet_shared', 'a', 'a', 'b', 'b', NOW())",
    [maria.id]
  );
  await deleteAccount(testPool, maria.id);
  for (const table of ['devices', 'notification_settings', 'push_outbox']) {
    expect((await testPool.query(`SELECT 1 FROM ${table}`)).rows.length).toBe(0);
  }
});

test('the account export lists the phones registered for notifications, without their tokens', async () => {
  await register(maria, good);
  const res = await api().get('/api/users/me/export').set(maria.auth);
  expect(res.body.devices).toEqual([expect.objectContaining({ platform: 'android', locale: 'el' })]);
  expect(JSON.stringify(res.body)).not.toContain('token-aaa');
  expect(res.body.notification_settings.quiet_start).toBe('22:00');
});
