# Stage 6a: Shops, Wish Lists and Offers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A shop publishes offers; an owner hears only about offers that match what they listed for their pets; the shop sees what owners are asking for, as counts.

**Architecture:** The older catalogue code (`backend/src/stores`, products, favourites, integrations, price history) is removed: it was untested, insecure and built for a different model. New tables `shops`, `wish_items`, `offers`, `offer_codes`, `offer_events`. Matching is done in SQL on a normalised form of the text (lower case, accents removed). Notifications go through the stage 4 outbox as kind `offer` (3 a week, held in quiet hours, switchable). Shop owners use the web dashboard with their ordinary account; admins approve shops there. Owners use the phone app.

**Tech Stack:** Express, PostgreSQL, Vitest + Supertest; React + Vite (`web-vet`); Flutter.

**Spec:** `SCOPE.md`, section "Shops".

## Global Constraints

- A shop is visible to owners, and its offers are sent, only while its status is `approved`. Only an admin changes status. A shop owner can never change status or owner.
- An owner is notified only about offers matching a wish item of a pet they own. No general advertising: the app's offers list shows matching offers only.
- Reach: each owner chooses `anywhere` (default) or `nearby`. `nearby` means within 20 km of the place the owner saved; an offer from a shop with no map position never counts as nearby.
- Demand is shown to a shop as counts of owners per wish, never names, pets or places.
- The app takes no orders and no payments. Each offer says how to get it: `in_shop`, `shipped` (link or phone), `delivery` (link). Links must be `https://`.
- Counting: in the shop, the owner shows a personal code and the shop marks it used (once per owner per offer); for the other two, taps on the link are counted. A shop may attach a coupon code.
- Every request field is checked against a fixed list; no request key ever reaches SQL as a column name.
- Shop photos and offer images wait for stage 6b, which adds public file storage for places.

## Review Focus

1. A shop owner reaching another shop's offers, codes or demand, or approving themselves. Expected: 404/403; status untouched.
2. An offer notifying people it should not: no matching wish, a carer, the pet was deleted, the wish removed, outside reach, shop not approved, offer not yet started or already ended, or twice for the same offer. Expected: none.
3. Matching misses obvious equals: case, Greek accents, extra spaces, Latin/Greek brand spelling kept as typed. Expected: case, accents and spaces ignored; nothing cleverer.
4. Demand revealing a person. Expected: only text and a count.
5. A code used twice, used at another shop, or guessed. Expected: refused; codes are random and belong to one offer.

---

### Task 1: Shops and admin approval (backend)

Create `backend/migrations/009_shops.sql` (drops the old catalogue tables and types; creates the new tables; adds `users.offers_reach`, `home_lat`, `home_lng`), `backend/src/shops/{shops,routes}.ts`; delete `backend/src/stores/`; drop `authenticate`/`requireStoreOwner`. Test `backend/test/shops.test.ts`.

Produces: `POST /api/shops` (register, pending), `GET /api/shops/mine`, `GET /api/shops/:id` (approved, or own, or admin), `PUT /api/shops/:id` (owner or admin; fixed fields), `GET /api/admin/shops?status=`, `PUT /api/admin/shops/:id/status`, `PUT /api/admin/shops/:id/owner {email}`.

### Task 2: Wish lists, offers, matching, counting, demand (backend)

Create `backend/src/shops/{text,wishes,offers,announce}.ts`. Tests `wishes.test.ts`, `offers.test.ts`.

Produces: `GET/POST /api/pets/:petId/wishes`, `DELETE /api/wishes/:id`; a food reminder adds its food as a wish; `GET/POST /api/shops/:id/offers`, `PUT /api/shop-offers/:id`, `DELETE /api/shop-offers/:id` (withdraw); `announceOffers(pool, now)` (also on the dispatcher timer); `GET /api/offers`, `GET /api/offers/:id` (with the owner's code for `in_shop`), `POST /api/offers/:id/tap`; `POST /api/shops/:id/redeem {code}`; `GET /api/shops/:id/demand`; `GET/PUT /api/users/me/offer-reach`.

### Task 3: Web dashboard

Shop owners can sign in; they see their shop, its offers with counts, demand, and a field to mark a code used. Admin keeps approve/reject and can set a shop's owner. Old product/category/integration screens removed. `npm run typecheck` and `npm run build` clean.

### Task 4: Phone app

Wish list per pet (on the pet screen), an Offers screen with matching offers, offer detail (how to get it, code or link, coupon), and the reach setting. Tests `mobile/test/offers_test.dart`.

Then: both reviews, one fix pass, push.
