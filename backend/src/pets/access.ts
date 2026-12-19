import { NextFunction, Response } from 'express';
import { Pool, PoolClient } from 'pg';
import { pool } from '../config/db';
import { AuthRequest } from '../middleware/auth';
import { sendError } from '../http/errors';

export type PetRole = 'owner' | 'carer';
export type Permission = 'view' | 'edit' | 'manage';

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export interface PetRequest extends AuthRequest {
  petId?: string;
  petRole?: PetRole;
}

const ALLOWED: Record<PetRole, Permission[]> = {
  // A co-owner is simply another member with this role.
  owner: ['view', 'edit', 'manage'],
  carer: ['view'],
};

export function can(role: PetRole | null, permission: Permission): boolean {
  return role !== null && ALLOWED[role].includes(permission);
}

// The one place that answers "what is this user to this pet".
export async function petRole(db: Queryable, userId: string, petId: string): Promise<PetRole | null> {
  const result = await db.query('SELECT role FROM pet_members WHERE pet_id = $1 AND user_id = $2', [petId, userId]);
  return result.rows[0]?.role ?? null;
}

// Someone who is not a member learns nothing, not even that the pet exists.
async function check(req: PetRequest, res: Response, next: NextFunction, petId: string | null, permission: Permission) {
  const role = petId ? await petRole(pool, req.userId!, petId) : null;
  if (!role) return sendError(res, 404, 'not_found', 'Not found');
  if (!can(role, permission)) return sendError(res, 403, 'forbidden', 'You do not have permission to do this');
  req.petId = petId!;
  req.petRole = role;
  next();
}

// Guards a route addressed by a pet id.
export function requirePet(permission: Permission, param: string = 'petId') {
  return (req: PetRequest, res: Response, next: NextFunction) => {
    check(req, res, next, req.params[param], permission).catch(next);
  };
}

// Guards a route addressed by the id of a timeline entry: the pet is found through the entry.
export function requireEntry(permission: Permission, param: string = 'id') {
  return (req: PetRequest, res: Response, next: NextFunction) => {
    pool
      .query('SELECT pet_id FROM timeline_entries WHERE id = $1', [req.params[param]])
      .then((found) => check(req, res, next, found.rows[0]?.pet_id ?? null, permission))
      .catch(next);
  };
}

// Guards a route addressed by the id of a reminder: the pet is found through the reminder.
export function requireReminder(permission: Permission, param: string = 'id') {
  return (req: PetRequest, res: Response, next: NextFunction) => {
    pool
      .query('SELECT pet_id FROM reminders WHERE id = $1', [req.params[param]])
      .then((found) => check(req, res, next, found.rows[0]?.pet_id ?? null, permission))
      .catch(next);
  };
}

export class AccessError extends Error {
  constructor(public code: 'not_found' | 'forbidden') {
    super(code);
  }
}

export function sendAccessError(res: Response, error: AccessError): Response {
  return error.code === 'forbidden'
    ? sendError(res, 403, 'forbidden', 'You do not have permission to do this')
    : sendError(res, 404, 'not_found', 'Not found');
}

// Runs a change to a pet in one transaction that holds the pet and checks the
// caller's role again at that moment. The route guard above answers early; this is
// what makes the answer still true when the write happens, for example after a
// slow upload during which the caller was removed. Changes to one pet run one at a time.
export async function withPetLocked<T>(
  pool: Pool,
  petId: string,
  userId: string,
  permission: Permission,
  work: (client: PoolClient, role: PetRole) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM pets WHERE id = $1 FOR UPDATE', [petId]);
    const role = await petRole(client, userId, petId);
    if (!role) throw new AccessError('not_found');
    if (!can(role, permission)) throw new AccessError('forbidden');

    const result = await work(client, role);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
