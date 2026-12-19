# Stage 3a: The Pet Timeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the separate vaccination and medical-history lists with one timeline per pet that holds vaccinations, vet visits, medication, weight, documents and notes, with files, and a weight chart.

**Architecture:** One table, `timeline_entries`, with a `type` column and a few type-specific columns, plus a join table to `files`. Existing vaccinations and history rows are migrated into it and the old tables and routes are removed. Every route goes through `pets/access.ts`; every write uses `withPetLocked`. The mobile app gets one timeline screen, one entry form that changes with the type, and a weight chart.

**Tech Stack:** As stage 2, plus `fl_chart` on mobile for the weight chart.

**Spec:** `SCOPE.md` (Owner: Owner's record; Rules: no diagnosis, medical disclaimer, GDPR). Stage 3 is split in two: this plan is the timeline; `stage-3b` is reminders, which the vaccination "next due" hands over to.

## Global Constraints

- One timeline per pet, in date order. Entry types: `vaccination`, `vet_visit`, `medication`, `weight`, `document`, `note`; each with a date, text and optional photos or files.
- Weight entries build a chart.
- Files are private to the people sharing the pet.
- The owner types dates in; the app does not read documents.
- No diagnosis and no treatment advice. A medical disclaimer is shown wherever health data appears.
- Owners write; carers read (stage 2 roles). A stranger gets 404.
- Every new owner-facing string exists in Greek and English.
- Errors use `sendError` with a `code`; handlers are wrapped in `asyncHandler`; writes use `withPetLocked`.
- New migration files only. Flutter and Dart commands run outside the sandbox.
- Commit messages end with the two attribution lines given in the session.

## Review Focus

1. **Existing vaccinations and history entries, with attachments, after the migration.** Expected: every one appears on the timeline with its date, text, next-due date and file; none is lost or attached to the wrong pet. Test in Task 1.
2. **A carer or stranger writes to the timeline or its files, including by entry id or file id from another pet.** Expected: refused (403 / 404); a file id from another entry or pet cannot be detached or read through this entry. Test in Task 2.
3. **Deleting an entry, a file, or a pet.** Expected: files leave the disk; nothing is orphaned. Test in Task 2.
4. **Weight entries out of order, edited or deleted.** Expected: the pet's current weight is always the latest-dated entry's; the chart is in date order. Test in Task 2.
5. **Impossible or unreasonable input** (date in the future for a past event, weight of 0 or 900, a 6000-character note, an eleventh file). Expected: refused with `validation_failed`. Test in Task 2.

## Decisions

- **Table `timeline_entries`:** `id`, `pet_id` (cascade), `type` (checked against the six types), `entry_date DATE NOT NULL`, `title VARCHAR(200)`, `notes TEXT`, `weight_kg NUMERIC(6,2)`, `next_due_date DATE`, `created_by` (set null), `created_at`, `updated_at`. Index on `(pet_id, entry_date DESC, created_at DESC)`.
- **Per type:** `weight` requires `weight_kg` (above 0, at most 500) and needs no title; every other type requires a `title` (1 to 200 characters). `next_due_date` is accepted for `vaccination` and `medication` only and must not be before `entry_date`. `notes` up to 5000 characters. `entry_date` may not be in the future (Europe/Athens "today"), except that nothing else may be.
- **Files:** table `timeline_entry_files(entry_id, file_id)`, both cascade, primary key on the pair. At most 10 files per entry, images or PDF, the stage 2 attachment rules.
- **Current weight:** after any change to a weight entry, `pets.weight_kg` becomes the `weight_kg` of the pet's latest-dated weight entry (latest `created_at` breaking ties); with no weight entries it is left as it is.
- **Migration `005_timeline.sql`:** vaccinations become `vaccination` entries (`title` = vaccine name); history rows become `note` entries (`title` = first 200 characters of the description on one line, `notes` = the full description when longer than the title), keeping `created_by` and attachments. Then `vaccinations` and `medical_history` are dropped.
- **Routes:** `GET /api/pets/:petId/timeline?type=` (view), `POST /api/pets/:petId/timeline` (edit), `PUT /api/timeline/:id` and `DELETE /api/timeline/:id` (edit, pet found through the entry), `POST /api/timeline/:id/files` (edit, multipart field `file`), `DELETE /api/timeline/:id/files/:fileId` (edit), `GET /api/pets/:petId/weights` (view, ascending by date). `/api/medical/*` is removed.
- **Entry JSON:** the columns above plus `files: [{ id, url, mime, name }]`.
- **Reminders hand-over:** `GET /reminders/due-vaccinations` keeps working, now reading `vaccination` entries. Creating reminders from `next_due_date` is stage 3b.
- **Account export:** each owned pet carries `timeline` (entries with file addresses) in place of `vaccinations` and `medical_history`.

---

### Task 1: Timeline schema and migration of existing records

**Files:** Create `backend/migrations/005_timeline.sql`, `backend/test/schema-005.test.ts`. Modify `backend/test/migrate.test.ts`, `backend/test/schema-004.test.ts` (it must stop at 004).

- [ ] **Step 1: Write failing tests** `schema-005.test.ts` (apply 001–004, insert a pet with two vaccinations, a short history entry with an attachment, a long history entry, then apply 005): `each vaccination becomes a vaccination entry with its name, date and next-due date`; `a history entry becomes a note with its text and keeps its attachment and author`; `a long description is kept whole in notes with a one-line title of at most 200 characters`; `entries stay with their own pet` (two pets); `the old tables are gone`; `an unknown type and a weight entry without a weight are refused by the database`.
- [ ] **Step 2: Run** `npm test -- schema-005`. Expected: fail.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** `npm test -- schema-005 schema-004 migrate`. Expected: pass.
- [ ] **Step 5: Commit** with Task 2.

### Task 2: Timeline routes

**Files:** Create `backend/src/timeline/controller.ts`, `backend/src/timeline/routes.ts`, `backend/test/timeline.test.ts`. Modify `backend/src/app.ts`, `backend/src/pets/access.ts` (`requireEntry`), `backend/src/pets/routes.ts`, `backend/src/reminders/controller.ts`, `backend/src/users/account.ts`, tests that used `/api/medical`. Delete `backend/src/medical-records/`.

**Interfaces — produces:** `requireEntry(permission, param = 'id')` setting `req.petId`; `todayInAthens(): string` (`YYYY-MM-DD`) in `backend/src/http/dates.ts`, used for every "not in the future" check, including the pet's birth and death dates from stage 2.

- [ ] **Step 1: Write failing tests** `timeline.test.ts`: `an owner adds one entry of each type and reads them newest first`; `filtering by type`; `a weight entry needs a weight and no title; other types need a title`; `refused input` (table: future date, weight 0, weight 900, 6000-character notes, `next_due_date` before the date, `next_due_date` on a note, unknown type, title as a list); `a carer reads but cannot add, change, delete, attach or detach (403)`; `a stranger gets 404 on every route, including by entry id`; `changing an entry keeps what was not sent, and null clears notes`; `the pet's current weight follows the latest-dated weight entry through add, edit and delete`; `weights come back in date order`; `attaching a PNG and a PDF, reading them as a member, refusing an executable, refusing an eleventh file`; `a file of another entry cannot be detached through this entry (404) and stays`; `deleting an entry or the pet removes its files from disk`; `detaching removes the file from disk`; `due vaccinations still list a vaccination with a next-due date`; `account export carries the timeline with file addresses and no other owner's entries`; `nothing answers under /api/medical`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): one timeline per pet replaces vaccinations and medical history`.

### Task 3: Mobile timeline, entry form and weight chart

**Files:** Create `mobile/lib/features/timeline/timeline_models.dart`, `timeline_api.dart`, `timeline_screen.dart`, `entry_form_screen.dart`, `weight_chart.dart`, `mobile/test/timeline_test.dart`. Modify `mobile/lib/features/pets/pet_detail_screen.dart`, `mobile/lib/features/home/home_screen.dart` (remove the link to the fake records page), `mobile/lib/core/api_errors.dart`, both `.arb` files, `mobile/pubspec.yaml` (`fl_chart`). Delete `mobile/lib/features/medical_records/`, `mobile/lib/features/home/medical_records_screen.dart`, `mobile/lib/core/file_upload_service.dart`.

**Decisions:**
- The pet page shows one "Timeline" row in place of "Vaccinations" and "Medical history".
- Timeline screen: filter chips (All and the six types), entries newest first with a type icon, title, date, a one-line preview of notes, the weight or next-due date where present, and a paperclip with the file count. Tapping opens the entry. Owners get an "Add" button and edit and delete inside the entry; carers see everything read-only.
- A weight chart appears at the top of the Weight filter when there are two or more weight entries.
- Entry form: pick the type first; the form then shows only that type's fields. Files are added from camera, gallery or the file picker (PDF) after the entry is saved, each uploaded on its own with progress, and can be removed.
- The medical disclaimer is one line under the timeline's title bar: "PetApp keeps your records. It does not give medical advice; ask your vet." / "Το PetApp κρατά τα αρχεία σας. Δεν δίνει ιατρικές συμβουλές· ρωτήστε τον κτηνίατρό σας."
- Opening a file: images open full-screen with `AuthedImage`; a PDF is downloaded with the session to a temporary file and handed to the share sheet.

- [ ] **Step 1: Write failing tests** `timeline_test.dart`: `TimelineEntry.fromJson reads every field and its files`; `entryRequest sends only the fields of its type and null for cleared ones`; `validateEntry` (weight needed for weight, title for others, next-due not before the date); API calls with `MockClient` (list with a type filter, create, update, delete, detach); widget `the timeline shows entries with the disclaimer in Greek`; widget `a carer sees no Add button`; widget `choosing Weight in the form shows the weight field and hides the title`; widget `the weight chart appears with two weight entries and not with one`.
- [ ] **Step 2: Run** `flutter test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: pass, no errors.
- [ ] **Step 5: Commit** `feat(mobile): pet timeline with files and a weight chart`.
