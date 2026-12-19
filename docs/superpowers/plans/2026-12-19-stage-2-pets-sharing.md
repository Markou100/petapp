# Stage 2: Pets and Sharing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give pets their full profile, let several people share one pet, put every read and write of a pet behind one access check, and make uploaded files private.

**Architecture:** A `pet_members` table replaces `pets.owner_id` as the single source of who may touch a pet. One module, `pets/access.ts`, answers "what may this user do with this pet"; every controller asks it. Uploaded files get rows in a `files` table and are served only through an authenticated endpoint that asks the same module. The mobile app gets the new fields, a sharing screen, and images loaded with the owner's session.

**Tech Stack:** Node 20, Express 4, PostgreSQL 15, multer, Vitest, Supertest; Flutter with the existing packages.

**Spec:** `SCOPE.md` (Owner: Pets, Sharing a pet; Rules: GDPR, no public file URLs)

## Global Constraints

- Pets: species `dog, cat, rabbit, bird, rodent, reptile, fish, other`. Fields: name, breed (free text), sex, colour, neutered, date of birth, weight, photo, notes, microchip number. A pet that dies is marked as passed away and its record is kept.
- Sharing: several people can share one pet, each with their own account. The owner invites them. Co-owners can do everything; carers see the pet and its reminders but cannot delete it or manage who has access.
- Files are private to the people sharing the pet. No public file URLs.
- Language: every new owner-facing string exists in Greek and English.
- Errors use `sendError` with a `code`; async handlers are wrapped in `asyncHandler`.
- Database changes are new migration files; applied files are never edited.
- Flutter and Dart commands run outside the sandbox on the build machine.
- Commit messages end with the two attribution lines given in the session.

## Review Focus

1. **A carer, or a stranger who knows a pet's id, tries to change or delete the pet, its records, its files or its members.** Expected: refused; a stranger cannot even learn the pet exists (404). Tests in Tasks 2, 3, 5.
2. **The last owner leaves or deletes their account.** Expected: a pet never ends up with no owner; if no other owner exists the pet is deleted with its files. Tests in Tasks 3, 6.
3. **An invitation code used twice, after expiry, after being revoked, or guessed.** Expected: refused; guessing is rate-limited. Test in Task 3.
4. **An upload that is not what its name claims** (an executable named `.jpg`, an oversized file). Expected: refused, and nothing is left on disk. Test in Task 4.
5. **A file address guessed or reused after access is removed.** Expected: the file is served only to current members of its pet. Test in Task 4.

## Decisions that apply to several tasks

- **Roles:** `owner` and `carer`. A co-owner is simply another member with role `owner`; SCOPE gives co-owners everything, so there is no third role.
- **Permissions:** `view` (owner, carer), `edit` (owner), `manage` (owner: members, invitations, delete).
- **Carers** can read the pet's profile and records and will act on reminders in stage 3. They change nothing in this stage.
- **A pet always has at least one owner.** The database does not enforce this alone; `pets/members.ts` does, inside transactions that lock the pet row.
- **Stranger answers:** a user with no membership gets 404 `not_found` for anything addressed by pet id, never 403.
- **Error codes added:** `not_found`, `forbidden`, `last_owner`, `invalid_invitation`, `already_member`, `file_rejected`, `file_too_large`.

## File structure

| File | Responsibility |
|---|---|
| `backend/migrations/004_pets_sharing.sql` | New pet fields, members, invitations, files |
| `backend/src/pets/access.ts` | `petRole`, `requirePet(permission)` middleware |
| `backend/src/pets/members.ts` | List, remove, leave, change role |
| `backend/src/pets/invitations.ts` | Create, revoke, accept invitation codes |
| `backend/src/files/storage.ts` | Validate, store, read and delete uploaded files |
| `backend/src/files/routes.ts` | `GET /api/files/:id` |
| `mobile/lib/core/authed_image.dart` | Image loaded with the owner's session |
| `mobile/lib/features/pets/sharing_screen.dart` | Members, invite, leave |
| `mobile/lib/features/pets/join_pet_screen.dart` | Enter an invitation code |

---

### Task 1: Schema for full pet profiles, members, invitations and files

**Files:** Create `backend/migrations/004_pets_sharing.sql`, `backend/test/schema-004.test.ts`. Modify `backend/test/migrate.test.ts`.

