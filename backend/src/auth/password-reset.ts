import crypto from 'crypto';
import { Pool, PoolClient } from 'pg';
import { Mail } from '../mail/mailer';

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

// Creates a 6-digit code for the user. Only its hash is stored, and any earlier code stops working.
export async function createResetCode(pool: Pool, userId: string): Promise<string> {
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [userId]);
    await client.query(
      `INSERT INTO password_reset_codes (user_id, code_hash, expires_at)
       VALUES ($1, $2, NOW() + make_interval(mins => $3))`,
      [userId, hashCode(code), CODE_MINUTES]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  return code;
}

// Checks a code and, when it is right, marks it used. Runs on the caller's
// connection so the password change can share its transaction.
export async function consumeResetCode(
  client: PoolClient,
  userId: string,
  code: string
): Promise<'ok' | 'invalid' | 'expired'> {
  const found = await client.query(
    `SELECT id, code_hash, attempts, expires_at < NOW() AS expired
     FROM password_reset_codes
     WHERE user_id = $1 AND used_at IS NULL
     ORDER BY created_at DESC LIMIT 1
     FOR UPDATE`,
    [userId]
  );
  const row = found.rows[0];
  if (!row || row.attempts >= MAX_ATTEMPTS) return 'invalid';

  const given = Buffer.from(hashCode(code));
  const stored = Buffer.from(row.code_hash);
  const matches = given.length === stored.length && crypto.timingSafeEqual(given, stored);

  if (!matches) {
    await client.query('UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    return 'invalid';
  }
  if (row.expired) return 'expired';

  await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE id = $1', [row.id]);
  return 'ok';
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
