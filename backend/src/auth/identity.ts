import { createRemoteJWKSet, jwtVerify, JWTVerifyGetKey, KeyLike } from 'jose';
import { env } from '../config/env';

export type Provider = 'google' | 'apple';

export interface VerifiedIdentity {
  provider: Provider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
}

export class IdentityError extends Error {
  constructor(public code: 'invalid_token' | 'provider_not_configured', message: string) {
    super(message);
  }
}

type Keys = JWTVerifyGetKey | (() => Promise<KeyLike>);

const PROVIDERS: Record<Provider, { issuers: string[]; keysUrl: string }> = {
  google: {
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    keysUrl: 'https://www.googleapis.com/oauth2/v3/certs',
  },
  apple: {
    issuers: ['https://appleid.apple.com'],
    keysUrl: 'https://appleid.apple.com/auth/keys',
  },
};

const remoteKeys: Partial<Record<Provider, JWTVerifyGetKey>> = {};
let testKeys: Keys | null = null;

// Tests sign their own tokens; this makes the server check against their key.
export function setIdentityTestKeys(keys: Keys | null): void {
  if (env.nodeEnv !== 'test') throw new Error('Test keys can only be set while testing');
  testKeys = keys;
}

interface Options {
  keys?: Keys;
  googleClientIds?: string[];
  appleClientIds?: string[];
}

// Checks a sign-in token from Google or Apple: who signed it, who it is for, and that it has not expired.
export async function verifyIdentityToken(
  provider: Provider,
  token: string,
  options: Options = {}
): Promise<VerifiedIdentity> {
  const audiences =
    provider === 'google'
      ? options.googleClientIds ?? env.googleClientIds
      : options.appleClientIds ?? env.appleClientIds;
  if (audiences.length === 0) {
    throw new IdentityError('provider_not_configured', `${provider} sign-in is not configured`);
  }

  const config = PROVIDERS[provider];
  const keys: Keys =
    options.keys ??
    testKeys ??
    (remoteKeys[provider] ??= createRemoteJWKSet(new URL(config.keysUrl)));

  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys as JWTVerifyGetKey, {
      algorithms: ['RS256'],
      issuer: config.issuers,
      audience: audiences,
    }));
  } catch {
    throw new IdentityError('invalid_token', 'The sign-in token was not accepted');
  }

  if (typeof payload.sub !== 'string' || payload.sub === '') {
    throw new IdentityError('invalid_token', 'The sign-in token has no subject');
  }

  const email = typeof payload.email === 'string' && payload.email !== '' ? payload.email.trim().toLowerCase() : null;
  const emailVerified = email !== null && (payload.email_verified === true || payload.email_verified === 'true');

  return { provider, subject: payload.sub, email, emailVerified };
}
