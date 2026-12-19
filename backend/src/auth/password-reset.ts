import crypto from 'crypto';
import { Pool, PoolClient } from 'pg';
import { Mail } from '../mail/mailer';

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

// Creates a 6-digit code for the user and returns it with the id of this reset request.
// Only the code's hash is stored. Earlier requests stay valid: whoever asks again
// must not be able to cancel a code the owner is about to use.
export async function createResetCode(pool: Pool, userId: string): Promise<{ resetId: string; code: string }> {
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const inserted = await pool.query(
    `INSERT INTO password_reset_codes (user_id, code_hash, expires_at)
     VALUES ($1, $2, NOW() + make_interval(mins => $3)) RETURNING id`,
    [userId, hashCode(code), CODE_MINUTES]
  );
  return { resetId: inserted.rows[0].id, code };
}

// Checks the code of one reset request. Wrong guesses count against that request only.
// Runs on the caller's connection so the password change can share its transaction.
export async function consumeResetCode(
  client: PoolClient,
  resetId: string,
  code: string
): Promise<{ outcome: 'ok'; userId: string } | { outcome: 'invalid' | 'expired' }> {
  const found = await client.query(
    `SELECT id, user_id, code_hash, attempts, expires_at < NOW() AS expired
     FROM password_reset_codes
     WHERE id = $1 AND used_at IS NULL
     FOR UPDATE`,
    [resetId]
  );
  const row = found.rows[0];
  if (!row || row.attempts >= MAX_ATTEMPTS) return { outcome: 'invalid' };

  const given = Buffer.from(hashCode(code));
  const stored = Buffer.from(row.code_hash);
  const matches = given.length === stored.length && crypto.timingSafeEqual(given, stored);

  if (!matches) {
    await client.query('UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    return { outcome: 'invalid' };
  }
  if (row.expired) return { outcome: 'expired' };

  // One successful reset ends every outstanding request for this account.
  await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [
    row.user_id,
  ]);
  return { outcome: 'ok', userId: row.user_id };
}

export function resetEmail(to: string, code: string): Mail {
  return {
    to,
    subject: 'PetApp: κωδικός επαναφοράς / reset code',
    text: [
      `Ο κωδικός επαναφοράς σας για το PetApp είναι: ${code}`,
      `Ισχύει για ${CODE_MINUTES} λεπτά. Πληκτρολογήστε τον στην εφαρμογή για να ορίσετε νέο κωδικό πρόσβασης.`,
      'Αν δεν ζητήσατε εσείς επαναφορά, αγνοήστε αυτό το μήνυμα· ο κωδικός πρόσβασής σας δεν αλλάζει.',
      '',
      '---',
      '',
      `Your PetApp reset code is: ${code}`,
      `It is valid for ${CODE_MINUTES} minutes. Type it into the app to set a new password.`,
      'If you did not ask for a reset, ignore this message; your password stays the same.',
    ].join('\n'),
  };
}
