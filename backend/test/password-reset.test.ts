import request from 'supertest';
import { createApp } from '../src/app';
import { testOutbox } from '../src/mail/mailer';
import { resetDatabase, testPool } from './setup';

const EMAIL = 'maria@example.com';
const OLD = 'correct-horse-9';
const NEW = 'brand-new-password';

const post = (path: string, body: object) => request(createApp()).post(`/api/auth${path}`).send(body);

function lastCode(): string {
  const text = testOutbox[testOutbox.length - 1].text;
  const match = text.match(/\b(\d{6})\b/);
  if (!match) throw new Error('no code in email');
  return match[1];
}

function wrongCodeFor(code: string): string {
  return code === '000000' ? '111111' : '000000';
}

let oldToken: string;

beforeEach(async () => {
  await resetDatabase();
  testOutbox.length = 0;
  const reg = await post('/register', { email: EMAIL, password: OLD, accepted_terms: true });
  oldToken = reg.body.token;
});

test('forgot-password answers the same for a known and an unknown email', async () => {
  const known = await post('/forgot-password', { email: EMAIL });
  const unknown = await post('/forgot-password', { email: 'nobody@example.com' });
  expect(known.status).toBe(200);
  expect(unknown.status).toBe(200);
  expect(unknown.body).toEqual(known.body);
  expect(testOutbox.map((m) => m.to)).toEqual([EMAIL]);
});

test('the emailed code resets the password and returns a working session', async () => {
  await post('/forgot-password', { email: EMAIL });
  const res = await post('/reset-password', { email: EMAIL, code: lastCode(), password: NEW });
  expect(res.status).toBe(200);
  expect(res.body.user.email).toBe(EMAIL);
  const me = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${res.body.token}` });
  expect(me.status).toBe(200);
});

test('the old password no longer works and the new one does', async () => {
  await post('/forgot-password', { email: EMAIL });
  await post('/reset-password', { email: EMAIL, code: lastCode(), password: NEW });
  expect((await post('/login', { email: EMAIL, password: OLD })).status).toBe(401);
  expect((await post('/login', { email: EMAIL, password: NEW })).status).toBe(200);
});

test('a session issued before the reset is refused with 401 invalid_token', async () => {
  // Token times have one-second resolution; make sure the reset lands in a later second.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await post('/forgot-password', { email: EMAIL });
  await post('/reset-password', { email: EMAIL, code: lastCode(), password: NEW });
  const me = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${oldToken}` });
  expect(me.status).toBe(401);
  expect(me.body.code).toBe('invalid_token');
  const pets = await request(createApp()).get('/api/stores/favorites/discounts').set({ Authorization: `Bearer ${oldToken}` });
  expect(pets.status).toBe(401);
});

test('a wrong code answers 400 invalid_code', async () => {
  await post('/forgot-password', { email: EMAIL });
  const res = await post('/reset-password', { email: EMAIL, code: wrongCodeFor(lastCode()), password: NEW });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('invalid_code');
});

test('an unknown email on reset answers exactly like a wrong code', async () => {
  await post('/forgot-password', { email: EMAIL });
  const wrong = await post('/reset-password', { email: EMAIL, code: wrongCodeFor(lastCode()), password: NEW });
  const unknown = await post('/reset-password', { email: 'nobody@example.com', code: '123456', password: NEW });
  expect(unknown.status).toBe(wrong.status);
  expect(unknown.body).toEqual(wrong.body);
});

test('after 5 wrong codes the right code is refused too', async () => {
  await post('/forgot-password', { email: EMAIL });
  const code = lastCode();
  for (let i = 0; i < 5; i++) {
    await post('/reset-password', { email: EMAIL, code: wrongCodeFor(code), password: NEW });
  }
  const res = await post('/reset-password', { email: EMAIL, code, password: NEW });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('invalid_code');
  expect((await post('/login', { email: EMAIL, password: OLD })).status).toBe(200);
});

test('a code older than 15 minutes answers 400 code_expired', async () => {
  await post('/forgot-password', { email: EMAIL });
  await testPool.query("UPDATE password_reset_codes SET expires_at = NOW() - INTERVAL '1 second'");
  const res = await post('/reset-password', { email: EMAIL, code: lastCode(), password: NEW });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('code_expired');
});

test('a new code lasts 15 minutes', async () => {
  await post('/forgot-password', { email: EMAIL });
  const row = (await testPool.query('SELECT expires_at, created_at FROM password_reset_codes')).rows[0];
  const minutes = (row.expires_at.getTime() - row.created_at.getTime()) / 60000;
  expect(minutes).toBeGreaterThan(14.9);
  expect(minutes).toBeLessThan(15.1);
});

test('a code works once', async () => {
  await post('/forgot-password', { email: EMAIL });
  const code = lastCode();
  await post('/reset-password', { email: EMAIL, code, password: NEW });
  const again = await post('/reset-password', { email: EMAIL, code, password: 'yet-another-password' });
  expect(again.status).toBe(400);
  expect(again.body.code).toBe('invalid_code');
});

test('asking again kills the earlier code', async () => {
  await post('/forgot-password', { email: EMAIL });
  const first = lastCode();
  await post('/forgot-password', { email: EMAIL });
  const second = lastCode();
  if (first !== second) {
    const res = await post('/reset-password', { email: EMAIL, code: first, password: NEW });
    expect(res.body.code).toBe('invalid_code');
  }
  const ok = await post('/reset-password', { email: EMAIL, code: second, password: NEW });
  expect(ok.status).toBe(200);
});

test('the code is not stored in clear text', async () => {
  await post('/forgot-password', { email: EMAIL });
  const rows = await testPool.query('SELECT code_hash FROM password_reset_codes');
  expect(rows.rows.length).toBe(1);
  expect(rows.rows[0].code_hash).not.toContain(lastCode());
  expect(rows.rows[0].code_hash.length).toBe(64);
});

test('a short new password answers 400 weak_password and keeps the code usable', async () => {
  await post('/forgot-password', { email: EMAIL });
  const code = lastCode();
  const weak = await post('/reset-password', { email: EMAIL, code, password: 'short' });
  expect(weak.body.code).toBe('weak_password');
  expect((await post('/reset-password', { email: EMAIL, code, password: NEW })).status).toBe(200);
});

test("a deleted user's token is refused", async () => {
  await testPool.query('DELETE FROM users WHERE email = $1', [EMAIL]);
  const me = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${oldToken}` });
  expect(me.status).toBe(401);
  expect(me.body.code).toBe('invalid_token');
});
