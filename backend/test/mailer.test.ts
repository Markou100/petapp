import { loadEnv } from '../src/config/env';
import { resetEmail } from '../src/auth/password-reset';

const good = { DATABASE_URL: 'postgresql://x/y', JWT_SECRET: 'a'.repeat(32) };

test('production settings without SMTP_URL and MAIL_FROM are rejected', () => {
  expect(() => loadEnv({ ...good, NODE_ENV: 'production' })).toThrow(/SMTP_URL[\s\S]*MAIL_FROM/);
});

test('production settings with both are accepted', () => {
  const env = loadEnv({ ...good, NODE_ENV: 'production', SMTP_URL: 'smtp://u:p@mail.example:587', MAIL_FROM: 'PetApp <no-reply@example.gr>', PUBLIC_URL: 'https://petapp.example/' });
  expect(env.publicUrl).toBe('https://petapp.example');
  expect(env.smtpUrl).toBe('smtp://u:p@mail.example:587');
  expect(env.nodeEnv).toBe('production');
});

test('outside production the mail settings are optional', () => {
  expect(loadEnv(good).smtpUrl).toBeUndefined();
});

test('the reset email contains the code and both languages', () => {
  const mail = resetEmail('maria@example.com', '482913');
  expect(mail.to).toBe('maria@example.com');
  expect(mail.text).toContain('482913');
  expect(mail.text).toContain('κωδικός');
  expect(mail.text).toContain('reset code');
  expect(mail.text).toContain('15');
  expect(mail.text).not.toContain('http');
});

test('production needs the public address, and a value that is not an address is refused', () => {
  const production = { ...good, NODE_ENV: 'production', SMTP_URL: 'smtp://u:p@mail.example:587', MAIL_FROM: 'a@b.gr' };
  expect(() => loadEnv(production)).toThrow(/PUBLIC_URL/);
  expect(() => loadEnv({ ...good, PUBLIC_URL: 'petapp.example' })).toThrow(/PUBLIC_URL/);
  expect(loadEnv(good).publicUrl).toBe('http://localhost:3000');
});
