# Stage 1: Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make accounts safe and complete: working sign-in limits, password reset by email, recorded consent, account deletion and data export, Google and Apple sign-in, and biometric unlock.

**Architecture:** The backend keeps its Express + raw SQL shape. New behaviour goes into small modules under `backend/src/auth/` and `backend/src/mail/`, each with a pure core that tests can drive without the network. Every error response gains a stable `code` so the app can show it in the owner's language. The mobile app maps codes to translated text and adds the missing screens.

**Tech Stack:** Node 20, Express 4, PostgreSQL 15, Vitest, Supertest; `nodemailer` (new) for email; `jose` (new) to verify Google and Apple identity tokens; Flutter with `google_sign_in`, `sign_in_with_apple`, `local_auth`, `share_plus` (new), `path_provider` (new).

**Spec:** `SCOPE.md` (Owner: Language, Account; Rules: GDPR)

## Global Constraints

- Language: Greek and English, Greek by default. Every new string shown to an owner exists in both `.arb` files.
- Account: email and password, Google sign-in and Apple sign-in, working password reset, optional biometric unlock. Sign-up records acceptance of the privacy terms.
- GDPR: consent at sign-up, account deletion, data export.
- Roles are `owner` and `admin` only. Nothing in this stage lets a caller choose a role.
- No secrets, tokens, reset codes or passwords in logs.
- The API never reveals whether an email address has an account, except to the signed-in owner of it.
- Database changes are new files in `backend/migrations/`; `001_initial.sql` is never edited.
- Flutter and Dart commands run outside the sandbox on the build machine.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. **Many wrong passwords for one account from many addresses.** Expected: the account's sign-in is slowed regardless of the caller's address, and the real owner can still reset the password. Test in Task 1.
2. **A reset code guessed by brute force.** Expected: after 5 wrong codes the code is dead; a new one must be requested. Test in Task 3.
3. **A password change while a thief holds an old session.** Expected: sessions issued before the change stop working. Test in Task 3.
4. **A Google or Apple token meant for another app, expired, or signed by someone else.** Expected: refused. Test in Task 6.
5. **A social sign-in whose email matches an existing password account.** Expected: linked only when the provider says the email is verified; otherwise refused, never a silent takeover. Test in Task 6.

## Decisions that apply to several tasks

- **Error shape:** every 4xx and 5xx JSON body is `{ error: string, code: string }`. `error` stays English for logs and the admin dashboard; `code` is a lower_snake_case identifier. Codes introduced here: `validation_failed`, `invalid_credentials`, `email_taken`, `rate_limited`, `terms_required`, `invalid_code`, `code_expired`, `weak_password`, `invalid_token`, `not_found`, `email_unverified`, `password_required`, `server_error`.
- **Passwords:** minimum 8 characters, maximum 100, no composition rules.
- **Sessions:** JWTs stay 7 days. `users.tokens_valid_after` (timestamp) invalidates older tokens; both auth middlewares check the token's `iat` against it.
- **Email:** sent through SMTP configured by `SMTP_URL` and `MAIL_FROM`. Without `SMTP_URL`, outside production, emails are written to the server log without the code redacted (development only); in production both settings are required and the settings check fails without them.
- **Emails are bilingual:** Greek first, then English, in one plain-text message.
- **Client address:** `app.set('trust proxy', env.trustProxy)` with `TRUST_PROXY` (default `0`); rate limiting uses `req.ip` only. The hand-rolled `X-Forwarded-For` parsing is removed.

## File structure

| File | Responsibility |
|---|---|
| `backend/migrations/002_accounts.sql` | Columns and tables for this stage |
| `backend/src/http/errors.ts` | `sendError(res, status, code, message)`; the shared error shape |
| `backend/src/middleware/rateLimit.ts` | Limits by key, in memory or Redis |
| `backend/src/config/redis.ts` | Redis connection only |
| `backend/src/mail/mailer.ts` | `sendMail`, SMTP or log transport, test outbox |
| `backend/src/auth/password-reset.ts` | Create and consume reset codes |
| `backend/src/auth/identity.ts` | Verify Google and Apple tokens |
| `backend/src/auth/social.ts` | Find, link or create the user for a verified identity |
| `backend/src/users/account.ts` | Export and delete an account |
| `mobile/lib/core/api_errors.dart` | Map `ApiException.code` to translated text |
| `mobile/lib/features/auth/reset_password_screen.dart` | Enter code and new password |
| `mobile/lib/features/profile/account_screen.dart` | Export data, delete account |

