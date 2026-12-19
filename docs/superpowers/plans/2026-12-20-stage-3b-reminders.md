# Stage 3b: Reminders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild reminders so they belong to a pet, repeat, have a time of day, calculate when food runs out, are shared by everyone who shares the pet, and fire on the phone whether or not a screen was opened.

**Architecture:** A pet's reminders live on the server, one row each with its next due date. Marking one done records a completion and moves the due date forward by pure date rules in `reminders/schedule.ts`. A timeline entry with a next-due date owns a linked reminder. The phone fetches all reminders, shows them, and schedules local notifications from that list every time it fetches. The home screen is rebuilt on real data.

**Tech Stack:** As stage 3a. `flutter_local_notifications` and `timezone` are already dependencies.

**Spec:** `SCOPE.md` (Owner: Reminders; Rules: reminders are raised on the phone). Second half of stage 3; the timeline (3a) is on `main`.

## Global Constraints

- Reminder types: `food`, `medication`, `flea_tick`, `deworming`, `grooming`, `vaccination`, `custom`.
- They can repeat (daily, weekly, monthly, every N days) and have a time of day.
- Food is calculated from bag size and daily portion, reminds a few days before it runs out, and restarts with one tap.
- From the notification the owner marks it done or snoozes it; done medication and treatments go on the pet's timeline.
- Everyone sharing a pet gets the reminder, and one person marking it done clears it for the others.
- Reminders are raised on the phone. (Telling other phones at once needs server notifications, stage 4; until then phones catch up when the app is opened or resumed.)
- A vaccination with a next-due date creates its reminder.
- Owners create, change and delete; every member, carers included, can mark done. A stranger gets 404.
- Every owner-facing string exists in Greek and English.
- Errors use `sendError` with a `code`; handlers use `asyncHandler`; writes use `withPetLocked`; tests are written first.
- New migration files only. Flutter and Dart commands run outside the sandbox.
- Commit messages end with the two attribution lines given in the session.

## Review Focus

1. **Date arithmetic at the edges.** Monthly from the 31st, 29 February, a reminder marked done weeks late, the clock-change days, "today" in Athens. Expected: the next date is the one a person would expect and never in the past. Tests in Task 1.
2. **Two people mark the same reminder done at the same moment, or one marks it done twice.** Expected: one completion, the date moves once, one timeline entry. Test in Task 2.
3. **A carer or stranger changes or deletes a reminder, or marks done a reminder of a pet they cannot see.** Expected: carers may only mark done; strangers get 404. Test in Task 2.
4. **The linked timeline entry changes.** Its next-due date is moved, cleared, or the entry is deleted. Expected: the reminder follows, and is never left pointing at nothing. Test in Task 3.
5. **Food with impossible numbers.** A zero portion, a portion larger than the bag, a bag that already ran out. Expected: refused or shown as due now, never a crash or a date in the past year 1970. Tests in Tasks 1 and 2.

## Decisions