**Decisions — `004_pets_sharing.sql`:**
- `species_type` gains `rabbit, bird, rodent, reptile, fish`. Adding enum values cannot run inside a transaction block that also uses them, and the runner wraps each file in a transaction, so this migration replaces the enum: create `species_new`, alter the column with a cast, drop the old type, rename.
- `pets` gains `sex VARCHAR(10) CHECK (sex IN ('male','female'))`, `colour VARCHAR(60)`, `neutered BOOLEAN`, `microchip VARCHAR(15) CHECK (microchip ~ '^[0-9]{15}$')`, `deceased_at DATE`. A unique index on `microchip` where it is not null.
- `pet_members(pet_id uuid fk cascade, user_id uuid fk cascade, role varchar(10) check in ('owner','carer'), created_at, primary key (pet_id, user_id))`, index on `user_id`. Backfilled with one `owner` row per existing pet from `pets.owner_id`. Then `pets.owner_id` is dropped.
- `pet_invitations(id uuid pk, pet_id fk cascade, role, code_hash text unique not null, created_by uuid fk set null, expires_at timestamptz not null, accepted_by uuid fk set null, accepted_at, revoked_at, created_at)`.
- `files(id uuid pk, pet_id uuid fk cascade, uploaded_by uuid fk set null, stored_name text unique not null, mime varchar(100) not null, size_bytes int not null, original_name text, created_at)`.
- `pets.photo_file_id uuid references files(id) on delete set null`; `medical_history.attachment_file_id` likewise. Existing `photo_url` and `attachment_url` values become `files` rows (mime `application/octet-stream`, size 0, `stored_name` = the old path's base name) and the two `*_url` columns are dropped.

- [ ] **Step 1: Write failing tests** `schema-004.test.ts` (apply 001–003 from a temp copy, insert old-shape data, then apply all): `an existing pet gets its owner as a member with role owner`; `an existing photo path becomes a files row linked from the pet`; `the new species are accepted and an unknown one is refused`; `a microchip must be 15 digits and unique`; `pets no longer has owner_id, photo_url; medical_history no longer has attachment_url`. Update the expected list in `migrate.test.ts`.
- [ ] **Step 2: Run** `npm test`. Expected: new tests fail (file missing).
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** `npm test -- schema-004 migrate`. Expected: these pass. Other test files fail until Task 2; that is expected.
- [ ] **Step 5: Commit** together with Task 2 (the code does not run against this schema until then).

---

### Task 2: One access check, and pets on the new schema

**Files:** Create `backend/src/pets/access.ts`, `backend/test/pet-access.test.ts`, `backend/test/pets.test.ts`. Modify `backend/src/pets/controller.ts`, `backend/src/pets/routes.ts`, `backend/src/medical-records/controller.ts`, `backend/src/medical-records/routes.ts`, `backend/src/reminders/controller.ts`, `backend/src/users/account.ts`, and existing tests that insert pets directly.

**Interfaces — produces:**
- `type PetRole = 'owner' | 'carer'`; `type Permission = 'view' | 'edit' | 'manage'`
- `petRole(db, userId: string, petId: string): Promise<PetRole | null>`
- `can(role: PetRole | null, permission: Permission): boolean`
- `requirePet(permission: Permission, param = 'petId'): RequestHandler` — 404 `not_found` when the user is not a member, 403 `forbidden` when a member lacks the permission; sets `req.petRole`.
- `createPetWithOwner(client, userId, fields): Promise<Pet>`

**Decisions:**
- Pet routes: `POST /pets` creates the pet and the creator's `owner` membership in one transaction. `GET /pets` lists every pet the user is a member of, each with `role` and `members_count`. `GET /pets/:id` needs `view`; `PUT` needs `edit`; `DELETE` needs `manage`.
- New fields are validated: `species` from the list; `sex` `male|female`; `neutered` boolean (accepts `true`/`false` strings from form posts); `microchip` exactly 15 digits, a duplicate answers 400 `validation_failed`; `deceased_at` a date not in the future. `PUT` with an explicit `null` clears an optional field (the present COALESCE update cannot clear anything).
- Medical records: every route resolves the pet (for `/vaccinations/:id` and `/history/:id` through the record's `pet_id`) and requires `view` to read, `edit` to create, change or delete. This closes the missing ownership checks.
- Reminders: a reminder with a `pet_id` requires `view` on that pet to create. Due vaccinations cover every pet the user is a member of.
- Photo handling stays as it is until Task 4 (the column is now `photo_file_id`; in this task photo upload on pet create/update is switched off and the multer usage removed).
- `exportAccount` exports pets where the user is an `owner`, plus a `shared_with_me` list (id, name, role) for carer memberships. `deleteAccount` is updated in Task 6; in this task it is made to compile against the new schema with the same behaviour for single-owner pets.

- [ ] **Step 1: Write failing tests.** `pet-access.test.ts`: `can()` table for both roles and null; `petRole` for owner, carer, stranger. `pets.test.ts`: `creating a pet makes the creator its owner`; `all new fields round-trip`; `an unknown species, a 14-digit microchip, a future death date are refused`; `a duplicate microchip is refused`; `PUT with null clears colour and microchip`; `a stranger gets 404 on GET, PUT, DELETE and on the pet's vaccinations and history`; `a carer can GET but gets 403 on PUT and DELETE`; `a carer can read vaccinations and history but gets 403 creating, changing or deleting them`; `a stranger cannot change or delete a vaccination or history entry by its id (404), and it is unchanged`; `GET /pets lists owned and shared pets with the role`; `a reminder for a pet the user cannot see is refused with 404`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): full pet profile and one access check for every pet route` (includes Task 1).

---

### Task 3: Members and invitations

**Files:** Create `backend/src/pets/members.ts`, `backend/src/pets/invitations.ts`, `backend/test/sharing.test.ts`. Modify `backend/src/pets/routes.ts`, `backend/src/middleware/rateLimit.ts`.

**Interfaces — produces:**
- `listMembers(db, petId)`, `removeMember(pool, petId, userId)`, `setMemberRole(pool, petId, userId, role)` — the last two throw `MemberError('last_owner')` when they would leave the pet without an owner.
- `createInvitation(pool, petId, createdBy, role): Promise<{ id; code; expires_at }>`, `acceptInvitation(pool, userId, code): Promise<{ pet_id; role }>` — throws `InvitationError('invalid_invitation' | 'already_member')`.

**Decisions:**
- Routes (all under `/api/pets/:petId`, `manage` unless noted): `GET /members` (`view`; emails are shown to owners only, carers see names), `DELETE /members/:userId`, `PUT /members/:userId { role }`, `POST /members/leave` (`view`), `GET /invitations`, `POST /invitations { role }`, `DELETE /invitations/:id`. Plus `POST /api/invitations/accept { code }` for any signed-in user.
- An invitation code is 12 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, shown as `XXXX-XXXX-XXXX`; accepted case-insensitively with or without dashes. Only its SHA-256 hash is stored. It works once, expires after 7 days, and can be revoked.
- Accepting: wrong, used, expired and revoked codes all answer 400 `invalid_invitation` identically. A user who is already a member gets 400 `already_member` and the code stays unused.
- `POST /api/invitations/accept` is limited to 10 per hour per user.
- Leaving: the last owner cannot leave (400 `last_owner`); they delete the pet or make someone else an owner first. Removing or demoting the last owner is refused the same way.
- At most 10 members and 10 open invitations per pet; more answers 400 `validation_failed`.

- [ ] **Step 1: Write failing tests** `sharing.test.ts`: `an owner invites a carer who then sees the pet`; `a second owner can do everything the first can, including inviting`; `a carer cannot invite, list invitations, remove members or change roles (403)`; `a stranger gets 404 on every members and invitations route`; `a code works once`; `an expired code and a revoked code answer exactly like a wrong one`; `codes are accepted in lower case and without dashes`; `the code is stored only as a hash`; `an existing member accepting a code gets already_member and the code stays usable`; `the 11th accept attempt in an hour is refused with 429`; `the last owner cannot leave, be removed or be demoted`; `with two owners, one can leave`; `a removed member loses access at once`; `carers see member names but not emails`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): share a pet with co-owners and carers by invitation code`.

---

### Task 4: Private files

**Files:** Create `backend/src/files/storage.ts`, `backend/src/files/routes.ts`, `backend/test/files.test.ts`. Modify `backend/src/app.ts`, `backend/src/pets/controller.ts`, `backend/src/pets/routes.ts`, `backend/src/medical-records/controller.ts`, `backend/src/medical-records/routes.ts`, `backend/src/config/env.ts`.

**Interfaces — produces:**
- `detectType(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'application/pdf' | null` — by the file's leading bytes, not its name.
- `storeFile(pool, input: { petId; uploadedBy; buffer; originalName; allowed: string[] }): Promise<{ id; mime; size_bytes }>` — throws `FileError('file_rejected' | 'file_too_large')`.
- `deleteStoredFiles(storedNames: string[]): Promise<void>`
- `Env.uploadsDir: string` from `UPLOADS_DIR`, default `<cwd>/uploads`.

**Decisions:**
- `app.use('/uploads', express.static(...))` is removed. Nothing under `uploads/` is reachable by URL.
- Uploads are received in memory (multer memory storage) with a hard limit of 15 MB, checked by `detectType`, then written under a random name with no extension. Photos accept the four image types up to 10 MB; record attachments accept images and PDF up to 15 MB.
- `GET /api/files/:id` requires a signed-in member with `view` on the file's pet; anyone else gets 404. It answers with the stored `mime`, `Content-Disposition: inline` with a safe file name, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, max-age=3600`.
- Pet and history JSON carry `photo_url` / `attachment_url` as `/api/files/<id>` (or null), so clients have one address to load with their session.
- Replacing a pet's photo, deleting a history entry, or deleting a pet removes the old file from disk after the database commit.

- [ ] **Step 1: Write failing tests** `files.test.ts`: `detectType recognises jpeg, png, webp, heic and pdf by content and returns null for text and for an executable`; `uploading a real PNG as a pet photo stores it and the pet's photo_url is /api/files/<id>`; `a member can download it with the right content type and nosniff`; `a stranger and a signed-out caller get 404 and 401`; `a removed member can no longer download it`; `a Windows executable named photo.jpg is refused with 400 file_rejected and nothing is written to disk`; `a PDF is refused as a pet photo and accepted as a history attachment`; `an 11 MB image is refused as a photo with 400 file_too_large`; `nothing is served under /uploads`; `replacing the photo deletes the old file`; `deleting the pet deletes its files from disk`; `a carer cannot upload`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): private, validated file uploads`.

---

### Task 5: Mobile — pet profile with the new fields, images with the session

**Files:** Create `mobile/lib/core/authed_image.dart`, `mobile/test/pet_model_test.dart`, `mobile/test/pet_form_test.dart`. Modify `mobile/lib/features/pets/pet_model.dart`, `add_pet_screen.dart`, `pets_screen.dart`, `pet_detail_screen.dart`, `mobile/lib/features/home/home_screen.dart` (only where it builds or shows a pet), `mobile/lib/core/file_upload_service.dart`, `mobile/lib/core/api_errors.dart`, both `.arb` files.

**Interfaces — produces:**
- `Pet` gains `sex`, `colour`, `neutered`, `microchip`, `deceasedAt`, `role`, `membersCount`; getters `isOwner`, `hasPassedAway`; `Map<String, dynamic> toRequest()`.
- `String? validateMicrochip(String value)` — null when empty or exactly 15 digits, otherwise the error key.
- `AuthedImage(path, {fit, placeholder})` — loads `/api/files/...` with the `Authorization` header.
- `errorText` covers the codes added in this stage.

**Decisions:**
- The form lists species with translated names, sex as two choices, neutered as yes / no / unknown, microchip with a 15-digit hint, colour and breed as free text, and a "Passed away" switch that reveals a date.
- Carers see the pet read-only: no edit or delete actions, and a "Shared with you" label.
- A pet that has passed away shows that on its card and detail screen, in a muted style.
- The pets list, the add/edit form and the pet detail screen are fully translated in this task.

- [ ] **Step 1: Write failing tests.** `pet_model_test.dart`: `fromJson reads every new field and tolerates their absence`; `toRequest sends null for cleared optional fields`; `isOwner and hasPassedAway`. `pet_form_test.dart`: `validateMicrochip accepts empty and 15 digits, refuses 14, 16 and letters`; widget `the form shows all eight species in Greek`; widget `saving sends the new fields`; widget `a carer sees no edit or delete action on the pet screen`.
- [ ] **Step 2: Run** `flutter test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: pass, no errors.
- [ ] **Step 5: Commit** `feat(mobile): full pet profile and private images`.