---

### Task 1: Error codes and sign-in limits that work without Redis

**Files:** Create `backend/src/http/errors.ts`, `backend/test/rate-limit.test.ts`, `backend/test/errors.test.ts`. Modify `backend/src/middleware/rateLimit.ts`, `backend/src/config/redis.ts`, `backend/src/config/env.ts`, `backend/src/app.ts`, `backend/src/auth/routes.ts`, `backend/src/auth/controller.ts`, `backend/src/middleware/validate.ts`, `backend/src/middleware/auth.ts`, `backend/test/env.test.ts`.

**Interfaces — produces:**
- `sendError(res: Response, status: number, code: string, message: string): Response`
- `rateLimit(options: { name: string; limit: number; windowSeconds: number; key: (req: Request) => string | null }): RequestHandler` — a `null` key skips the limit.
- `resetRateLimits(): Promise<void>` for tests.
- `Env.trustProxy: number`.

**Decisions:**
- The limiter counts in memory (a `Map` with expiry, swept lazily) when Redis is not configured, and in Redis when it is. Both sit behind one `hit(key, limit, windowSeconds)` function.
- Limits: general API 300 per minute per address; `POST /auth/login` 10 per 15 minutes per **lower-cased email**, and 50 per 15 minutes per address; `POST /auth/register` 10 per hour per address; `POST /auth/forgot-password` 3 per hour per lower-cased email and 20 per hour per address.
- A limited request answers 429 with `code: 'rate_limited'` and a `Retry-After` header in seconds.
- Auth, validation and the catch-all handlers in the files above switch to `sendError`. Other controllers are converted when their stage touches them.
- Sign-in looks the email up case-insensitively; registration stores it lower-cased. `email_taken` stays as an answer on registration only (accepted: registration must tell the owner why it failed).

- [ ] **Step 1: Write failing tests** `rate-limit.test.ts`:
  - `the 11th sign-in attempt for one email within the window is refused with 429 and rate_limited` (attempts come with different `X-Forwarded-For` values and `TRUST_PROXY` unset, so they share an address; then repeat asserting the per-email limit by building the limiter directly with distinct address keys).
  - `a refused attempt carries Retry-After`.
  - `attempts for another email are not affected`.
  - `the window expires` (use `vi.useFakeTimers()` against the in-memory store).
  - `a null key skips the limit`.
  `errors.test.ts`:
  - `a validation failure answers 400 with code validation_failed`.
  - `wrong password and unknown email both answer 401 invalid_credentials with identical bodies`.
  - `sign-in ignores the case of the email`.
  - `a missing token answers 401 invalid_token`.
  `env.test.ts`: `TRUST_PROXY defaults to 0 and rejects non-numbers`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement** per the decisions.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): error codes and sign-in limits that work without Redis`.

---

### Task 2: Accounts schema and consent at sign-up

**Files:** Create `backend/migrations/002_accounts.sql`, `backend/test/consent.test.ts`. Modify `backend/src/auth/controller.ts`, `backend/src/auth/routes.ts`, `backend/src/config/env.ts`, `backend/test/smoke.test.ts` and other tests that register (send `accepted_terms: true`), `backend/test/migrate.test.ts` (expected file list).

**Decisions — `002_accounts.sql`:**
- `users`: `password` becomes nullable; add `terms_accepted_at TIMESTAMPTZ`, `terms_version VARCHAR(20)`, `tokens_valid_after TIMESTAMPTZ NOT NULL DEFAULT 'epoch'`, `locale VARCHAR(5)`.
- `password_reset_codes(id uuid pk, user_id uuid fk cascade, code_hash text not null, expires_at timestamptz not null, attempts int not null default 0, used_at timestamptz, created_at timestamptz default now())`, index on `user_id`.
- `user_identities(id uuid pk, user_id uuid fk cascade, provider varchar(20) not null check in ('google','apple'), subject text not null, email text, created_at timestamptz default now(), unique(provider, subject))`.
- Email uniqueness becomes case-insensitive: `CREATE UNIQUE INDEX users_email_lower ON users (lower(email))`.
- `Env.termsVersion: string` from `TERMS_VERSION`, default `'2026-12'`.
- `POST /auth/register` requires `accepted_terms === true`; otherwise 400 `terms_required`. It stores `terms_accepted_at = NOW()` and `terms_version`. It accepts optional `locale` (`el` or `en`).
- Password minimum becomes 8; shorter answers 400 `weak_password`.

- [ ] **Step 1: Write failing tests** `consent.test.ts`:
  - `registering without accepted_terms answers 400 terms_required and creates no user`.
  - `accepted_terms must be the boolean true` (`"true"`, `1` refused).
  - `registering with accepted_terms stores the time and the terms version`.
  - `a 7-character password answers 400 weak_password`.
  - `two emails differing only in case cannot both register` (second answers 400 `email_taken`).
- [ ] **Step 2: Run** `npm test`. Expected: new tests fail.
- [ ] **Step 3: Write the migration and implement.** Update existing tests' registration helper.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): accounts schema, consent at sign-up, stronger password minimum`.

