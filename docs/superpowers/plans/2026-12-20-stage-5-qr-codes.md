# Stage 5: QR Codes (Vet Code and Collar Code) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** An owner can show a vet a temporary QR that opens the pet's record read-only in a browser, and every pet has a permanent collar QR that lets a finder tell the owner the pet was found.

**Architecture:** The public pages are plain HTML rendered by the backend (no app, no account, no JavaScript framework), at `/v/<token>` and `/c/<code>`. The phone app creates and shows the codes through the existing API. A found report reaches the owners through the stage 4 outbox as `own_pet_alert`.

**Tech Stack:** Express, PostgreSQL (raw SQL), Vitest + Supertest; Flutter with `qr_flutter`.

**Spec:** `SCOPE.md` ("Vet code", "Collar code").

## Global Constraints

- Vet code: expires 24 hours after creation; the owner can cancel it sooner; the owner sees when it was first and last opened and how many times. Read-only. No account needed.
- Collar code: permanent until replaced. Shows the pet's name and photo only. Never the record, a surname, an address or an email. A phone number is shown only if an owner chose to.
- Unknown, expired, cancelled and replaced codes give the same "not available" page (404); nothing reveals whether a code ever existed. Exception: a replaced collar code says the tag is no longer in use, with no pet details.
- Public pages: Greek by default, English when the browser asks for it; `Cache-Control: no-store`; `X-Robots-Tag: noindex`; `Referrer-Policy: no-referrer`; a strict Content-Security-Policy; every value from the database is HTML-escaped. A medical disclaimer on the vet page.
- Only owners (`manage`) create or cancel vet codes, replace the collar code, or set the phone. Any member may see the collar code and the found reports.
- Finder location is optional, asked in the browser, and removed from stored reports after 30 days.
- Codes are random (vet: 32 bytes; collar: 10 characters from an unambiguous alphabet) and never sequential.

## Review Focus

1. A code that should no longer work still opens the record: expired, cancelled, pet deleted, creator no longer an owner. Expected: not available.
2. A vet link reaching a file of another pet, or a file no longer on the timeline. Expected: 404.
3. Hostile text in a pet's name, notes or a finder's message (HTML, script). Expected: shown as text.
4. The found form used to flood an owner. Expected: a limit per address and per code; message and contact length capped.
5. The collar page leaking more than name and photo (owner name, email, record). Expected: never.

---

### Task 1: Vet codes (backend)

**Files:** Create `backend/migrations/008_qr.sql`, `backend/src/qr/vet.ts`, `backend/src/qr/pages.ts` (HTML helpers: `escapeHtml`, `page`, `pickLanguage`), `backend/src/qr/routes.ts`; modify `backend/src/app.ts`, `backend/src/config/env.ts` (`PUBLIC_URL`, required in production), `backend/src/pets/routes.ts`. Test: `backend/test/vet-codes.test.ts`.

**Interfaces — Produces:** `POST /api/pets/:petId/vet-codes` → `{id, url, expires_at}` (cancels any earlier active code); `GET /api/pets/:petId/vet-codes` → the active code (with `url`) and the last 10 with `first_opened_at`, `last_opened_at`, `open_count`, `status`; `DELETE /api/vet-codes/:id`; public `GET /v/:token`, `GET /v/:token/files/:fileId`.

- [ ] Tests first (create/list/cancel permissions; page shows pet and entries, escapes HTML; expiry at 24h; cancel; opened counters; file scoping; headers; language), watch them fail, implement, full suite, commit.

### Task 2: Collar code and found reports (backend)

**Files:** Create `backend/src/qr/collar.ts`; modify `routes.ts`, `backend/src/users/account.ts` (export), dispatcher timer (location purge). Test: `backend/test/collar-code.test.ts`.

**Interfaces — Produces:** `GET /api/pets/:petId/collar-code` → `{code, url, phone}` (made on first request); `POST /api/pets/:petId/collar-code/replace`; `PUT /api/pets/:petId/collar-code/phone` `{phone: string|null}`; `GET /api/pets/:petId/found-reports`; public `GET /c/:code`, `GET /c/:code/photo`, `POST /c/:code/found` (form fields `message`, `contact`, `lat`, `lng`); `purgeReportLocations(pool, now)`.

- [ ] Tests first (as above plus: report notifies every owner with `own_pet_alert`, limits, replaced code), implement, suite, commit.

### Task 3: Phone screens

**Files:** Create `mobile/lib/features/qr/qr_api.dart`, `vet_code_screen.dart`, `collar_code_screen.dart`; modify `pet_detail_screen.dart`, both `.arb` files, `pubspec.yaml` (`qr_flutter`). Test: `mobile/test/qr_test.dart`.

- [ ] Tests first (models; vet screen shows QR, expiry and "opened" line, cancel; collar screen shows QR, phone switch, found reports, replace asks to confirm; carers see no owner-only actions), implement, analyze, tests, commit.

Then: both reviews, one fix pass, push.
