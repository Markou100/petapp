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

  // Only an address the provider vouches for counts as this person's email.
  const provenEmail = identity.email && identity.emailVerified ? identity.email : null;

  if (identity.email) {
    const byEmail = await pool.query(
      'SELECT id, email, role, email_verified_at FROM users WHERE lower(email) = $1',
      [identity.email]
    );
    const existing = byEmail.rows[0];
    if (existing && !provenEmail) {
      // Linking on an unverified address would let anyone claim someone else's account.
      throw new SocialError('email_unverified', 'This email already has an account; sign in with its password');
    }
    if (existing) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (!existing.email_verified_at) {
          // Nobody ever proved they own this address, so whoever set the password may not be
          // its owner. The provider now vouches for this person: the password and old sessions go.
          await client.query(
            `UPDATE users SET password = NULL, tokens_valid_after = date_trunc('second', NOW()),
                    email_verified_at = NOW(), updated_at = NOW() WHERE id = $1`,
            [existing.id]
          );
          await client.query('DELETE FROM devices WHERE user_id = $1', [existing.id]);
          await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [
            existing.id,
          ]);
        }
        await client.query(
          'INSERT INTO user_identities (user_id, provider, subject, email) VALUES ($1, $2, $3, $4)',
          [existing.id, identity.provider, identity.subject, identity.email]
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      return { user: { id: existing.id, email: existing.email, role: existing.role }, created: false };
    }
  }

  if (!input.acceptedTerms) {
    throw new SocialError('terms_required', 'The privacy terms must be accepted');
  }

  // An unverified address is not stored as the account's email: it may belong to someone else.
  const email = provenEmail ?? `${identity.provider}-${identity.subject}@users.petapp.invalid`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      `INSERT INTO users (email, password, role, terms_accepted_at, terms_version, locale, email_verified_at)
       VALUES ($1, NULL, 'owner', NOW(), $2, $3, $4) RETURNING id, email, role`,
      [email, env.termsVersion, input.locale || null, provenEmail ? new Date() : null]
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