---

### Task 3: Password reset by email, and sessions that end on a password change

**Files:** Create `backend/src/mail/mailer.ts`, `backend/src/auth/password-reset.ts`, `backend/test/password-reset.test.ts`, `backend/test/mailer.test.ts`. Modify `backend/src/auth/controller.ts`, `backend/src/auth/routes.ts`, `backend/src/middleware/auth.ts`, `backend/src/config/env.ts`, `backend/.env.example`, `backend/README.md`, `backend/package.json` (`nodemailer`, `@types/nodemailer`).

**Interfaces — produces:**
- `sendMail(message: { to: string; subject: string; text: string }): Promise<void>`
- `testOutbox: Array<{ to: string; subject: string; text: string }>` — filled instead of sending when `NODE_ENV === 'test'`.
- `createResetCode(pool, userId): Promise<string>` returns a 6-digit code; stores only its SHA-256 hash; expires in 15 minutes; any earlier unused code for the user is marked used.
- `consumeResetCode(pool, userId, code): Promise<'ok' | 'invalid' | 'expired'>` — increments `attempts` on a wrong code; at 5 attempts the code is dead and further tries answer `'invalid'`.
- `Env.smtpUrl?: string`, `Env.mailFrom?: string`, `Env.nodeEnv: string`.

**Decisions:**
- `POST /auth/forgot-password { email }` always answers 200 with the same body. If the account exists and has a password or not, a code is created and emailed (social-only accounts may set a password this way).
- `POST /auth/reset-password { email, code, password }`: 400 `invalid_code` or `code_expired` or `weak_password`; on success sets the new password hash, sets `tokens_valid_after = NOW()`, marks the code used, and answers 200 with a fresh `{ user, token }`.
- An unknown email on reset answers `invalid_code`, identical to a wrong code.
- Both auth middlewares load `tokens_valid_after` and refuse (401 `invalid_token`) a token whose `iat` is earlier. `authMiddleware` now also confirms the user still exists. Token `iat` has one-second resolution, so `tokens_valid_after` is stored truncated to the second and a token issued in the same second is accepted.
- The reset email, Greek then English: subject `PetApp: κωδικός επαναφοράς / reset code`; body states the code, that it lasts 15 minutes, and that the owner can ignore the message if they did not ask for it. No link.
- `loadEnv`: when `NODE_ENV === 'production'`, `SMTP_URL` and `MAIL_FROM` are required.

