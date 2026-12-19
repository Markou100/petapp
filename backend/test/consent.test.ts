import request from 'supertest';
import { createApp } from '../src/app';
import { resetDatabase, testPool } from './setup';

beforeAll(resetDatabase);

const register = (body: object) => request(createApp()).post('/api/auth/register').send(body);

async function userCount(email: string): Promise<number> {
  const res = await testPool.query('SELECT count(*)::int AS n FROM users WHERE lower(email) = lower($1)', [email]);
  return res.rows[0].n;
}

test('registering without accepted_terms answers 400 terms_required and creates no user', async () => {
  const res = await register({ email: 'a@example.com', password: 'correct-horse-9' });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('terms_required');
  expect(await userCount('a@example.com')).toBe(0);
});

test('accepted_terms must be the boolean true', async () => {
  for (const value of ['true', 1, 'yes', false, null]) {
    const res = await register({ email: 'a@example.com', password: 'correct-horse-9', accepted_terms: value });
    expect(res.body.code).toBe('terms_required');
  }
  expect(await userCount('a@example.com')).toBe(0);
});

test('registering with accepted_terms stores the time, the terms version and the language', async () => {
  const res = await register({ email: 'a@example.com', password: 'correct-horse-9', accepted_terms: true, locale: 'el' });
  expect(res.status).toBe(201);
  const row = (await testPool.query("SELECT terms_accepted_at, terms_version, locale FROM users WHERE email = 'a@example.com'")).rows[0];
  expect(row.terms_accepted_at).toBeInstanceOf(Date);
  expect(Date.now() - row.terms_accepted_at.getTime()).toBeLessThan(60000);
  expect(row.terms_version).toBe('2026-12');
  expect(row.locale).toBe('el');
});

test('an unsupported language is refused', async () => {
  const res = await register({ email: 'x@example.com', password: 'correct-horse-9', accepted_terms: true, locale: 'de' });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
});

test('a 7-character password answers 400 weak_password', async () => {
  const res = await register({ email: 'b@example.com', password: '1234567', accepted_terms: true });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('weak_password');
  expect(await userCount('b@example.com')).toBe(0);
});

test('an 8-character password is accepted', async () => {
  const res = await register({ email: 'c@example.com', password: '12345678', accepted_terms: true });
  expect(res.status).toBe(201);
});

test('two emails differing only in case cannot both register', async () => {
  const res = await register({ email: 'A@Example.com', password: 'correct-horse-9', accepted_terms: true });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('email_taken');
  expect(await userCount('a@example.com')).toBe(1);
});

test('the database itself refuses a second email differing only in case', async () => {
  await expect(
    testPool.query("INSERT INTO users (email, password) VALUES ('C@EXAMPLE.COM', 'x')")
  ).rejects.toThrow();
});
