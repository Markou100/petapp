import { Pool } from 'pg';
import { env } from '../config/env';
import { VerifiedIdentity } from './identity';

export class SocialError extends Error {
  constructor(public code: 'terms_required' | 'email_unverified', message: string) {
    super(message);
  }
}

interface User {
  id: string;
  email: string;
  role: string;
}

// Finds the account for a verified Google or Apple identity, links it to an
// existing account with the same verified email, or creates a new one.
export async function signInWithIdentity(
  pool: Pool,
  identity: VerifiedIdentity,
  input: { acceptedTerms: boolean; locale?: string }
): Promise<{ user: User; created: boolean }> {
  const known = await pool.query(
    `SELECT u.id, u.email, u.role FROM user_identities i JOIN users u ON u.id = i.user_id
     WHERE i.provider = $1 AND i.subject = $2`,
    [identity.provider, identity.subject]
  );
  if (known.rows[0]) return { user: known.rows[0], created: false };

  if (identity.email) {
    const byEmail = await pool.query('SELECT id, email, role FROM users WHERE lower(email) = $1', [identity.email]);
    if (byEmail.rows[0]) {
      // Linking on an unverified address would let anyone claim someone else's account.
      if (!identity.emailVerified) {
        throw new SocialError('email_unverified', 'This email already has an account; sign in with its password');
      }
      await pool.query(
        'INSERT INTO user_identities (user_id, provider, subject, email) VALUES ($1, $2, $3, $4)',
        [byEmail.rows[0].id, identity.provider, identity.subject, identity.email]
      );
      return { user: byEmail.rows[0], created: false };
    }
  }

  if (!input.acceptedTerms) {
    throw new SocialError('terms_required', 'The privacy terms must be accepted');
  }

  const email = identity.email ?? `${identity.provider}-${identity.subject}@users.petapp.invalid`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      `INSERT INTO users (email, password, role, terms_accepted_at, terms_version, locale)
       VALUES ($1, NULL, 'owner', NOW(), $2, $3) RETURNING id, email, role`,
      [email, env.termsVersion, input.locale || null]
    );
    await client.query(
      'INSERT INTO user_identities (user_id, provider, subject, email) VALUES ($1, $2, $3, $4)',
      [created.rows[0].id, identity.provider, identity.subject, identity.email]
    );
    await client.query('COMMIT');
    return { user: created.rows[0], created: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