- [ ] **Step 1: Write failing tests** `password-reset.test.ts`:
  - `forgot-password answers the same for a known and an unknown email` (bodies and status identical; outbox has one message, only for the known one).
  - `the emailed code resets the password and returns a working session`.
  - `the old password no longer works and the new one does`.
  - `a session issued before the reset is refused with 401 invalid_token`.
  - `a wrong code answers 400 invalid_code`.
  - `after 5 wrong codes the right code is refused too`.
  - `a code older than 15 minutes answers 400 code_expired` (age it with an UPDATE).
  - `a code works once`.
  - `asking again kills the earlier code`.
  - `the code is not stored in clear text` (no row's `code_hash` equals the code).
  - `a deleted user's token is refused` (delete the row, call `/users/me`).
  `mailer.test.ts`: `production settings without SMTP_URL are rejected`; `the reset email contains the code and both languages`.
- [ ] **Step 2: Run** `npm test`. Expected: new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): password reset by emailed code; sessions end on password change`.

---

### Task 4: Account export and deletion

**Files:** Create `backend/src/users/account.ts`, `backend/test/account.test.ts`, `backend/.dockerignore`. Modify `backend/src/users/controller.ts`, `backend/src/users/routes.ts`.

**Interfaces — produces:**
- `exportAccount(pool, userId): Promise<AccountExport>` — `{ exported_at, user: { id, email, name, contact_info, role, locale, created_at, terms_accepted_at, terms_version }, pets: Array<pet & { vaccinations, medical_history }>, reminders, notifications }`. Never includes `password` or reset data.
- `deleteAccount(pool, userId, uploadsDir?): Promise<void>` — deletes the user row (the schema cascades) and the files on disk referenced by the user's `pets.photo_url` and `medical_history.attachment_url`. A missing file is not an error. A stored path that resolves outside `uploadsDir` is skipped.

**Decisions:**
- `GET /users/me/export` answers the export as JSON with `Content-Disposition: attachment; filename="petapp-export.json"`.
- `DELETE /users/me` with body `{ password }` for accounts that have a password: wrong or missing password answers 401 `invalid_credentials`. Accounts without a password send `{ confirm_email }` equal to their email (case-insensitive), otherwise 400 `validation_failed`.
- An admin account cannot be deleted through this endpoint: 403 `forbidden`.
- A store owned by the user keeps existing with `owner_id` set to null. The current foreign key cascades, so `003` is not needed: handle it in `deleteAccount` by nulling `stores.owner_id` first, inside one transaction with the delete.
- `.dockerignore` excludes `.env`, `node_modules`, `dist`, `.tmp`, `uploads`, `test`.

- [ ] **Step 1: Write failing tests** `account.test.ts`:
  - `export contains the owner's profile, pets with their records, reminders, and nothing of another owner's`.
  - `export never contains a password field` (deep search of the JSON).
  - `delete with the wrong password answers 401 and deletes nothing`.
  - `delete with the right password removes the user, pets and records`.
  - `after deletion the old token is refused`.
  - `deleting removes the pet photo file and leaves another owner's file` (write temp files, point rows at them).
  - `a stored path outside the uploads folder is not deleted` (row with `../outside.txt`).
  - `an admin cannot delete their account here`.
  - `a store owned by the deleted user survives with no owner`.
- [ ] **Step 2: Run** `npm test`. Expected: new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): account export and deletion`.

---

### Task 5: Mobile — translated errors, consent, password reset, account screen

**Files:** Create `mobile/lib/core/api_errors.dart`, `mobile/lib/features/auth/reset_password_screen.dart`, `mobile/lib/features/profile/account_screen.dart`, `mobile/test/api_errors_test.dart`, `mobile/test/auth_flow_test.dart`. Modify `mobile/lib/core/api_client.dart`, `mobile/lib/core/config.dart`, `mobile/lib/features/auth/auth_provider.dart`, `register_screen.dart`, `forgot_password_screen.dart`, `login_screen.dart`, `mobile/lib/features/profile/settings_screen.dart`, `profile_screen.dart`, both `.arb` files, `mobile/pubspec.yaml` (`share_plus`, `path_provider`).

**Interfaces — produces:**
- `ApiException` gains `final String? code` (from the body's `code`).
- `String errorText(AppLocalizations l10n, Object error)` — maps `ApiException.code` to translated text; unknown codes give the translated generic message with the status; non-API errors give the translated "no connection" message.
- `AuthProvider.register(email, password, {required bool acceptedTerms})`, `requestPasswordReset(email)`, `resetPassword(email, code, password)`, `deleteAccount({String? password, String? confirmEmail})`, `Future<String> exportAccount()` (returns the JSON text).
- `String privacyUrl` in `config.dart` from `--dart-define=PRIVACY_URL`, default `https://petapp.example/privacy`.

