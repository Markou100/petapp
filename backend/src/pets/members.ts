import { Pool, PoolClient } from 'pg';
import { PetRole } from './access';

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

// Runs a change to a pet's members while holding the pet, so two changes at once
// cannot both pass the "still has an owner" check and leave the pet with none.
async function withPetLocked<T>(pool: Pool, petId: string, change: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM pets WHERE id = $1 FOR UPDATE', [petId]);
    const result = await change(client);

    const owners = await client.query("SELECT 1 FROM pet_members WHERE pet_id = $1 AND role = 'owner' LIMIT 1", [petId]);
    if (owners.rows.length === 0) throw new MemberError('last_owner');

    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// Removes a member (also used when someone leaves). A pet always keeps at least one owner.
export async function removeMember(pool: Pool, petId: string, userId: string): Promise<void> {
  await withPetLocked(pool, petId, async (client) => {
    const removed = await client.query('DELETE FROM pet_members WHERE pet_id = $1 AND user_id = $2 RETURNING user_id', [
      petId,
      userId,
    ]);
    if (removed.rows.length === 0) throw new MemberError('not_found');
  });
}

export async function setMemberRole(pool: Pool, petId: string, userId: string, role: PetRole): Promise<void> {
  await withPetLocked(pool, petId, async (client) => {
    const updated = await client.query(
      'UPDATE pet_members SET role = $3 WHERE pet_id = $1 AND user_id = $2 RETURNING user_id',
      [petId, userId, role]
    );
    if (updated.rows.length === 0) throw new MemberError('not_found');
  });
}
