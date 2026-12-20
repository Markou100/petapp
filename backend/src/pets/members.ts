import { Pool, PoolClient } from 'pg';
import { PetRole, withPetLocked } from './access';

export const MAX_MEMBERS = 10;

export class MemberError extends Error {
  constructor(public code: 'last_owner' | 'not_found') {
    super(code);
  }
}

export async function listMembers(pool: Pool, petId: string) {
  const result = await pool.query(
    `SELECT m.user_id, m.role, m.created_at, u.name, u.email
     FROM pet_members m JOIN users u ON u.id = m.user_id
     WHERE m.pet_id = $1 ORDER BY m.created_at`,
    [petId]
  );
  return result.rows;
}

// An invitation is only as good as the person who made it: when they stop being
// an owner of the pet, the codes they handed out stop working.
export async function revokeInvitationsBy(client: PoolClient, petId: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE pet_invitations SET revoked_at = NOW()
     WHERE pet_id = $1 AND created_by = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
    [petId, userId]
  );
}

// What a person set up as an owner ends when they stop being one: the vet links they made
// stop for good (they do not come back if the person is made an owner again), and a phone
// number they chose to show on the collar page comes down.
async function endOwnerExtras(client: PoolClient, petId: string, userId: string): Promise<void> {
  await client.query('UPDATE vet_codes SET cancelled_at = NOW() WHERE pet_id = $1 AND created_by = $2 AND cancelled_at IS NULL', [petId, userId]);
  await client.query('UPDATE pets SET collar_phone = NULL, collar_phone_by = NULL WHERE id = $1 AND collar_phone_by = $2', [petId, userId]);
}

async function requireAnOwner(client: PoolClient, petId: string): Promise<void> {
  const owners = await client.query("SELECT 1 FROM pet_members WHERE pet_id = $1 AND role = 'owner' LIMIT 1", [petId]);
  if (owners.rows.length === 0) throw new MemberError('last_owner');
}

// Removes a member; `actorId` is who asks. Someone leaving passes their own id for both,
// which needs only `view`; removing another person needs `manage`. A pet always keeps an owner.
export async function removeMember(pool: Pool, petId: string, actorId: string, userId: string): Promise<void> {
  await withPetLocked(pool, petId, actorId, actorId === userId ? 'view' : 'manage', async (client) => {
    const removed = await client.query('DELETE FROM pet_members WHERE pet_id = $1 AND user_id = $2 RETURNING user_id', [
      petId,
      userId,
    ]);
    if (removed.rows.length === 0) throw new MemberError('not_found');
    await requireAnOwner(client, petId);

    await revokeInvitationsBy(client, petId, userId);
    await endOwnerExtras(client, petId, userId);
  });
}

export async function setMemberRole(pool: Pool, petId: string, actorId: string, userId: string, role: PetRole): Promise<void> {
  await withPetLocked(pool, petId, actorId, 'manage', async (client) => {
    const updated = await client.query(
      'UPDATE pet_members SET role = $3 WHERE pet_id = $1 AND user_id = $2 RETURNING user_id',
      [petId, userId, role]
    );
    if (updated.rows.length === 0) throw new MemberError('not_found');
    await requireAnOwner(client, petId);

    if (role !== 'owner') {
      await revokeInvitationsBy(client, petId, userId);
      await endOwnerExtras(client, petId, userId);
    }
  });
}