**Decisions:**
- Register screen: a checkbox "I accept the privacy terms" with the words linking to `privacyUrl` (opens with `url_launcher`); the Register button stays disabled until it is ticked. Password hint and validation say 8 characters.
- Forgot password: after sending, the app moves to the reset screen (email carried over) with fields for the 6-digit code, new password and confirmation. Success signs the owner in.
- Settings gets an "Account" row opening `AccountScreen`: "Download my data" (writes `petapp-export.json` to a temporary folder and opens the share sheet) and "Delete my account" (a confirmation dialog that asks for the password, in red, explaining it cannot be undone). Success returns to the sign-in screen.
- Sign-in, register, forgot and reset screens show `errorText(...)`, never `toString()`.
- Greek text follows the conventions of the existing `.arb` file.

- [ ] **Step 1: Write failing tests.** `api_errors_test.dart`: one case per code above in both languages for at least `invalid_credentials`, `rate_limited`, `terms_required`, `invalid_code`; `an unknown code falls back to the generic message with the status`; `a network error gives the no-connection message`; `ApiException carries the code from the body`. `auth_flow_test.dart` (with `MockClient`): `register sends accepted_terms and the app locale`; `resetPassword stores the returned token and signs in`; `deleteAccount clears the token and signs out`; widget test `the register button is disabled until the terms are accepted`; widget test `a refused sign-in shows the Greek invalid-credentials text`.
- [ ] **Step 2: Run** `flutter test`. Expected: new tests fail to compile or fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: all pass, no errors.
- [ ] **Step 5: Commit** `feat(mobile): translated errors, consent, password reset, account screen`.

---

### Task 6: Google and Apple sign-in on the server

**Files:** Create `backend/src/auth/identity.ts`, `backend/src/auth/social.ts`, `backend/test/identity.test.ts`, `backend/test/social.test.ts`. Modify `backend/src/auth/controller.ts`, `backend/src/auth/routes.ts`, `backend/src/config/env.ts`, `backend/.env.example`, `backend/README.md`, `backend/package.json` (`jose`).

**Interfaces — produces:**
- `type VerifiedIdentity = { provider: 'google' | 'apple'; subject: string; email: string | null; emailVerified: boolean }`
- `verifyIdentityToken(provider, token, options?: { keys?: JWTVerifyGetKey; now?: Date }): Promise<VerifiedIdentity>` — throws `IdentityError` for anything not acceptable. `options.keys` lets tests supply their own key set.
- `signInWithIdentity(pool, identity, input: { acceptedTerms: boolean; locale?: string }): Promise<{ user; created: boolean }>` — throws `SocialError` with a `code`.
- `Env.googleClientIds: string[]`, `Env.appleClientIds: string[]` from comma-separated `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`.

**Decisions:**
- Google: issuer `https://accounts.google.com` or `accounts.google.com`; keys from `https://www.googleapis.com/oauth2/v3/certs`; audience must be one of `googleClientIds`.
- Apple: issuer `https://appleid.apple.com`; keys from `https://appleid.apple.com/auth/keys`; audience must be one of `appleClientIds`. Apple's `email_verified` may arrive as the string `"true"`.
- Algorithms accepted: `RS256` only. Expiry is enforced. An empty client-ID list refuses every token for that provider with 503 `provider_not_configured`.
- `POST /auth/google { id_token, accepted_terms?, locale? }`, `POST /auth/apple { identity_token, accepted_terms?, locale? }` answer `{ user, token }`.
- `signInWithIdentity` rules, in order:
  1. An identity row for `(provider, subject)` exists: sign that user in.
  2. Otherwise, the token has an email, `emailVerified` is true, and a user with that email (case-insensitive) exists: add the identity row and sign that user in.
  3. Otherwise, the token has an email that matches an existing user but is **not** verified: refuse with 409 `email_unverified`. No link, no new account.
  4. Otherwise a new account: requires `acceptedTerms`, else 409 `terms_required` (the app then shows the consent box and sends again). Creates the user with a null password, role `owner`, the consent fields, and the identity row, in one transaction. A token with no email creates the user with the placeholder email `<provider>-<subject>@users.petapp.invalid`.
- `POST /auth/login` for an account with no password answers 401 `invalid_credentials` like any wrong password.
- These endpoints share the per-address sign-in limit from Task 1.

