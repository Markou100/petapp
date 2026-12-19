import { generateKeyPair, SignJWT, KeyLike } from 'jose';
import { verifyIdentityToken, IdentityError } from '../src/auth/identity';

const GOOGLE_AUD = 'test-google-client';
const APPLE_AUD = 'gr.petapp.test';

let privateKey: KeyLike;
let publicKey: KeyLike;
let otherPrivateKey: KeyLike;

beforeAll(async () => {
  ({ privateKey, publicKey } = await generateKeyPair('RS256'));
  ({ privateKey: otherPrivateKey } = await generateKeyPair('RS256'));
});

function token(claims: Record<string, unknown>, options: { key?: KeyLike; expiresIn?: string } = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt()
    .setExpirationTime(options.expiresIn || '10m')
    .sign(options.key || privateKey);
}

const googleClaims = {
  iss: 'https://accounts.google.com',
  aud: GOOGLE_AUD,
  sub: 'google-123',
  email: 'Maria@Example.com',
  email_verified: true,
};

const opts = () => ({ keys: async () => publicKey, googleClientIds: [GOOGLE_AUD], appleClientIds: [APPLE_AUD] });

test('accepts a well-formed Google token', async () => {
  const identity = await verifyIdentityToken('google', await token(googleClaims), opts());
  expect(identity).toEqual({ provider: 'google', subject: 'google-123', email: 'maria@example.com', emailVerified: true });
});

test('accepts the short form of the Google issuer', async () => {
  const identity = await verifyIdentityToken('google', await token({ ...googleClaims, iss: 'accounts.google.com' }), opts());
  expect(identity.subject).toBe('google-123');
});

test('refuses a token for another audience', async () => {
  await expect(verifyIdentityToken('google', await token({ ...googleClaims, aud: 'someone-else' }), opts())).rejects.toThrow(IdentityError);
});

test('refuses an expired token', async () => {
  const expired = await new SignJWT(googleClaims)
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
    .sign(privateKey);
  await expect(verifyIdentityToken('google', expired, opts())).rejects.toThrow(IdentityError);
});

test('refuses a token signed by another key', async () => {
  await expect(verifyIdentityToken('google', await token(googleClaims, { key: otherPrivateKey }), opts())).rejects.toThrow(IdentityError);
});

test('refuses the wrong issuer', async () => {
  await expect(verifyIdentityToken('google', await token({ ...googleClaims, iss: 'https://evil.example' }), opts())).rejects.toThrow(IdentityError);
  await expect(verifyIdentityToken('apple', await token({ ...googleClaims, aud: APPLE_AUD }), opts())).rejects.toThrow(IdentityError);
});

test('refuses an HS256 token', async () => {
  const hs = await new SignJWT(googleClaims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode('a-shared-secret-a-shared-secret-1234'));
  await expect(verifyIdentityToken('google', hs, opts())).rejects.toThrow(IdentityError);
});

test('refuses a token without a subject, and garbage', async () => {
  const { sub, ...noSub } = googleClaims;
  await expect(verifyIdentityToken('google', await token(noSub), opts())).rejects.toThrow(IdentityError);
  await expect(verifyIdentityToken('google', 'not-a-token', opts())).rejects.toThrow(IdentityError);
});

test("reads Apple's string email_verified", async () => {
  const apple = await token({ iss: 'https://appleid.apple.com', aud: APPLE_AUD, sub: 'apple-9', email: 'x@privaterelay.appleid.com', email_verified: 'true' });
  const identity = await verifyIdentityToken('apple', apple, opts());
  expect(identity).toEqual({ provider: 'apple', subject: 'apple-9', email: 'x@privaterelay.appleid.com', emailVerified: true });
});

test('a token without an email is accepted with a null email', async () => {
  const apple = await token({ iss: 'https://appleid.apple.com', aud: APPLE_AUD, sub: 'apple-10' });
  const identity = await verifyIdentityToken('apple', apple, opts());
  expect(identity.email).toBeNull();
  expect(identity.emailVerified).toBe(false);
});

test('refuses everything when no client IDs are configured', async () => {
  const err = await verifyIdentityToken('google', await token(googleClaims), { ...opts(), googleClientIds: [] }).catch((e) => e);
  expect(err).toBeInstanceOf(IdentityError);
  expect(err.code).toBe('provider_not_configured');
});
