import { Response, Router } from 'express';
import { pool } from '../config/db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { validate, validateParam } from '../middleware/validate';
import { rateLimit } from '../middleware/rateLimit';
import { asyncHandler, sendError } from '../http/errors';
import { AccessError, PetRequest, requirePet, sendAccessError } from './access';
import { listMembers, MemberError, removeMember, setMemberRole } from './members';
import { acceptInvitation, createInvitation, InvitationError, listInvitations, revokeInvitation } from './invitations';

const ROLES = ['owner', 'carer'];

function sendMemberError(res: Response, error: unknown) {
  if (error instanceof AccessError) return sendAccessError(res, error);
  if (error instanceof MemberError) {
    return error.code === 'last_owner'
      ? sendError(res, 400, 'last_owner', 'A pet must keep at least one owner')
      : sendError(res, 404, 'not_found', 'Not found');
  }
  throw error;
}

// Routes under /api/pets/:petId
export const petSharingRouter = Router({ mergeParams: true });

petSharingRouter.get(
  '/members',
  requirePet('view'),
  asyncHandler(async (req: PetRequest, res) => {
    const members = await listMembers(pool, req.petId!);
    // Email addresses are for the people who manage the pet.
    res.json(req.petRole === 'owner' ? members : members.map(({ email, ...rest }) => rest));
  })
);

petSharingRouter.post(
  '/members/leave',
  requirePet('view'),
  asyncHandler(async (req: PetRequest, res) => {
    try {
      await removeMember(pool, req.petId!, req.userId!, req.userId!);
      res.status(204).send();
    } catch (error) {
      sendMemberError(res, error);
    }
  })
);

petSharingRouter.delete(
  '/members/:userId',
  validateParam('userId', 'uuid'),
  requirePet('manage'),
  asyncHandler(async (req: PetRequest, res) => {
    try {
      await removeMember(pool, req.petId!, req.userId!, req.params.userId);
      res.status(204).send();
    } catch (error) {
      sendMemberError(res, error);
    }
  })
);

petSharingRouter.put(
  '/members/:userId',
  validateParam('userId', 'uuid'),
  requirePet('manage'),
  validate([{ field: 'role', required: true, type: 'enum', enum: ROLES }]),
  asyncHandler(async (req: PetRequest, res) => {
    try {
      await setMemberRole(pool, req.petId!, req.userId!, req.params.userId, req.body.role);
      res.json({ user_id: req.params.userId, role: req.body.role });
    } catch (error) {
      sendMemberError(res, error);
    }
  })
);

petSharingRouter.get(
  '/invitations',
  requirePet('manage'),
  asyncHandler(async (req: PetRequest, res) => {
    res.json(await listInvitations(pool, req.petId!));
  })
);

petSharingRouter.post(
  '/invitations',
  requirePet('manage'),
  validate([{ field: 'role', required: true, type: 'enum', enum: ROLES }]),
  asyncHandler(async (req: PetRequest, res) => {
    try {
      res.status(201).json(await createInvitation(pool, req.petId!, req.userId!, req.body.role));
    } catch (error) {
      if (error instanceof AccessError) return sendAccessError(res, error);
      if (error instanceof InvitationError) {
        return sendError(res, 400, 'validation_failed', 'This pet already has the most open invitations allowed');
      }
      throw error;
    }
  })
);

petSharingRouter.delete(
  '/invitations/:invitationId',
  validateParam('invitationId', 'uuid'),
  requirePet('manage'),
  asyncHandler(async (req: PetRequest, res) => {
    const revoked = await revokeInvitation(pool, req.petId!, req.params.invitationId);
    if (!revoked) return sendError(res, 404, 'not_found', 'Not found');
    res.status(204).send();
  })
);

// Routes under /api/invitations
export const invitationsRouter = Router();

const acceptLimit = rateLimit({
  name: 'invitation-accept',
  limit: 10,
  windowSeconds: 3600,
  key: (req) => (req as AuthRequest).userId || null,
});

invitationsRouter.post(
  '/accept',
  authMiddleware,
  acceptLimit,
  validate([{ field: 'code', required: true, type: 'string', maxLength: 40 }]),
  asyncHandler(async (req: AuthRequest, res) => {
    try {
      res.json(await acceptInvitation(pool, req.userId!, req.body.code));
    } catch (error) {
      if (error instanceof InvitationError) {
        if (error.code === 'already_member') {
          return sendError(res, 400, 'already_member', 'You already share this pet');
        }
        if (error.code === 'too_many') {
          return sendError(res, 400, 'validation_failed', 'This pet already has the most members allowed');
        }
        return sendError(res, 400, 'invalid_invitation', 'This invitation code is not valid');
      }
      throw error;
    }
  })
);
