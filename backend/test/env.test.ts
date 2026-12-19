import { loadEnv } from '../src/config/env';

const good = { DATABASE_URL: 'postgresql://x/y', JWT_SECRET: 'a'.repeat(32) };

test('accepts a complete configuration with defaults', () => {
  expect(loadEnv(good)).toMatchObject({ port: 3000, corsOrigins: [], redisUrl: undefined });
});

test('names every missing setting in one error', () => {
  expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
});

test('rejects a short secret and the example secret', () => {
  expect(() => loadEnv({ ...good, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  expect(() => loadEnv({ ...good, JWT_SECRET: 'your-super-secret-jwt-key-change-in-production' })).toThrow(/JWT_SECRET/);
});

test('splits CORS origins and trims them', () => {
  expect(loadEnv({ ...good, CORS_ORIGINS: 'http://a.gr, http://b.gr' }).corsOrigins).toEqual(['http://a.gr', 'http://b.gr']);
});

test('rejects a port that is not a number', () => {
  expect(() => loadEnv({ ...good, PORT: 'abc' })).toThrow(/PORT/);
});

test('TRUST_PROXY defaults to 0 and rejects non-numbers', () => {
  expect(loadEnv(good).trustProxy).toBe(0);
  expect(loadEnv({ ...good, TRUST_PROXY: '1' }).trustProxy).toBe(1);
  expect(() => loadEnv({ ...good, TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
});