---

### Task 6: Mobile sharing screens; account export and deletion with shared pets

**Files:** Create `mobile/lib/features/pets/sharing_screen.dart`, `join_pet_screen.dart`, `mobile/lib/features/pets/sharing_api.dart`, `mobile/test/sharing_test.dart`, `backend/test/account-sharing.test.ts`. Modify `backend/src/users/account.ts`, `mobile/lib/features/pets/pet_detail_screen.dart`, `pets_screen.dart`, both `.arb` files.

**Decisions — backend:**
- Deleting an account: for each pet where the user is the **only** owner, the pet and its files are deleted. For pets with another owner, only the membership goes. Carer memberships go. All inside one transaction; files after commit.
- Export: unchanged shape from Task 2.

**Decisions — mobile:**
- Pet detail gets a "Sharing" row (owners) or a "Leave this pet" action (carers).
- Sharing screen: members with role, "Invite" (choose co-owner or carer, then the code is shown large with a Share button), open invitations with revoke, remove member, change role. The last-owner rule is explained in the app's language when the server answers `last_owner`.
- Pets list gets "Join a pet with a code", opening a screen with one field that formats the code as it is typed.

- [ ] **Step 1: Write failing tests.** `account-sharing.test.ts`: `deleting the only owner deletes the pet and its files`; `deleting one of two owners keeps the pet for the other`; `deleting a carer's account leaves the pet untouched`; `export lists pets shared with me by name and role only`. `sharing_test.dart` (`MockClient`): `inviting posts the role and returns the code`; `joining normalises the typed code and adds the pet`; `formatInviteCode groups 12 characters as XXXX-XXXX-XXXX and ignores dashes and case`; widget `a carer sees Leave and not the sharing controls`; widget `last_owner is shown in Greek`.
- [ ] **Step 2: Run** both suites. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** every check in `backend/` and `mobile/`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: share pets from the app; account deletion respects shared pets`.
