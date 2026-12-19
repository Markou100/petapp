import { NextFunction, Response } from 'express';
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

const RECORD_TABLES = { vaccination: 'vaccinations', history: 'medical_history' } as const;

// Guards a route addressed by the id of one of a pet's records.
export function requireRecord(kind: keyof typeof RECORD_TABLES, permission: Permission, param: string = 'id') {
  return (req: PetRequest, res: Response, next: NextFunction) => {
    pool
      .query(`SELECT pet_id FROM ${RECORD_TABLES[kind]} WHERE id = $1`, [req.params[param]])
      .then((found) => check(req, res, next, found.rows[0]?.pet_id ?? null, permission))
      .catch(next);
  };
}