- **Table `reminders` is replaced.** New columns: `id`, `pet_id` (cascade, required), `type`, `title VARCHAR(200) NOT NULL`, `notes`, `time_of_day TIME NOT NULL DEFAULT '09:00'`, `repeat_kind` (`none|daily|weekly|monthly|every_n_days`), `repeat_every INT` (1 to 365, only for `every_n_days`), `next_due_on DATE` (null once a non-repeating reminder is done), `food_bag_grams INT`, `food_daily_grams INT`, `food_started_on DATE`, `remind_days_before INT NOT NULL DEFAULT 3` (0 to 30), `source_entry_id` (timeline entry, cascade), `created_by` (set null), `created_at`, `updated_at`. A unique index on `source_entry_id` where not null.
- **Table `reminder_completions`:** `id`, `reminder_id` (cascade), `due_on DATE`, `done_by` (set null), `done_at`, `timeline_entry_id` (set null). Unique on `(reminder_id, due_on)`: an occurrence is completed once.
- **Old reminders** with a `pet_id` whose user is still a member become `custom`, non-repeating reminders on that pet. Old reminders without a pet are dropped (ruling: reminders are about pets; no real data exists yet).
- **Next date after done** (`schedule.ts`): step from the occurrence's due date by the repeat rule until the result is after today (Athens). `none` gives null. Monthly keeps the original day of month where it exists and otherwise uses the month's last day; the original day is taken from `starts_on`, stored as `anchor_day INT`.
- **Food:** `runs_out_on = food_started_on + floor(bag / daily)` days; `next_due_on = runs_out_on - remind_days_before`, not before `food_started_on`. Daily portion must be at least 1 gram and at most the bag; the bag at most 100000 grams. Done means "new bag opened": `food_started_on` becomes today and the dates are recalculated. Food reminders have no `repeat_kind` of their own.
- **Done creates a timeline entry** for `medication`, `flea_tick`, `deworming` (type `medication`) and `vaccination` (type `vaccination`), dated today, titled with the reminder's title, linked from the completion. A reminder that came from a timeline entry (`source_entry_id`) creates none: the owner records the new vaccination themselves, with its own next-due date.
- **Linked reminders:** saving a `vaccination` or `medication` timeline entry with a next-due date creates or updates one reminder with `source_entry_id` (type from the entry, title from the entry, `repeat_kind` `none`, `next_due_on` the entry's date). Clearing the date or deleting the entry deletes it. A linked reminder's date and title cannot be changed directly (400); its time of day and notes can.
- **Routes:** `GET /api/reminders?pet_id=` (every pet the caller shares; with pet name, role, and for food `runs_out_on`), `POST /api/pets/:petId/reminders` (edit), `PUT /api/reminders/:id` (edit), `DELETE /api/reminders/:id` (edit), `POST /api/reminders/:id/done { due_on }` (view). `due_on` must equal the reminder's current `next_due_on`; otherwise 409 `already_done` with the current reminder, so a second tap or a second person changes nothing. `GET /api/reminders/due-vaccinations` is removed.
- **Phone notifications:** after every fetch the app cancels and reschedules: one notification per reminder with a future due moment (`next_due_on` at `time_of_day`, phone's local time). Notification ids are stable per reminder. Actions "Done" and "Snooze 1 hour" open the app, which calls the server or reschedules locally. Snooze is local to the phone.
- **Home screen:** greeting, the pets row, and "Coming up": overdue and next reminders across all pets with a Done button. The sample schedule page and placeholder content are deleted.

---

### Task 1: Date rules

**Files:** Create `backend/src/reminders/schedule.ts`, `backend/test/schedule.test.ts`.

**Interfaces — produces:** `addDays(date: string, n: number): string`; `nextAfterDone(rule: { repeat_kind; repeat_every?: number | null; anchor_day?: number | null }, dueOn: string, today: string): string | null`; `foodDates(input: { bagGrams: number; dailyGrams: number; startedOn: string; remindDaysBefore: number }): { runsOutOn: string; dueOn: string }`. All dates are `YYYY-MM-DD` strings; nothing here reads the clock.

- [ ] **Step 1: Write failing tests** `schedule.test.ts`: `addDays crosses months, years, leap day and both clock-change days`; `none gives null`; `daily done on time gives tomorrow`; `daily done three days late gives tomorrow, not a past date`; `weekly keeps its weekday when done late`; `every 10 days steps from the due date`; `monthly on the 31st: Jan 31 → Feb 28 → Mar 31 (2026), and Feb 29 in 2028`; `monthly done two months late lands on the next anchor day after today`; `done early (before the due date) gives the occurrence after the due date`; `food: 2000 g at 150 g a day from 1 Dec runs out on 14 Dec and reminds on 11 Dec`; `food: reminder day is never before the start`; `food: portion equal to the bag runs out the next day`.
- [ ] **Step 2: Run** `npm test -- schedule`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test -- schedule`. Expected: pass.
- [ ] **Step 5: Commit** `feat(backend): date rules for repeating reminders and food`.

### Task 2: Reminders schema and routes

**Files:** Create `backend/migrations/006_reminders.sql`, `backend/test/schema-006.test.ts`, `backend/test/reminders.test.ts`. Rewrite `backend/src/reminders/controller.ts`, `routes.ts`. Modify `backend/src/pets/routes.ts`, `backend/src/pets/access.ts` (`requireReminder`), `backend/src/pets/members.ts` (remove the per-user reminder delete), `backend/src/users/account.ts`, `backend/test/migrate.test.ts`, older tests that used the old reminders.

- [ ] **Step 1: Write failing tests.** `schema-006.test.ts`: `an old reminder on a pet its user shares becomes a custom reminder on that pet with its date`; `old reminders without a pet, or for a pet the user no longer shares, are dropped`; `the database refuses an unknown type, a repeat of every 0 days, and two reminders for one timeline entry`. `reminders.test.ts`: `an owner creates one of each type and lists them soonest first with the pet's name`; `a carer lists and marks done but cannot create, change or delete (403)`; `a stranger gets 404 on every route and sees nothing in the list`; `refused input` (table: unknown type, no title, impossible date, a start date over five years away, repeat every 0 or 400 days, `repeat_every` without `every_n_days`, time `25:00`, food with a zero portion, a portion above the bag, a bag over 100 kg, food fields on a non-food reminder); `done on a repeating reminder moves the date and records who did it`; `done on a one-off reminder leaves it with no date`; `done with a stale due_on answers 409 already_done and changes nothing`; `two people marking done at once produce one completion and one move`; `done medication adds a medication entry to the timeline once`; `done grooming adds nothing to the timeline`; `food shows when it runs out, and done restarts it from today`; `changing a food reminder's numbers recalculates its date`; `the list can be limited to one pet`; `a removed member no longer sees the pet's reminders`; `account export carries the reminders of owned pets`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): reminders per pet with repeats, food calculation and shared completion`.

### Task 3: Timeline entries own their reminder

**Files:** Modify `backend/src/timeline/controller.ts`. Create `backend/src/reminders/linked.ts`, `backend/test/linked-reminders.test.ts`.

**Interfaces — produces:** `syncLinkedReminder(client, entry): Promise<void>` called inside the timeline's transaction after create and update.

- [ ] **Step 1: Write failing tests** `linked-reminders.test.ts`: `a vaccination with a next-due date gets one reminder of type vaccination on that date with the entry's title`; `a medication entry likewise, of type medication`; `moving the next-due date moves the reminder; renaming the entry renames it`; `clearing the next-due date deletes the reminder`; `deleting the entry deletes the reminder`; `a linked reminder's date and title cannot be changed directly (400), its time and notes can`; `marking a linked reminder done creates no timeline entry and leaves it with no date`; `an entry without a next-due date has no reminder`; `saving the entry twice still leaves one reminder`.
- [ ] **Step 2: Run** `npm test -- linked`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): a timeline entry's next-due date keeps its own reminder`.

### Task 4: Mobile reminders, notifications and home screen

**Files:** Create `mobile/lib/features/reminders/reminder_models.dart`, `reminders_api.dart`, `reminder_form_screen.dart`, `notification_plan.dart`, `mobile/test/reminders_test.dart`. Rewrite `mobile/lib/features/reminders/reminders_screen.dart`, `mobile/lib/core/notification_service.dart`, `mobile/lib/features/home/home_screen.dart`. Modify `mobile/lib/main.dart`, `mobile/lib/core/api_errors.dart`, both `.arb` files. Delete `mobile/lib/features/home/schedule_screen.dart`.

**Interfaces — produces:**
- `Reminder.fromJson`, `reminderRequest(...)`, `String repeatText(l10n, reminder)`.
- `List<PlannedNotification> planNotifications(List<Reminder> reminders, DateTime now)` — pure: one per reminder whose due moment is after `now`; `id` stable per reminder; nothing for reminders with no date.
- `groupReminders(reminders, today) → { overdue, today, upcoming }`.
- `Future<void> handleNotificationAction({required String? actionId, required String? payload, required Future<void> Function(String id, String dueOn) markDone, required Future<void> Function(String payload) snooze})`.

**Decisions:**
- Reminders screen (all pets, or one pet when opened from a pet): sections Overdue, Today, Upcoming; each row shows a type icon, title, pet name, date and time, and how it repeats; a Done button for everyone; edit and delete for owners. Food rows say when the food runs out and their Done button reads "New bag opened".
- Form: type first. Food asks bag size in kilograms, daily portion in grams and how many days ahead to remind. Others ask the first date, time of day and repeat. The title is prefilled from the type and can be changed.
- The app fetches reminders and reschedules notifications at start, on resume, and after any change.
- Home shows "Coming up" with the next five reminders and a link to all.

- [ ] **Step 1: Write failing tests** `reminders_test.dart`: `Reminder.fromJson reads every field`; `reminderRequest for food sends grams and no repeat; for others sends date, time and repeat`; `planNotifications: a future reminder gets one notification at its date and time; an overdue one and a finished one get none; ids are stable and differ between reminders`; `groupReminders splits overdue, today and upcoming, each soonest first`; `handleNotificationAction: done calls markDone with the id and date from the payload; snooze calls snooze; a tap with no action calls neither; a malformed payload calls neither`; API calls with `MockClient`; widget `the reminders screen shows the sections in Greek and a Done button`; widget `a carer sees Done but no Add`; widget `marking done calls the server and the row moves`; widget `already_done from the server refreshes the list without an error`; widget `the food form asks for bag and portion and hides repeat`; widget `the home screen shows Coming up with real reminders`.
- [ ] **Step 2: Run** `flutter test`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: pass, no errors.
- [ ] **Step 5: Commit** `feat(mobile): reminders with repeats, food calculation, notifications and a real home screen`.
