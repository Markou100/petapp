import crypto from 'crypto';
import { Pool } from 'pg';
import { PetRole } from './access';
import { MAX_MEMBERS } from './members';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, which people confuse
const CODE_LENGTH = 12;
const DAYS_VALID = 7;
export const MAX_OPEN_INVITATIONS = 10;

export class InvitationError extends Error {
  constructor(public code: 'invalid_invitation' | 'already_member' | 'too_many') {
    super(code);
  }
}

// What a person may have typed: any case, with or without dashes or spaces.
export function normaliseCode(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(normaliseCode(code)).digest('hex');
}

function newCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return code;
}

const display = (code: string) => code.match(/.{4}/g)!.join('-');

// Creates an invitation and returns its code. The code is shown once; only its hash is kept.
export async function createInvitation(pool: Pool, petId: string, createdBy: string, role: PetRole) {
  const open = await pool.query(
    'SELECT count(*)::int AS n FROM pet_invitations WHERE pet_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()',
    [petId]
  );
  if (open.rows[0].n >= MAX_OPEN_INVITATIONS) throw new InvitationError('too_many');

  const code = newCode();
  const created = await pool.query(
    `INSERT INTO pet_invitations (pet_id, role, code_hash, created_by, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5)) RETURNING id, role, expires_at, created_at`,
    [petId, role, hashCode(code), createdBy, DAYS_VALID]
  );
  return { ...created.rows[0], code: display(code) };
}

export async function listInvitations(pool: Pool, petId: string) {
  const result = await pool.query(
    `SELECT id, role, expires_at, created_at FROM pet_invitations
     WHERE pet_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY created_at`,
    [petId]
  );
  return result.rows;
}

export async function revokeInvitation(pool: Pool, petId: string, invitationId: string): Promise<boolean> {
  const result = await pool.query(
    'UPDATE pet_invitations SET revoked_at = NOW() WHERE id = $1 AND pet_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id',
    [invitationId, petId]
  );
  return result.rows.length > 0;
}

// Joins the pet an invitation code is for. A wrong, used, expired or revoked code all fail the same way.
export async function acceptInvitation(pool: Pool, userId: string, code: string): Promise<{ pet_id: string; role: PetRole }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const found = await client.query(
      `SELECT id, pet_id, role FROM pet_invitations
       WHERE code_hash = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
       FOR UPDATE`,
      [hashCode(code)]
    );
    const invitation = found.rows[0];
    if (!invitation) throw new InvitationError('invalid_invitation');

    await client.query('SELECT id FROM pets WHERE id = $1 FOR UPDATE', [invitation.pet_id]);
    const members = await client.query('SELECT user_id FROM pet_members WHERE pet_id = $1', [invitation.pet_id]);
    if (members.rows.some((m) => m.user_id === userId)) throw new InvitationError('already_member');
    if (members.rows.length >= MAX_MEMBERS) throw new InvitationError('too_many');

    await client.query('INSERT INTO pet_members (pet_id, user_id, role) VALUES ($1, $2, $3)', [
      invitation.pet_id,
      userId,
      invitation.role,
    ]);
    await client.query('UPDATE pet_invitations SET accepted_by = $1, accepted_at = NOW() WHERE id = $2', [
      userId,
      invitation.id,
    ]);
    await client.query('COMMIT');
    return { pet_id: invitation.pet_id, role: invitation.role };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
