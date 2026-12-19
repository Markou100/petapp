# Stage 0: Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the kept code start from an empty database, be testable, be configurable per environment, and speak Greek and English, so every later stage builds on something verified.

**Architecture:** The backend gains a small SQL migration runner, an Express app separated from the server start so tests can drive it, and one module that validates environment settings at startup. The mobile app gets its server address from a build setting and its text from generated localisation classes. A CI workflow runs all checks on every push.

**Tech Stack:** Node 20, Express 4, TypeScript, PostgreSQL 15, `pg`; Vitest and Supertest (new); Flutter 3.38 with `flutter_localizations` and `intl` (new); React + Vite; GitHub Actions.

**Spec:** `SCOPE.md`

## Global Constraints

- Language: Greek and English, Greek by default.
- "Pilot" is the first market, built to production quality, not a prototype.
- Treat owner and pet health data as GDPR-sensitive; no public file URLs (enforced in stage 2, do not make it worse here).
- No claim of government approval or connection anywhere in text.
- Roles that exist: `owner` and `admin` only. Vets have no accounts.
- Do not re-add anything listed under "Not in the pilot" in `SCOPE.md`.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. **A database left over from the old setup** (a developer's existing Docker volume). Expected: `migrate` stops with a message saying to reset the database, and changes nothing. Test in Task 2.
2. **A required setting is missing or still the example value** (`JWT_SECRET`, `DATABASE_URL`). Expected: the server refuses to start and names every missing setting. Test in Task 3.
3. **A migration fails halfway.** Expected: nothing from that file is applied or recorded, and earlier files stay applied. Test in Task 2.
4. **The server answers with something that is not JSON** (a proxy's HTML error page, an empty body). Expected: the mobile app shows an error with the status code and does not crash on parsing. Test in Task 5.
5. **The phone's language is neither Greek nor English.** Expected: the app shows Greek; a saved choice always wins. Test in Task 6.

## Before starting

- [ ] Fast-forward `main` to `park-out-of-scope`, then create branch `stage-0-foundations` from `main`.
- [ ] Mobile tasks (5 and 6) need a working Dart. On this machine `dart --version` hangs because the Flutter install carries the macOS quarantine flag. The machine's owner must clear it (`xattr -dr com.apple.quarantine /opt/homebrew/Caskroom/flutter`) or reinstall Flutter. Do not do this without their say-so. Tasks 1 to 4 and 7 do not depend on it.

## File structure

| File | Responsibility |
|---|---|
| `backend/src/app.ts` (new) | Builds and exports the Express app; no listening, no process exit |
| `backend/src/index.ts` | Loads settings, connects Redis, starts listening, handles shutdown |
| `backend/src/config/env.ts` (new) | Reads and validates environment settings |
| `backend/src/db/migrate.ts` (new) | Applies SQL files in order, records them |
| `backend/src/db/migrate-cli.ts` (new) | Command-line entry for `migrate` |
| `backend/src/db/create-admin.ts` (new) | Creates or updates the admin account from settings |
| `backend/migrations/001_initial.sql` (new) | The whole schema the kept code needs |
| `backend/scripts/test-db.sh` (new) | Starts and stops a throwaway local Postgres for tests |
| `backend/test/` (new) | Vitest setup and tests |
| `mobile/lib/core/config.dart` (new) | The server address, from a build setting |
| `mobile/lib/core/locale_provider.dart` (new) | Chosen language, saved on the phone |
| `mobile/lib/l10n/app_el.arb`, `app_en.arb` (new) | Text in each language |
| `.github/workflows/ci.yml` (new) | Runs all checks |

Deleted: `backend/schema.sql`, `backend/seed.sql`, `backend/src/stores/schema.sql`, `backend/src/migrations/vet_connectivity.sql`.

---

### Task 1: Backend test harness

**Files:**
- Create: `backend/src/app.ts`, `backend/vitest.config.ts`, `backend/scripts/test-db.sh`, `backend/test/setup.ts`, `backend/test/health.test.ts`
- Modify: `backend/src/index.ts`, `backend/package.json`, `.gitignore` (add `backend/.tmp/`)

**Interfaces:**
- Produces: `createApp(): express.Express` in `backend/src/app.ts`; `npm test` and `npm run typecheck` in `backend/`; the test database address in `TEST_DATABASE_URL`, default `postgresql://localhost:54329/petapp_test`; `testPool` (a `pg.Pool` on that address) exported from `backend/test/setup.ts`.

- [ ] **Step 1: Add dev dependencies** `vitest`, `supertest`, `@types/supertest`. Add scripts `"test": "vitest run"` and `"typecheck": "tsc --noEmit"`.

- [ ] **Step 2: Write `backend/scripts/test-db.sh`** taking `start` or `stop`. `start` creates a Postgres cluster in `backend/.tmp/pg` with `initdb` if absent, starts it on port 54329 with `pg_ctl`, and creates database `petapp_test`. It is safe to run twice. `stop` stops it. Uses the `initdb` and `pg_ctl` found on `PATH`, falling back to `/opt/homebrew/opt/postgresql@15/bin`.

- [ ] **Step 3: Write the failing test** `backend/test/health.test.ts`

```ts
import request from 'supertest';
import { createApp } from '../src/app';

test('health endpoint answers ok', async () => {
  const res = await request(createApp()).get('/health');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('ok');
});

test('unknown api route answers 404 as JSON', async () => {
  const res = await request(createApp()).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
```

- [ ] **Step 4: Run** `npm test` in `backend/`. Expected: FAIL, `../src/app` not found.

- [ ] **Step 5: Create `createApp()`** by moving everything that configures the Express app out of `index.ts` into `app.ts`. Add a JSON 404 handler for unmatched `/api` routes before the error handler. `index.ts` keeps Redis start, `listen` and `SIGTERM`.

- [ ] **Step 6: Write `vitest.config.ts`** with `globals: true`, `fileParallelism: false`, `setupFiles: ['test/setup.ts']`. `test/setup.ts` sets `process.env.DATABASE_URL` from `TEST_DATABASE_URL` and `JWT_SECRET` to a 40-character test value before any import of `src`, and exports `testPool`.

- [ ] **Step 7: Run** `scripts/test-db.sh start && npm test && npm run typecheck`. Expected: 2 tests pass, no type errors.

- [ ] **Step 8: Commit** `test(backend): add test harness and separate the app from the server`.

---

### Task 2: One database setup from scratch

**Files:**
- Create: `backend/migrations/001_initial.sql`, `backend/src/db/migrate.ts`, `backend/src/db/migrate-cli.ts`, `backend/src/db/create-admin.ts`, `backend/test/migrate.test.ts`, `backend/test/smoke.test.ts`, `backend/README.md`
- Modify: `backend/test/setup.ts`, `backend/package.json`, `backend/Dockerfile`, `docker-compose.yml`, `backend/src/pets/controller.ts`, `backend/src/medical-records/controller.ts`, `backend/src/auth/controller.ts`, `backend/src/auth/routes.ts`
- Delete: `backend/schema.sql`, `backend/seed.sql`, `backend/src/stores/schema.sql`, `backend/src/migrations/`

**Interfaces:**
- Consumes: `createApp()`, `testPool` from Task 1.
- Produces: `migrate(pool: Pool, dir?: string): Promise<string[]>` returning the file names it applied; `createAdmin(pool: Pool, email: string, password: string): Promise<void>`; scripts `npm run migrate` and `npm run create-admin`; `resetDatabase(): Promise<void>` exported from `backend/test/setup.ts` (drops and recreates schema `public`, then runs `migrate`).

**Decisions:**
- `001_initial.sql` contains exactly the tables the kept code queries: `users`, `pets`, `vaccinations`, `medical_history`, `reminders`, `notifications`, and the stores tables from `src/stores/schema.sql`. No `vet_connections`, `messages`, `appointments`, `vet_availability` or community tables.
- `user_role` is `('owner', 'admin')`. The vet-only columns on `users` (`license_number`, `license_verified`, `specialization`, `office_*`, `slot_duration`, `clinic_name`) are left out; remove them from `users/controller.ts` queries too.
- Access to a pet is by `owner_id` only. Remove every `vet_connections` subquery and the vet branch in `getPets`.
- `POST /auth/register` ignores any `role` in the body and always creates an `owner`.
- Migration files are named `NNN_name.sql`, applied in name order, each inside one transaction, recorded in `schema_migrations(filename text primary key, applied_at timestamptz not null default now())`.
- If `schema_migrations` is absent and a `users` table exists, `migrate` throws `Error('This database was created by the old setup. Reset it before migrating; see backend/README.md.')` and changes nothing.
- The container runs `migrate` before starting the server. `docker-compose.yml` no longer mounts a schema file into Postgres.

- [ ] **Step 1: Write the failing tests** `backend/test/migrate.test.ts`

```ts
test('applies all migrations to an empty database', async () => {
  await emptyDatabase();
  const applied = await migrate(testPool);
  expect(applied).toEqual(['001_initial.sql']);
  for (const t of ['users', 'pets', 'vaccinations', 'medical_history', 'reminders', 'notifications', 'stores']) {
    expect(await tableExists(t)).toBe(true);
  }
  for (const t of ['vet_connections', 'messages', 'appointments', 'community_posts']) {
    expect(await tableExists(t)).toBe(false);
  }
});

test('running again applies nothing', async () => {
  expect(await migrate(testPool)).toEqual([]);
});

test('refuses a database from the old setup and changes nothing', async () => {
  await emptyDatabase();
  await testPool.query('CREATE TABLE users (id int)');
  await expect(migrate(testPool)).rejects.toThrow(/old setup/);
  expect(await tableExists('schema_migrations')).toBe(false);
});

test('a failing migration applies nothing from that file', async () => {
  await emptyDatabase();
  const dir = tempDirWith({
    '001_ok.sql': 'CREATE TABLE a (id int);',
    '002_bad.sql': 'CREATE TABLE b (id int); SELECT nonsense_function();',
  });
  await expect(migrate(testPool, dir)).rejects.toThrow();
  expect(await tableExists('a')).toBe(true);
  expect(await tableExists('b')).toBe(false);
  const rows = await testPool.query('SELECT filename FROM schema_migrations');
  expect(rows.rows.map(r => r.filename)).toEqual(['001_ok.sql']);
});
```

`emptyDatabase`, `tableExists` and `tempDirWith` are small helpers in the test file.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, `migrate` not found.

- [ ] **Step 3: Write `001_initial.sql` and implement `migrate`** per the decisions above. Default `dir` is `<cwd>/migrations`.

- [ ] **Step 4: Run** `npm test`. Expected: the four migration tests pass.

- [ ] **Step 5: Write the failing test** `backend/test/smoke.test.ts`

```ts
beforeAll(resetDatabase);

test('an owner can register, add a pet and list it', async () => {
  const app = createApp();
  const reg = await request(app).post('/api/auth/register')
    .send({ email: 'a@example.com', password: 'correct-horse-9' });
  expect(reg.status).toBe(201);
  const auth = { Authorization: `Bearer ${reg.body.token}` };
  const pet = await request(app).post('/api/pets').set(auth).field('name', 'Rex').field('species', 'dog');
  expect(pet.status).toBe(201);
  const list = await request(app).get('/api/pets').set(auth);
  expect(list.body.map((p: any) => p.name)).toEqual(['Rex']);
});

test('registering with role vet or admin still creates an owner', async () => {
  for (const role of ['vet', 'admin']) {
    const res = await request(createApp()).post('/api/auth/register')
      .send({ email: `${role}@example.com`, password: 'correct-horse-9', role });
    expect(res.body.user.role).toBe('owner');
  }
});

test('one owner cannot read another owner\'s pet', async () => {
  // register b@example.com, request GET /api/pets/<Rex id>, expect 404
});

test('createAdmin makes an account that can log in as admin, and is repeatable', async () => {
  await createAdmin(testPool, 'admin@example.com', 'a-long-admin-password');
  await createAdmin(testPool, 'admin@example.com', 'a-long-admin-password');
  const res = await request(createApp()).post('/api/auth/login')
    .send({ email: 'admin@example.com', password: 'a-long-admin-password' });
  expect(res.body.user.role).toBe('admin');
});
```

- [ ] **Step 6: Run** `npm test`. Expected: FAIL on the role test and on `createAdmin`.

- [ ] **Step 7: Change the controllers and routes** per the decisions; implement `createAdmin` (bcrypt cost 10, upsert on email, role `admin`). `create-admin` script reads `ADMIN_EMAIL` and `ADMIN_PASSWORD` and refuses a password shorter than 12 characters.

- [ ] **Step 8: Update `Dockerfile` and `docker-compose.yml`**, delete the old SQL files, and write `backend/README.md` covering: first run, `migrate`, `create-admin`, running tests, and how to reset an old database (`docker compose down -v`).

- [ ] **Step 9: Run** `npm test && npm run typecheck`. Expected: all pass.

- [ ] **Step 10: Commit** `feat(backend): single migration path, owner-only pet access, admin creation`.

---

### Task 3: Backend settings validated at startup

**Files:**
- Create: `backend/src/config/env.ts`, `backend/test/env.test.ts`
- Modify: `backend/src/index.ts`, `backend/src/app.ts`, `backend/src/config/db.ts`, `backend/src/middleware/auth.ts`, `backend/src/auth/controller.ts`, `backend/.env.example`, `docker-compose.yml`

**Interfaces:**
- Produces: `loadEnv(source?: NodeJS.ProcessEnv): Env` where `Env = { port: number; databaseUrl: string; jwtSecret: string; corsOrigins: string[]; redisUrl?: string }`; `env` (the loaded value) for the rest of the code. `createApp()` reads `env.corsOrigins`.

**Decisions:**
- Required: `DATABASE_URL`, `JWT_SECRET`. `JWT_SECRET` must be at least 32 characters and must not contain `change-in-production`.
- `CORS_ORIGINS` is a comma-separated list; empty means no browser origin is allowed. `.env.example` sets it to `http://localhost:5173`.
- `PORT` defaults to 3000.
- `loadEnv` collects every problem and throws one error listing them all.
- No code reads `process.env.JWT_SECRET` or `process.env.DATABASE_URL` directly after this task.
- `docker-compose.yml` takes `JWT_SECRET` from the caller's environment with `${JWT_SECRET:?set JWT_SECRET}`.

- [ ] **Step 1: Write the failing test** `backend/test/env.test.ts`

```ts
const good = { DATABASE_URL: 'postgresql://x/y', JWT_SECRET: 'a'.repeat(32) };

test('accepts a complete configuration with defaults', () => {
  expect(loadEnv(good)).toMatchObject({ port: 3000, corsOrigins: [], redisUrl: undefined });
});

test('names every missing setting in one error', () => {
  expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
});

test('rejects a short secret and the example secret', () => {
  expect(() => loadEnv({ ...good, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  expect(() => loadEnv({ ...good, JWT_SECRET: 'your-super-secret-jwt-key-change-in-production' })).toThrow(/JWT_SECRET/);
});

test('splits CORS origins and trims them', () => {
  expect(loadEnv({ ...good, CORS_ORIGINS: 'http://a.gr, http://b.gr' }).corsOrigins)
    .toEqual(['http://a.gr', 'http://b.gr']);
});
```

Add to `health.test.ts`:

```ts
test('a browser origin that is not allowed gets no CORS header', async () => {
  const res = await request(createApp()).get('/health').set('Origin', 'http://evil.example');
  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, `loadEnv` not found.
- [ ] **Step 3: Implement `loadEnv`** and replace every direct `process.env` read listed above.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(backend): validate settings at startup and restrict CORS`.

---

### Task 4: Web dashboard address and type check

**Files:**
- Create: `web-vet/.env.example`, `web-vet/src/vite-env.d.ts` (if absent)
- Modify: `web-vet/src/api.ts`, `web-vet/src/features/admin/StoresList.tsx`, `web-vet/package.json`

**Decisions:**
- `API_URL` is `import.meta.env.VITE_API_URL`, falling back to `http://localhost:3000/api` only when `import.meta.env.DEV` is true. A production build without it fails at load with `Error('VITE_API_URL is not set')`.
- `api.getPendingStores` returns rows with `status: string` in its type (the backend already sends it), which removes the error at `StoresList.tsx:35`.
- Add script `"typecheck": "tsc --noEmit"`.

- [ ] **Step 1: Run** `npm run typecheck` in `web-vet/`. Expected: FAIL with one error in `StoresList.tsx`.
- [ ] **Step 2: Make the changes above.**
- [ ] **Step 3: Run** `npm run typecheck && npm run build`. Expected: no errors.
- [ ] **Step 4: Commit** `fix(web): configurable API address and clean type check`.

---

### Task 5: Mobile server address and safe responses

**Files:**
- Create: `mobile/lib/core/config.dart`, `mobile/test/api_client_test.dart`
- Modify: `mobile/lib/core/api_client.dart`, `mobile/lib/core/file_upload_service.dart`, `mobile/README.md` (create if absent)

**Interfaces:**
- Produces: `String apiBaseUrl` and `String serverBaseUrl` in `config.dart`; `normaliseBaseUrl(String raw) -> String`; `class ApiException implements Exception { final int statusCode; final String message; }`; `ApiClient.httpClient` (a settable `http.Client`, for tests).

**Decisions:**
- The address comes from `String.fromEnvironment('API_BASE_URL', defaultValue: 'http://10.0.2.2:3000/api')`, passed with `--dart-define`.
- `normaliseBaseUrl` trims spaces and trailing slashes. `serverBaseUrl` is `apiBaseUrl` without a trailing `/api`.
- `FileUploadService` uses `apiBaseUrl`; its own copy of the address is removed.
- A response outside 200 to 299 throws `ApiException`. Its message is the body's `error` field when the body is JSON with one, otherwise `Request failed (<status>)`. A 2xx response with an empty body returns `null`; a 2xx response that is not JSON throws `ApiException`.

- [ ] **Step 1: Write the failing test** `mobile/test/api_client_test.dart`

```dart
test('normaliseBaseUrl trims slashes and spaces', () {
  expect(normaliseBaseUrl(' https://api.example.gr/api/ '), 'https://api.example.gr/api');
});

test('a JSON error body becomes its error message', () async {
  ApiClient.httpClient = MockClient((_) async => http.Response('{"error":"Pet not found"}', 404));
  expect(() => ApiClient.get('/pets/x'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Pet not found')
          .having((e) => e.statusCode, 'statusCode', 404)));
});

test('an HTML error page does not crash parsing', () async {
  ApiClient.httpClient = MockClient((_) async => http.Response('<html>Bad Gateway</html>', 502));
  expect(() => ApiClient.get('/pets'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Request failed (502)')));
});

test('an empty 204 body returns null', () async {
  ApiClient.httpClient = MockClient((_) async => http.Response('', 204));
  expect(await ApiClient.delete('/pets/x'), isNull);
});
```

The secure-storage plugin needs `FlutterSecureStorage.setMockInitialValues({})` in `setUp`.

- [ ] **Step 2: Run** `flutter pub get && flutter test test/api_client_test.dart` in `mobile/`. Expected: FAIL to compile, names not found.
- [ ] **Step 3: Implement** `config.dart`, `ApiException`, the injectable client and the response handling.
- [ ] **Step 4: Run** `flutter test`. Expected: 4 tests pass.
- [ ] **Step 5: Run** `flutter analyze`. Fix every **error** it reports anywhere in `lib/` (this is the first time the code left after parking is compiled). Warnings and infos may stay.
- [ ] **Step 6: Document** in `mobile/README.md` how to run against a local and a remote server with `--dart-define=API_BASE_URL=...`.
- [ ] **Step 7: Commit** `feat(mobile): configurable server address and safe response handling`.

---

### Task 6: Greek and English in the mobile app

**Files:**
- Create: `mobile/l10n.yaml`, `mobile/lib/l10n/app_en.arb`, `mobile/lib/l10n/app_el.arb`, `mobile/lib/core/locale_provider.dart`, `mobile/test/locale_test.dart`
- Modify: `mobile/pubspec.yaml`, `mobile/lib/main.dart`, `mobile/lib/features/auth/login_screen.dart`, `register_screen.dart`, `forgot_password_screen.dart`, `mobile/lib/features/dashboard/dashboard_screen.dart`, `mobile/lib/features/profile/settings_screen.dart`

**Interfaces:**
- Produces: generated `AppLocalizations` (import `package:flutter_gen/gen_l10n/app_localizations.dart` or the path the installed Flutter generates); `Locale resolveLocale(String? saved, Locale device)`; `class LocaleProvider extends ChangeNotifier { Locale get locale; Future<void> load(); Future<void> setLocale(Locale locale); }`.

**Decisions:**
- Supported locales: `el` and `en`. Template file is `app_en.arb`.
- `resolveLocale`: a saved choice of `el` or `en` wins. With no saved choice, a device language of `en` gives English and anything else gives Greek.
- The choice is saved with `flutter_secure_storage` under key `locale` (already a dependency; do not add another storage package).
- Settings gets a "Language / Γλώσσα" row with the two choices; changing it takes effect immediately.
- Screens converted in this task: login, register, forgot password, the dashboard's bottom navigation labels, and settings. Every other screen keeps its English text until the stage that rebuilds it; do not convert them here.
- Greek text is written in proper Greek with accents, sentence case, and the informal plural for instructions (for example "Συνδεθείτε").
- `MaterialApp` sets `localizationsDelegates`, `supportedLocales` and `locale` from `LocaleProvider`. The app title is `PetApp` in both.

- [ ] **Step 1: Write the failing test** `mobile/test/locale_test.dart`

```dart
test('saved choice wins over device language', () {
  expect(resolveLocale('en', const Locale('el')), const Locale('en'));
  expect(resolveLocale('el', const Locale('en')), const Locale('el'));
});

test('english device gets English, everything else gets Greek', () {
  expect(resolveLocale(null, const Locale('en', 'GB')), const Locale('en'));
  expect(resolveLocale(null, const Locale('el')), const Locale('el'));
  expect(resolveLocale(null, const Locale('de')), const Locale('el'));
});

test('an unknown saved value is ignored', () {
  expect(resolveLocale('xx', const Locale('en')), const Locale('en'));
});

testWidgets('login screen shows Greek, then English after switching', (tester) async {
  // pump the app's MaterialApp with LocaleProvider at el and LoginScreen as home
  expect(find.text('Σύνδεση'), findsWidgets);
  // call provider.setLocale(const Locale('en')), pumpAndSettle
  expect(find.text('Sign in'), findsWidgets);
});

test('both languages define the same keys', () {
  // read both .arb files, compare key sets ignoring keys starting with '@'
});
```

- [ ] **Step 2: Run** `flutter test test/locale_test.dart`. Expected: FAIL to compile.
- [ ] **Step 3: Add** `flutter_localizations` (sdk) and `intl: any` to `pubspec.yaml`, set `flutter: generate: true`, write `l10n.yaml`, and run `flutter gen-l10n`.
- [ ] **Step 4: Implement** `resolveLocale` and `LocaleProvider`; wire `main.dart`.
- [ ] **Step 5: Move the text** of the five screens into the two `.arb` files and use `AppLocalizations.of(context)`. The login button is `Sign in` / `Σύνδεση`.
- [ ] **Step 6: Run** `flutter test && flutter analyze`. Expected: all tests pass, no errors.
- [ ] **Step 7: Commit** `feat(mobile): Greek and English with Greek as default`.

---

### Task 7: Checks on every push

**Files:**
- Create: `.github/workflows/ci.yml`

**Decisions:**
- Runs on push and pull request, three jobs:
  - `backend`: Node 20, a `postgres:15` service, `TEST_DATABASE_URL` pointing at it, then `npm ci`, `npm run typecheck`, `npm test`.
  - `web`: Node 20, `npm ci`, `npm run typecheck`, `npm run build` with `VITE_API_URL` set to a placeholder.
  - `mobile`: `subosito/flutter-action` pinned to Flutter 3.38.x, then `flutter pub get`, `flutter analyze --no-fatal-infos --no-fatal-warnings`, `flutter test`.
- Action versions are pinned to a major version tag.

- [ ] **Step 1: Write the workflow.**
- [ ] **Step 2: Check** it parses: `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))"`. Expected: no output.
- [ ] **Step 3: Commit** `ci: run backend, web and mobile checks on every push`.
- [ ] **Step 4:** After the branch is pushed (only when the owner asks for a push), confirm all three jobs are green and fix whatever the first real run shows.
