import request from 'supertest';
import { createApp } from '../src/app';
import { testPool } from './setup';

export const PASSWORD = 'correct-horse-9';

export interface TestUser {
  id: string;
  email: string;
  auth: { Authorization: string };
}

export async function newUser(email: string): Promise<TestUser> {
  const res = await request(createApp())
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, accepted_terms: true });
  if (res.status !== 201) throw new Error(`could not register ${email}: ${res.status}`);
  return { id: res.body.user.id, email, auth: { Authorization: `Bearer ${res.body.token}` } };
}

// Creates a pet straight in the database with the given owner.
export async function addPet(ownerId: string, name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const keys = Object.keys(extra);
  const cols = ['name', 'species', ...keys].join(', ');
  const params = ['$1', "'dog'", ...keys.map((_, i) => `$${i + 2}`)].join(', ');
  const pet = await testPool.query(`INSERT INTO pets (${cols}) VALUES (${params}) RETURNING id`, [
    name,
    ...keys.map((k) => extra[k]),
  ]);
  await addMember(pet.rows[0].id, ownerId, 'owner');
  return pet.rows[0].id;
}

export async function addMember(petId: string, userId: string, role: 'owner' | 'carer'): Promise<void> {
  await testPool.query('INSERT INTO pet_members (pet_id, user_id, role) VALUES ($1, $2, $3)', [petId, userId, role]);
}

// Records a stored file for a pet and returns its id.
export async function addFile(petId: string, storedName: string): Promise<string> {
  const res = await testPool.query(
    "INSERT INTO files (pet_id, stored_name, mime, size_bytes) VALUES ($1, $2, 'image/png', 1) RETURNING id",
    [petId, storedName]
  );
  return res.rows[0].id;
}

export const api = () => request(createApp());
