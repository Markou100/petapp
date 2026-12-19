import request from 'supertest';
import { generateKeyPair, SignJWT, KeyLike } from 'jose';
import { createApp } from '../src/app';
import { setIdentityTestKeys } from '../src/auth/identity';
import { deliver, testOutbox } from '../src/mail/mailer';
import { asyncHandler } from '../src/http/errors';
import { resetDatabase, testPool } from './setup';

const post = (path: string, body: object) => request(createApp()).post(`/api/auth${path}`).send(body);
const PASSWORD = 'correct-horse-9';

function codeFromLastEmail(): string {
  return testOutbox[testOutbox.length - 1].text.match(/\b(\d{6})\b/)![1];
}

let privateKey: KeyLike;
beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  setIdentityTestKeys(async () => pair.publicKey);
});

beforeEach(async () => {
  await resetDatabase();
  testOutbox.length = 0;
});

const google = async (claims: Record<string, unknown>, extra: object = {}) =>
  post('/google', {
    id_token: await new SignJWT({ iss: 'https://accounts.google.com', aud: 'test-google-client', ...claims })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(privateKey),
    ...extra,
  });

describe('malformed request shapes', () => {
  test.each([
    ['/login', { email: ['a@b.co'], password: 'x' }],
    ['/register', { email: ['a@b.co'], password: PASSWORD, accepted_terms: true }],
    ['/forgot-password', { email: ['a@b.co'] }],
    ['/forgot-password', { email: { a: 1 } }],
    ['/login', { email: 'a@b.co', password: ['x'] }],
    ['/register', { email: 'a@b.co', password: { length: 20 }, accepted_terms: true }],
    ['/reset-password', { reset_id: ['x'], code: '123456', password: PASSWORD }],
  ])('%s with %j answers 400 validation_failed', async (path, body) => {
    const res = await post(path, body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
  });

  test('a handler that rejects answers 500 instead of crashing the server', async () => {
    const handler = asyncHandler(async () => {
      throw new Error('boom');
    });
    let passed: unknown;
    await handler({} as any, {} as any, (err?: unknown) => {
      passed = err;
    });
    expect(passed).toBeInstanceOf(Error);
  });
});

describe('the owner can still reset while someone hammers their account', () => {
  beforeEach(async () => {
    await post('/register', { email: 'maria@example.com', password: PASSWORD, accepted_terms: true });
  });

  test('a flood of wrong passwords does not block the reset', async () => {
    for (let i = 0; i < 12; i++) await post('/login', { email: 'maria@example.com', password: 'wrong-password' });
    expect((await post('/login', { email: 'maria@example.com', password: PASSWORD })).status).toBe(429);

    const forgot = await post('/forgot-password', { email: 'maria@example.com' });
    expect(forgot.status).toBe(200);
    const reset = await post('/reset-password', { reset_id: forgot.body.reset_id, code: codeFromLastEmail(), password: 'brand-new-password' });
    expect(reset.status).toBe(200);
    expect(reset.body.token).toBeDefined();
  });

  test("someone else asking for a reset does not kill the owner's code", async () => {
    const mine = await post('/forgot-password', { email: 'maria@example.com' });
    const myCode = codeFromLastEmail();
    await post('/forgot-password', { email: 'maria@example.com' });
    await post('/forgot-password', { email: 'maria@example.com' });
    const reset = await post('/reset-password', { reset_id: mine.body.reset_id, code: myCode, password: 'brand-new-password' });
    expect(reset.status).toBe(200);
  });

  test("wrong guesses against another request do not burn the owner's code", async () => {
    const mine = await post('/forgot-password', { email: 'maria@example.com' });
    const myCode = codeFromLastEmail();
    const theirs = await post('/forgot-password', { email: 'maria@example.com' });
    for (let i = 0; i < 6; i++) {
      await post('/reset-password', { reset_id: theirs.body.reset_id, code: '000000', password: 'brand-new-password' });
    }
    const reset = await post('/reset-password', { reset_id: mine.body.reset_id, code: myCode, password: 'brand-new-password' });
    expect(reset.status).toBe(200);
  });

  test('a code needs its own reset_id: the right code with another id is refused', async () => {
    await post('/forgot-password', { email: 'maria@example.com' });
    const firstCode = codeFromLastEmail();
    const second = await post('/forgot-password', { email: 'maria@example.com' });
    if (codeFromLastEmail() !== firstCode) {
      const res = await post('/reset-password', { reset_id: second.body.reset_id, code: firstCode, password: 'brand-new-password' });
      expect(res.body.code).toBe('invalid_code');
    }
  });

  test('an unknown email also gets a reset_id, so the answer does not reveal the account', async () => {
    const known = await post('/forgot-password', { email: 'maria@example.com' });
    const unknown = await post('/forgot-password', { email: 'nobody@example.com' });
    expect(Object.keys(unknown.body).sort()).toEqual(Object.keys(known.body).sort());
    expect(unknown.body.reset_id).toMatch(/^[0-9a-f-]{36}$/);
    const res = await post('/reset-password', { reset_id: unknown.body.reset_id, code: '123456', password: 'brand-new-password' });
    expect(res.body.code).toBe('invalid_code');
  });

  test('a completed reset kills every other outstanding code', async () => {
    const first = await post('/forgot-password', { email: 'maria@example.com' });
    const firstCode = codeFromLastEmail();
    const second = await post('/forgot-password', { email: 'maria@example.com' });
    const secondCode = codeFromLastEmail();
    await post('/reset-password', { reset_id: second.body.reset_id, code: secondCode, password: 'brand-new-password' });
    const late = await post('/reset-password', { reset_id: first.body.reset_id, code: firstCode, password: 'attacker-password' });
    expect(late.body.code).toBe('invalid_code');
  });
});

describe('social sign-in cannot be used to take over an account', () => {
  test('an unverified provider email does not become the account email', async () => {
    const attacker = await google({ sub: 'attacker', email: 'victim@example.com', email_verified: false }, { accepted_terms: true });
    expect(attacker.status).toBe(200);
    expect(attacker.body.user.email).toBe('google-attacker@users.petapp.invalid');

    // The real owner of the address can still register it, and the attacker is not inside.
    const victim = await post('/register', { email: 'victim@example.com', password: PASSWORD, accepted_terms: true });
    expect(victim.status).toBe(201);
    const again = await google({ sub: 'attacker', email: 'victim@example.com', email_verified: false });
    expect(again.body.user.id).toBe(attacker.body.user.id);
    expect(again.body.user.id).not.toBe(victim.body.user.id);
  });

  test('linking to an account whose email was never proven clears its password and ends its sessions', async () => {
    // Someone registers the victim's address with their own password.
    const squatter = await post('/register', { email: 'victim@example.com', password: 'squatter-password' });
    await post('/register', { email: 'victim@example.com', password: 'squatter-password', accepted_terms: true });
    const squatterLogin = await post('/login', { email: 'victim@example.com', password: 'squatter-password' });
    expect(squatterLogin.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 1100));

    // The victim signs in with Google, which vouches for the address.
    const victim = await google({ sub: 'victim', email: 'victim@example.com', email_verified: true });
    expect(victim.status).toBe(200);

    expect((await post('/login', { email: 'victim@example.com', password: 'squatter-password' })).status).toBe(401);
    const old = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${squatterLogin.body.token}` });
    expect(old.status).toBe(401);
    const mine = await request(createApp()).get('/api/users/me').set({ Authorization: `Bearer ${victim.body.token}` });
    expect(mine.status).toBe(200);
    expect(squatter.status).toBe(400);
  });

  test('an account that proved its email by a reset keeps its password when Google is linked', async () => {
    await post('/register', { email: 'maria@example.com', password: PASSWORD, accepted_terms: true });
    const forgot = await post('/forgot-password', { email: 'maria@example.com' });
    await post('/reset-password', { reset_id: forgot.body.reset_id, code: codeFromLastEmail(), password: 'brand-new-password' });

    const linked = await google({ sub: 'maria', email: 'maria@example.com', email_verified: true });
    expect(linked.status).toBe(200);
    expect((await post('/login', { email: 'maria@example.com', password: 'brand-new-password' })).status).toBe(200);
  });

  test('a new account from a verified provider email is marked as proven', async () => {
    await google({ sub: 'maria', email: 'maria@example.com', email_verified: true }, { accepted_terms: true });
    const row = (await testPool.query("SELECT email_verified_at FROM users WHERE email = 'maria@example.com'")).rows[0];
    expect(row.email_verified_at).toBeInstanceOf(Date);
  });
});

describe('email never falls back to the log outside development', () => {
  const mail = { to: 'a@example.com', subject: 's', text: 'code 123456' };

  test('without SMTP settings, anything but development refuses to send', async () => {
    for (const nodeEnv of ['production', 'staging', '']) {
      await expect(deliver(mail, { nodeEnv })).rejects.toThrow(/SMTP_URL/);
    }
  });

  test('development without SMTP settings logs the message', async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
    try {
      await deliver(mail, { nodeEnv: 'development' });
    } finally {
      spy.mockRestore();
    }
    expect(lines.join('\n')).toContain('123456');
  });
});
