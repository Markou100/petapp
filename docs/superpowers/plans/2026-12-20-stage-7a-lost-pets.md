# Stage 7a: Lost Pets and Sightings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** An owner marks a pet missing; nearby people who agreed to help are alerted; anyone can report a sighting through a link, the collar code or the app; the owner sees sightings in time order; marking the pet found withdraws everything and thanks those who helped.

**Architecture:** One `lost_reports` row per missing spell, with a random public token. Alerts go through the stage 4 outbox (`lost_pet_nearby` to helpers, `own_pet_alert` to owners). "Nearby" is measured from the place a helper saved, widening on a timer while there is no sighting. The public page `/l/<token>` and its printable poster are plain HTML from the backend, like the collar page, which now shows a missing banner.

**Tech Stack:** Express, PostgreSQL, Vitest + Supertest, `qrcode`; Flutter.

**Spec:** `SCOPE.md`, "Lost pet".

## Global Constraints

- Only an owner marks a pet missing or found. One open report per pet.
- A report holds where and when the pet was last seen and an optional description. The public page shows the pet's name and photo, the last-seen time and area, and the description. Never the owner's name, address, email or the pet's record. A phone number appears only if the owner chose to show one (the collar setting).
- Helpers are people who switched "help find lost pets near me" on and saved a place. The alert goes to helpers within 3 km of the last-seen point; with no sighting it widens to 6 km after 3 hours, 12 km after 6 hours and 25 km after 12 hours. Nobody is alerted twice for one report, and never the pet's own members.
- A sighting has an optional message, contact and location. Each one notifies the owners at once. Sources: the public link, the collar code, the app.
- Marking the pet found: the page says so, queued alerts are not delivered, and everyone who reported a sighting from the app gets a thank-you. Helping earns thanks, not points.
- Sighting and last-seen locations are removed 30 days after the report is closed; sighting locations older than 30 days are removed in any case.
- The app reminds the owner to declare the loss on pet.gov.gr. It makes no claim of doing so itself.
- Limits: sightings through the public link are limited per address and per report, like the collar form.

## Review Focus

1. Someone alerted who should not be: not opted in, too far, the pet's own member, already alerted, alerts switched off, or after the pet was found. Expected: none.
2. The public page leaking the owner or the record, or still showing a pet as missing after it was found. Expected: never.
3. The sighting form used to flood or harass an owner. Expected: limits per address and per report; text capped; shown as text.
4. A carer or stranger marking a pet missing or found, or reading sightings of a pet they do not share. Expected: refused.
5. Locations kept too long, or a helper's saved place visible to anyone. Expected: purged on schedule; never shown.

---

### Task 1: Reports, the public page, poster and sightings (backend)

`backend/migrations/011_lost.sql`, `backend/src/lost/{reports,page,sightings,routes}.ts`; the collar page gains the banner. Test `backend/test/lost.test.ts`.

Produces: `POST /api/pets/:petId/lost` `{last_seen_at, lat, lng, description}`, `GET /api/pets/:petId/lost` (the open report with its link and sightings, or null), `POST /api/pets/:petId/lost/found`; public `GET /l/:token`, `GET /l/:token/photo`, `GET /l/:token/poster`, `POST /l/:token/sighting`.

### Task 2: Helpers, alerts, widening, thanks and purge (backend)

`backend/src/lost/{helpers,alerts}.ts`. Test `backend/test/lost-alerts.test.ts`.

Produces: `GET/PUT /api/users/me/help` `{enabled, lat, lng}`, `GET /api/lost/nearby`, `POST /api/lost/:id/sightings` (from the app), `alertHelpers(pool, now)` and `purgeLostLocations(pool, now)` on the timer.

### Task 3: Phone app

On the pet screen: "Mark as missing" (when, where from the phone, description, the pet.gov.gr reminder), the missing state with the link to share, the poster, sightings in time order with a map link, and "Found". In settings: the help switch. A "Lost pets near you" list with a way to report a sighting. Tests `mobile/test/lost_test.dart`.

Then: both reviews, one fix pass, push.
