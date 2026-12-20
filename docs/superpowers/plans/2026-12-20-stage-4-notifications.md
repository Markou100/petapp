# Stage 4: Notifications from the Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the server tell a person's phones that something happened, respecting their switches and quiet hours, and use it for the two events that already exist: someone joined a pet you own, and someone else marked a shared reminder done.

**Architecture:** Phones register a device token. Server code calls one function, `notify(...)`, which checks the person's settings and writes rows to an outbox table; a small dispatcher sends due rows through Firebase Cloud Messaging and retries or drops them. Everything works with Firebase not configured: the outbox fills and the dispatcher marks rows as skipped. The phone side initialises Firebase only when its settings are present, so the app builds and runs without them.

**Tech Stack:** As stage 3. Backend talks to FCM's HTTP v1 API with `fetch` and signs its access request with `jose` (already a dependency); no Firebase server SDK. Mobile adds `firebase_core` and `firebase_messaging`.

**Spec:** `SCOPE.md` (Rules: notifications sent from the server; each kind has its own switch; offers are capped and held at night; alerts about the owner's own missing pet are never held).

## Global Constraints

- Notifications sent from the server: offers matching a wish list, lost-pet alerts, sightings and found reports for the owner's own pet, invitations to share a pet, and a shared reminder being marked done by someone else. Reminders themselves and nearby-pet notifications are raised on the phone.
- Each kind of notification has its own switch. Offers are capped at a few a week and held during night hours. Alerts about the owner's own missing pet are never held.
- A Firebase project is needed and only the project owner can create it. Until its settings are supplied, nothing is sent and nothing fails.
- No message body contains health details; a notification names the pet and what happened, nothing more.
- A person only ever receives notifications about pets they currently share.
- Every text exists in Greek and English; the server sends the language the device registered with.
- Errors use `sendError`; handlers use `asyncHandler`; tests are written first.
- New migration files only. Flutter and Dart commands run outside the sandbox.
- Commit messages end with the two attribution lines given in the session.

## Review Focus

1. **Someone who has lost access still gets notified.** A removed member, a signed-out phone, a deleted account. Expected: nothing is sent to them; a sign-out removes that phone's token. Tests in Tasks 2 and 4.
2. **Quiet hours and switches.** A holdable notification at 23:30 Athens time, a switched-off kind, an urgent kind at night. Expected: held until morning, not sent at all, sent at once. Test in Task 2.
3. **Sending fails.** Firebase is down, a token is no longer valid, the server restarts mid-send. Expected: retried a few times with growing gaps, dead tokens removed, nothing sent twice, nothing lost silently before its retries are used up. Test in Task 3.
4. **A device token moves between accounts** (two people share a phone, or one signs out and another signs in). Expected: the token belongs to the last account that registered it; the first no longer receives on that phone. Test in Task 1.
5. **A notification about a reminder done elsewhere.** Expected: the other members' phones are told quietly to refresh; the person who did it is not told; no visible notification appears for it. Test in Task 4.

## Decisions

- **Kinds** and their behaviour:

  | Kind | Switch | Held at night | Visible | Used from |
  |---|---|---|---|---|
  | `pet_shared` | yes | yes | yes | this stage |
  | `reminders_changed` | no (always on) | no | no (data only) | this stage |
  | `offer` | yes | yes, and capped at 3 per 7 days | yes | stage 6 |
  | `lost_pet_nearby` | yes | yes | yes | stage 7 |
  | `own_pet_alert` | yes | never | yes | stage 7 |

- **Tables (`007_push.sql`):** `devices(id, user_id cascade, token TEXT UNIQUE, platform CHECK in ('android','ios'), locale CHECK in ('el','en'), created_at, last_seen_at)`; `notification_settings(user_id PK cascade, disabled_kinds TEXT[] NOT NULL DEFAULT '{}', quiet_start TIME NOT NULL DEFAULT '22:00', quiet_end TIME NOT NULL DEFAULT '08:00')`; `push_outbox(id, user_id cascade, kind, title_el, title_en, body_el, body_en, data JSONB, send_after TIMESTAMPTZ, attempts INT DEFAULT 0, sent_at, failed_at, last_error, created_at)` with an index on `(send_after)` where `sent_at IS NULL AND failed_at IS NULL`.
- **Quiet hours** are judged in Europe/Athens. A holdable notification raised inside them gets `send_after` = the end of the quiet period; quiet hours may wrap midnight. `quiet_start = quiet_end` means no quiet hours.
- **`notify(db, userIds, message)`** writes one outbox row per recipient who has the kind switched on. It is called inside the caller's transaction, so a rolled-back action sends nothing.
- **Dispatcher:** every 30 seconds, takes up to 100 due rows with `FOR UPDATE SKIP LOCKED`, sends each to all of that user's devices in the device's language, then marks it sent. A failure adds an attempt and pushes `send_after` out by 1, 5, 25 minutes; after 4 attempts the row is marked failed. A row for a user with no devices is marked sent (nothing to do). An "unregistered" answer deletes that device. With Firebase not configured the row is marked sent with `last_error = 'not configured'`.
- **Firebase settings (server):** `FIREBASE_SERVICE_ACCOUNT` holds the service-account JSON, base64-encoded. Missing means "not configured"; malformed fails the settings check at startup.
- **Routes:** `POST /api/devices { token, platform, locale }` (registers or re-assigns the token to the caller), `DELETE /api/devices { token }` (only the caller's own), `GET` and `PUT /api/notification-settings`.
- **Events wired now:** a person accepting an invitation notifies the pet's owners (`pet_shared`: "{name} now shares {pet}"); marking a reminder done notifies the pet's other members (`reminders_changed`, data only).
- **Phone:** Firebase is initialised only when `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `FIREBASE_API_KEY` and `FIREBASE_SENDER_ID` are given with `--dart-define`. With them: ask for the token after sign-in, register it, re-register when it changes, unregister on sign-out; a `reminders_changed` message reloads the reminders store; tapping a visible notification opens the app. Settings gets a "Notifications" section with one switch per switchable kind and the quiet hours.

---

### Task 1: Devices and settings

**Files:** Create `backend/migrations/007_push.sql`, `backend/src/push/devices.ts`, `backend/src/push/routes.ts`, `backend/test/devices.test.ts`. Modify `backend/src/app.ts`, `backend/test/migrate.test.ts`, `backend/src/users/account.ts` (export).

- [ ] **Step 1: Write failing tests** `devices.test.ts`: `a signed-in person registers a token with platform and language`; `registering the same token again updates it and keeps one row`; `a token registered by another account moves to that account`; `refused input` (empty token, token over 4096 characters, unknown platform, unknown language, a list as token); `a person deletes their own token; deleting someone else's token does nothing and answers the same`; `signed-out callers get 401`; `settings default to everything on with quiet hours 22:00–08:00`; `switching a kind off and changing quiet hours is stored and returned`; `an unknown kind, a kind that cannot be switched off, and a bad time are refused`; `deleting an account removes its devices, settings and queued notifications`.
- [ ] **Step 2: Run** `npm test -- devices`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat(backend): device tokens and notification settings`.

### Task 2: Deciding what to send, and when

**Files:** Create `backend/src/push/notify.ts`, `backend/src/push/quiet.ts`, `backend/test/notify.test.ts`.

**Interfaces — produces:** `KINDS` (the table above as data); `sendAfter(kind, now: Date, settings: { quiet_start; quiet_end }): Date`; `notify(db, userIds: string[], message: { kind; title: { el; en }; body: { el; en }; data?: Record<string, string> }, now?: Date): Promise<number>` returning how many rows were queued.

- [ ] **Step 1: Write failing tests** `notify.test.ts`: `a daytime notification is due at once`; `a holdable one at 23:30 Athens is due at 08:00 Athens the next morning, in summer and in winter`; `at 03:00 it is due at 08:00 the same day`; `quiet hours that do not wrap (13:00–15:00) hold only inside them`; `equal start and end mean no quiet hours`; `own_pet_alert is never held`; `a switched-off kind queues nothing; reminders_changed cannot be switched off`; `offers: the fourth within seven days is not queued, and an offer older than seven days does not count`; `one row per recipient, none for a duplicate id in the list`; `rolling back the caller's transaction leaves no row`.
- [ ] **Step 2: Run** `npm test -- notify`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat(backend): notification rules for switches, quiet hours and the offer cap`.

### Task 3: Sending

**Files:** Create `backend/src/push/fcm.ts`, `backend/src/push/dispatcher.ts`, `backend/test/dispatcher.test.ts`, `backend/test/fcm.test.ts`. Modify `backend/src/config/env.ts`, `backend/src/index.ts`, `backend/.env.example`, `backend/README.md`.

**Interfaces — produces:** `type Sender = (device: { token; platform; locale }, row: OutboxRow) => Promise<'sent' | 'unregistered'>` (throws on a failure worth retrying); `dispatchDue(pool, sender: Sender | null, now?: Date): Promise<{ sent; failed; retried }>`; `createFcmSender(account, fetchImpl?)`; `buildFcmMessage(device, row)`; `Env.firebase?: { projectId; clientEmail; privateKey }`.

- [ ] **Step 1: Write failing tests.** `dispatcher.test.ts` (with a fake sender): `a due row is sent to every device of its user, in each device's language, and marked sent`; `a row not yet due is left alone`; `a user with no devices: the row is marked sent`; `an unregistered token is deleted and the row still counts as sent to the others`; `a failure adds an attempt and moves the row out by 1, then 5, then 25 minutes, then marks it failed`; `a row is never sent twice when two dispatchers run at once`; `with no sender configured rows are marked sent with "not configured"`; `at most 100 rows are taken in one pass`. `fcm.test.ts`: `a visible message carries title and body in the device's language and its data`; `a data-only kind carries no notification part and asks for background delivery on both systems`; `no message carries more than the kind, the ids and the texts`; `the sender asks for an access token once and reuses it until it is near expiry`; `a 404 UNREGISTERED answer returns unregistered; a 500 throws`; `settings: missing is "not configured"; malformed base64 or JSON without a private key fails the settings check`.
- [ ] **Step 2: Run** `npm test`. Expected: fail.
- [ ] **Step 3: Implement.** `index.ts` starts the dispatcher on a 30-second timer and stops it on shutdown.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat(backend): outbox dispatcher and Firebase sender`.

### Task 4: The two events

**Files:** Create `backend/test/push-events.test.ts`. Modify `backend/src/pets/invitations.ts`, `backend/src/reminders/controller.ts`.

- [ ] **Step 1: Write failing tests** `push-events.test.ts`: `accepting an invitation queues pet_shared for each owner, naming the person and the pet in both languages, and nothing for the person who joined or for carers`; `the joiner's name falls back to "Someone" / "Κάποιος" when they have none, and never shows their email`; `marking a reminder done queues reminders_changed for the pet's other members and not for the one who did it`; `a 409 already_done queues nothing`; `a removed member is not notified`; `an owner who switched pet_shared off gets nothing`.
- [ ] **Step 2: Run** `npm test -- push-events`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat(backend): notify owners when a pet is shared and members when a reminder is done`.

### Task 5: Mobile

**Files:** Create `mobile/lib/core/push_service.dart`, `mobile/lib/features/profile/notification_settings_screen.dart`, `mobile/test/push_test.dart`. Modify `mobile/pubspec.yaml`, `mobile/lib/core/config.dart`, `mobile/lib/main.dart`, `mobile/lib/features/profile/settings_screen.dart`, `mobile/lib/core/api_client.dart` if needed, both `.arb` files, `mobile/README.md`.

**Interfaces — produces:** `FirebaseSettings? firebaseSettingsFromEnvironment()` (null unless all four values are present); `class PushCoordinator` taking injected functions (`getToken`, `onTokenRefresh`, `register`, `unregister`, `reloadReminders`) with `onSignedIn()`, `onSignedOut()`, `onMessage(Map<String, dynamic> data)`; `NotificationSettings.fromJson` / `toJson`.

- [ ] **Step 1: Write failing tests** `push_test.dart`: `settings are null unless all four values are given`; `signing in registers the token with the platform and the app language`; `a refreshed token is registered again`; `signing out unregisters the token that was registered, and does nothing when none was`; `a reminders_changed message reloads the reminders; another kind does not`; `a failed registration does not throw and is tried again on the next sign-in`; `NotificationSettings reads and writes the switches and quiet hours`; widget `the settings screen shows a switch per kind in Greek, and switching one off sends it`.
- [ ] **Step 2: Run** `flutter test`. Expected: fail.
- [ ] **Step 3: Implement.** `mobile/README.md` documents the Firebase setup the project owner must do and the four `--dart-define` values.
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: pass, no issues.
- [ ] **Step 5: Commit** `feat(mobile): server notifications, with settings for each kind and quiet hours`.
