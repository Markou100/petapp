# Stage 6b: Pet-Friendly Places, Door Stickers, Points and the Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Owners find pet-friendly places and shops on a map, scan a door sticker to earn points on their first visit, and say whether the place was as described. An admin adds places, prints stickers and handles reports.

**Architecture:** Places are a new table, added by an admin. Shops and places share one "listing" view for the map, stickers, check-ins, reports and photos. A sticker is a QR holding `PUBLIC_URL/p/<code>`: scanned with a phone camera it opens a public page about the place; scanned inside the app it is a check-in. Photos are stored outside the private pet files, cleaned of metadata, and served publicly.

**Tech Stack:** Express, PostgreSQL, Vitest + Supertest, `qrcode` (sticker images); React dashboard; Flutter with `mobile_scanner`, `google_maps_flutter`, `geolocator`.

**Spec:** `SCOPE.md`, sections "Pet-friendly places" and "Admin".

## Global Constraints

- A place has a name, address, hours, photo, map position, a kind (café, bar, restaurant, other) and declares: pets inside or outside only, water bowl provided, any size limit. Only an admin adds or changes places.
- Every place and every approved shop has one sticker code, random, never sequential, replaceable by an admin.
- A check-in earns 10 points once per listing per person, ever, and only when the phone is within 150 m of the listing. Repeat scans earn nothing and say so. A listing with no map position cannot be checked into.
- After a check-in the app asks once whether the place was pet-friendly as described. Three "no" answers from different people flag the place for the admin. No reviews, no stars, no text.
- Owners can report a listing with a short reason. Admin sees reports and flagged places and can hide a listing; a hidden listing leaves the map, its page and check-ins.
- The public page shows the listing's public details and a link to install the app. It never shows who keeps a shop, visit counts, or anything about owners.
- Photos: JPEG or PNG only, at most 5 MB, stored with location and author data removed.
- Points are a number on the owner's profile. Nothing is redeemed for them in this stage.

## Review Focus

1. Points earned without being there: no position sent, a position far away, the same sticker twice, a replaced sticker, a hidden listing, two simultaneous scans. Expected: no points; at most one award ever.
2. A keeper or owner changing a place, a sticker or a report's outcome. Expected: admin only.
3. The public page or the map leaking private data, or showing hidden, pending or suspended listings. Expected: never.
4. Hostile text in a place name or report reason; a hostile "photo" (HTML, SVG, oversized). Expected: shown as text; refused.
5. Feedback and reports used to bury a competitor: many "no" answers or reports from one account. Expected: one answer per check-in, one open report per person per listing.

---

### Task 1: Places, stickers, photos and the public page (backend)

`backend/migrations/010_places.sql`, `backend/src/places/{places,stickers,photos,page,routes}.ts`. Test `backend/test/places.test.ts`.

Produces: admin `GET/POST /api/admin/places`, `PUT /api/admin/places/:id`, `PUT /api/admin/listings/:kind/:id/hidden`, `POST /api/admin/listings/:kind/:id/sticker` (replace), `GET /api/admin/listings/:kind/:id/sticker.svg`; `POST /api/listings/:kind/:id/photo` (admin for places; keeper or admin for shops); public `GET /media/:name`, `GET /p/:code`; `GET /api/map` (visible shops and places).

### Task 2: Check-ins, points, feedback and reports (backend)

`backend/src/places/{checkins,reports}.ts`. Test `backend/test/checkins.test.ts`.

Produces: `POST /api/checkins {code, lat, lng}`, `POST /api/checkins/:id/feedback {as_described}`, `GET /api/users/me/points`, `POST /api/listings/:kind/:id/reports {reason}`, admin `GET /api/admin/reports`, `PUT /api/admin/reports/:id/resolve`, `GET /api/admin/flagged`.

### Task 3: Web dashboard (admin)

Places list and form, photo upload, sticker to print, hide/show, reports and flagged places. Type-check and build clean.

### Task 4: Phone app

The map tab fed from `/api/map` (list and pins, filters for shops and places, details sheet with report), "Scan a sticker" with the camera, the result and the one question afterwards, points on the profile. Tests `mobile/test/places_test.dart`.

Then: both reviews, one fix pass, push.