- [ ] **Step 1: Write failing tests.** `identity.test.ts` (tokens signed in the test with a generated RSA key, keys supplied through `options.keys`): `accepts a well-formed Google token`; `refuses a token for another audience`; `refuses an expired token`; `refuses a token signed by another key`; `refuses the wrong issuer`; `refuses an HS256 token`; `reads Apple's string email_verified`; `refuses everything when no client IDs are configured`. `social.test.ts`: `a new Google user without accepted_terms gets 409 terms_required and no account`; `with accepted_terms the account is created with consent recorded and no password`; `the same identity signs in again without a second account`; `a verified email links to the existing password account, which keeps its password`; `an unverified email matching an existing account is refused with 409 email_unverified and nothing is linked`; `a social-only account cannot sign in with a password`; `a token without an email creates an account with a placeholder address`.
- [ ] **Step 2: Run** `npm test`. Expected: new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): Google and Apple sign-in`.

---

### Task 7: Mobile — Google and Apple sign-in, biometric unlock

**Files:** Create `mobile/lib/features/auth/social_sign_in.dart`, `mobile/test/social_sign_in_test.dart`, `mobile/test/biometric_gate_test.dart`. Modify `mobile/lib/features/auth/login_screen.dart`, `auth_provider.dart`, `mobile/lib/main.dart`, `mobile/lib/core/biometric_service.dart`, both `.arb` files, `mobile/README.md`.

**Interfaces — produces:**
- `abstract class IdentityTokenSource { Future<String?> googleIdToken(); Future<String?> appleIdentityToken(); }` with a real implementation over the two plugins and a fake for tests. `null` means the owner cancelled.
- `AuthProvider.signInWithGoogle(String idToken, {bool acceptedTerms = false})`, `signInWithApple(String identityToken, {bool acceptedTerms = false})`.
- `bool shouldLock({required bool enabled, required bool available, required DateTime? backgroundedAt, required DateTime now})` — true at cold start (`backgroundedAt == null`) and after 5 minutes or more in the background, only when enabled and available.

**Decisions:**
- The sign-in screen's Google and Apple buttons get a token from `IdentityTokenSource` and call the provider. On `terms_required` the app shows a dialog with the same consent checkbox and privacy link as registration, then repeats the call with `acceptedTerms: true`. Cancelling at any point leaves the owner on the sign-in screen with no error.
- The Apple button is shown on iOS only. Google is shown on both.
- No token, email or other detail is printed to the log. The existing `debugPrint` of the ID token is removed.
- `AuthWrapper` uses `shouldLock` at start and on resume, and shows the existing `BiometricScreen` when it is true. A failed or cancelled check keeps the lock screen up and offers "Sign out".
- `mobile/README.md` documents what the owner of the project must set up: Google client IDs for Android and iOS, the Apple "Sign in with Apple" capability, and the matching `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS` on the server.

- [ ] **Step 1: Write failing tests.** `social_sign_in_test.dart` (fake token source, `MockClient`): `a Google token is exchanged for a session`; `terms_required leads to a second call with accepted_terms true after the owner accepts`; `declining the terms makes no second call and stays signed out`; `cancelling Google makes no request`; widget test `the Apple button is absent on Android`. `biometric_gate_test.dart`: `locks at cold start when enabled and available`; `does not lock when disabled`; `does not lock when the phone has no biometrics`; `locks after 5 minutes in the background, not after 4`.
- [ ] **Step 2: Run** `flutter test`. Expected: new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `flutter test && flutter analyze`. Expected: all pass, no errors.
- [ ] **Step 5: Commit** `feat(mobile): Google and Apple sign-in, biometric unlock`.

---

### Task 8: Close the loop

- [ ] **Step 1:** Add `backend/tsconfig.test.json` extending the main one and including `test/**/*`; `npm run typecheck` checks both. Fix what it finds.
- [ ] **Step 2:** Update `SCOPE.md` "Open questions" with what the project owner must supply before release: an SMTP account, Google client IDs, an Apple developer account, and the privacy terms text and address.
- [ ] **Step 3: Run** every check: `npm test && npm run typecheck` in `backend/`; `npm run typecheck && npm run build` in `web-vet/`; `flutter test && flutter analyze` in `mobile/`. Expected: all pass.
- [ ] **Step 4: Commit** `chore: type-check backend tests; record what the owner must supply`.
