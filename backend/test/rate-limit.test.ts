import request from 'supertest';
import type { Request, Response } from 'express';
import { createApp } from '../src/app';
import { rateLimit, resetRateLimits } from '../src/middleware/rateLimit';
import { resetDatabase } from './setup';

beforeAll(resetDatabase);

function fakeCall(handler: ReturnType<typeof rateLimit>, req: Partial<Request>) {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as any,
    setHeader(name: string, value: any) { this.headers[name] = String(value); },
    status(code: number) { this.statusCode = code; return this; },
    json(body: any) { this.body = body; return this; },
  };
  let passed = false;
  return handler(req as Request, res as Response, () => { passed = true; }).then(() => ({ passed, res }));
}

const loginByEmail = () =>
  rateLimit({
    name: 'test-login-email',
    limit: 10,
    windowSeconds: 900,
    key: (req) => (typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : null),
  });

test('the 11th sign-in attempt for one email is refused whatever address it comes from', async () => {
  const limiter = loginByEmail();
  for (let i = 1; i <= 10; i++) {
    const { passed } = await fakeCall(limiter, { ip: `10.0.0.${i}`, body: { email: 'Victim@Example.com' } });
    expect(passed).toBe(true);
  }
  const { passed, res } = await fakeCall(limiter, { ip: '10.0.0.99', body: { email: 'victim@example.com' } });
  expect(passed).toBe(false);
  expect(res.statusCode).toBe(429);
  expect(res.body.code).toBe('rate_limited');
});

test('a refused attempt carries Retry-After in seconds', async () => {
  const limiter = loginByEmail();
  for (let i = 0; i < 10; i++) await fakeCall(limiter, { body: { email: 'a@example.com' } });
  const { res } = await fakeCall(limiter, { body: { email: 'a@example.com' } });
  const retryAfter = Number(res.headers['Retry-After']);
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(900);
});

test('attempts for another email are not affected', async () => {
  const limiter = loginByEmail();
  for (let i = 0; i < 11; i++) await fakeCall(limiter, { body: { email: 'a@example.com' } });
  const { passed } = await fakeCall(limiter, { body: { email: 'b@example.com' } });
  expect(passed).toBe(true);
});

test('the window expires', async () => {
  vi.useFakeTimers();
  try {
    const limiter = loginByEmail();
    for (let i = 0; i < 11; i++) await fakeCall(limiter, { body: { email: 'a@example.com' } });
    vi.advanceTimersByTime(901 * 1000);
    const { passed } = await fakeCall(limiter, { body: { email: 'a@example.com' } });
    expect(passed).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test('a null key skips the limit', async () => {
  const limiter = loginByEmail();
  for (let i = 0; i < 20; i++) {
    const { passed } = await fakeCall(limiter, { body: {} });
    expect(passed).toBe(true);
  }
});

test('the sign-in endpoint refuses the 11th attempt for one email', async () => {
  await resetRateLimits();
  const app = createApp();
  let last;
  for (let i = 0; i < 11; i++) {
    last = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password' });
  }
  expect(last!.status).toBe(429);
  expect(last!.body.code).toBe('rate_limited');
  expect(last!.headers['retry-after']).toBeDefined();
});
