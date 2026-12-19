import request from 'supertest';
import { generateKeyPair, SignJWT, KeyLike } from 'jose';
import { createApp } from '../src/app';
import { setIdentityTestKeys } from '../src/auth/identity';
import { resetDatabase, testPool } from './setup';

let privateKey: KeyLike;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  setIdentityTestKeys(async () => pair.publicKey);
});

beforeEach(resetDatabase);

function googleToken(claims: Record<string, unknown>) {
  return new SignJWT({ iss: 'https://accounts.google.com', aud: 'test-google-client', ...claims })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);
}

const google = async (claims: Record<string, unknown>, extra: object = {}) =>
  request(createApp()).post('/api/auth/google').send({ id_token: await googleToken(claims), ...extra });

const users = async () => (await testPool.query('SELECT email, password, role, terms_accepted_at, terms_version FROM users ORDER BY created_at')).rows;

const maria = { sub: 'g-1', email: 'maria@example.com', email_verified: true };

test('a new Google user without accepted_terms gets 409 terms_required and no account', async () => {
  const res = await google(maria);
  expect(res.status).toBe(409);
  expect(res.body.code).toBe('terms_required');
  expect(await users()).toEqual([]);
});

test('with accepted_terms the account is created with consent recorded and no password', async () => {
  const res = await google(maria, { accepted_terms: true, locale: 'el' });
  expect(res.status).toBe(200);
  expect(res.body.user).toMatchObject({ email: 'maria@example.com', role: 'owner' });
  const [row] = await users();
  expect(row.password).toBeNull();
  expect(row.role).toBe('owner');
  expect(row.terms_accepted_at).toBeInstanceOf(Date);
  expect(row.terms_version).toBe('2026-12');
  const me = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${res.body.token}` });
  expect(me.status).toBe(200);
});

test('the same identity signs in again without a second account and without asking for terms', async () => {
  await google(maria, { accepted_terms: true });
  const again = await google(maria);
  expect(again.status).toBe(200);
  expect((await users()).length).toBe(1);
});

test('the identity is found by its subject even if the email changed at the provider', async () => {
  await google(maria, { accepted_terms: true });
  const again = await google({ ...maria, email: 'maria.new@example.com' });
  expect(again.status).toBe(200);
  expect(again.body.user.email).toBe('maria@example.com');
  expect((await users()).length).toBe(1);
});

test('a verified email links to the existing password account, which keeps its password', async () => {
  await request(createApp()).post('/api/auth/register').send({ email: 'maria@example.com', password: 'correct-horse-9', accepted_terms: true });
  const res = await google({ ...maria, email: 'MARIA@example.com' });
  expect(res.status).toBe(200);
  expect((await users()).length).toBe(1);
  const login = await request(createApp()).post('/api/auth/login').send({ email: 'maria@example.com', password: 'correct-horse-9' });
  expect(login.status).toBe(200);
  expect(login.body.user.id).toBe(res.body.user.id);
});

test('an unverified email matching an existing account is refused with 409 email_unverified and nothing is linked', async () => {
  await request(createApp()).post('/api/auth/register').send({ email: 'maria@example.com', password: 'correct-horse-9', accepted_terms: true });
  const res = await google({ ...maria, email_verified: false }, { accepted_terms: true });
  expect(res.status).toBe(409);
  expect(res.body.code).toBe('email_unverified');
  expect((await users()).length).toBe(1);
  expect((await testPool.query('SELECT 1 FROM user_identities')).rows.length).toBe(0);
});

test('a social-only account cannot sign in with a password', async () => {
  await google(maria, { accepted_terms: true });
  for (const password of ['', 'null', 'anything-at-all']) {
    const res = await request(createApp()).post('/api/auth/login').send({ email: 'maria@example.com', password });
    expect([400, 401]).toContain(res.status);
  }
});

test('a token without an email creates an account with a placeholder address', async () => {
  const res = await google({ sub: 'g-2' }, { accepted_terms: true });
  expect(res.status).toBe(200);
  expect(res.body.user.email).toBe('google-g-2@users.petapp.invalid');
});

test('a bad token answers 401 invalid_token', async () => {
  const res = await request(createApp()).post('/api/auth/google').send({ id_token: 'garbage', accepted_terms: true });
  expect(res.status).toBe(401);
  expect(res.body.code).toBe('invalid_token');
});

test('the caller cannot choose a role', async () => {
  const res = await google(maria, { accepted_terms: true, role: 'admin' });
  expect(res.body.user.role).toBe('owner');
});
