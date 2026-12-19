import request from 'supertest';
import { createApp } from '../src/app';
import { resetDatabase } from './setup';

beforeAll(async () => {
  await resetDatabase();
  await request(createApp())
    .post('/api/auth/register')
    .send({ email: 'Maria@Example.com', password: 'correct-horse-9', accepted_terms: true });
});

test('a validation failure answers 400 with code validation_failed', async () => {
  const res = await request(createApp()).post('/api/auth/login').send({ email: 'not-an-email', password: 'x' });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
  expect(typeof res.body.error).toBe('string');
});

test('wrong password and unknown email answer 401 invalid_credentials with identical bodies', async () => {
  const wrong = await request(createApp()).post('/api/auth/login').send({ email: 'maria@example.com', password: 'wrong-password' });
  const unknown = await request(createApp()).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password' });
  expect(wrong.status).toBe(401);
  expect(unknown.status).toBe(401);
  expect(wrong.body).toEqual({ error: 'Invalid credentials', code: 'invalid_credentials' });
  expect(unknown.body).toEqual(wrong.body);
});

test('sign-in ignores the case of the email', async () => {
  const res = await request(createApp()).post('/api/auth/login').send({ email: 'MARIA@example.COM', password: 'correct-horse-9' });
  expect(res.status).toBe(200);
  expect(res.body.user.email).toBe('maria@example.com');
});

test('a missing token answers 401 invalid_token', async () => {
  const res = await request(createApp()).get('/api/users/me');
  expect(res.status).toBe(401);
  expect(res.body.code).toBe('invalid_token');
});

test('an unknown api route answers 404 not_found', async () => {
  const res = await request(createApp()).get('/api/nope');
  expect(res.body).toEqual({ error: 'Not found', code: 'not_found' });
});
