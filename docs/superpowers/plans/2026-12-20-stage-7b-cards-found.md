# Stage 7b: Found-Pet Posts and Share Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Someone who finds a pet nobody has reported can post it with a photo and a place, and owners of pets missing nearby are told. An owner can make a picture card of their pet for a birthday, an anniversary or a milestone and share it through the phone's share menu.

**Architecture:** Found posts are a small table with a public photo (cleaned, like listing photos), shown in the app to people nearby and to owners whose pet is missing near the place. Share cards are drawn on the phone from the owner's own pet and turned into an image there; nothing about them touches the server except one new date on the pet ("joined the family on").

**Tech Stack:** Express, PostgreSQL, Vitest + Supertest; Flutter (`RepaintBoundary` to PNG, `share_plus`).

**Spec:** `SCOPE.md`, "Lost pet" (last sentence) and "Share cards".

## Global Constraints

- A found post has a photo (required), a place, an optional description and species. Its place is shown to about a kilometre. It closes when its author closes it or after 30 days. An admin can remove one.
- Owners of pets marked missing within 10 km of a new post are told at once (`own_pet_alert`), without the finder's words on the lock screen. Nobody else is notified.
- The list of found pets is shown to signed-in people within 25 km of the place they give; it never shows who posted. Contact goes through one field the finder chose to fill in.
- One person can have at most 3 open posts and make at most 5 a day.
- Share cards: the pet's photo, name, one line of text, a small app mark and a link. Two shapes: story (9:16) and square. Occasions: birthday, the anniversary of joining the family, and milestones (places visited: 1, 5, 10, 25). Only the owner's own pets appear. The app does not connect to any social network: it hands the image to the phone's share menu.
- The app shows a prompt on the home screen on a birthday or anniversary. No server notification.

## Review Focus

1. A found post revealing its author or an exact place, or staying up after it closed. Expected: never.
2. Found posts used to spam owners of missing pets. Expected: limits per person; one alert per owner per post.
3. A hostile photo or text in a post. Expected: cleaned or refused; shown as text.
4. A card showing a pet the person does not own, or a deceased pet being offered a birthday card. Expected: never.
5. Dates: a birthday on 29 February, an anniversary in its first year, a pet with no birth date. Expected: 29 February is kept on 28 February in other years; nothing in year zero; nothing without a date.

---

### Task 1: Found posts (backend)

`backend/migrations/012_found_posts.sql` (also `pets.joined_on`), `backend/src/lost/found-posts.ts`, routes. Test `backend/test/found-posts.test.ts`.

Produces: `POST /api/found-posts` (multipart: `photo`, `lat`, `lng`, `description`, `species`, `contact`), `GET /api/found-posts?lat&lng`, `GET /api/found-posts/mine`, `POST /api/found-posts/:id/close`, admin `DELETE /api/admin/found-posts/:id`; the pet API accepts and returns `joined_on`.

### Task 2: Phone — found posts

A "Found a pet?" screen (photo, place from the phone, description, contact), the list of found pets nearby, and closing one's own. Reached from the lost-pets screen. Tests `mobile/test/found_posts_test.dart`.

### Task 3: Phone — share cards

`occasionsFor(pet, today, placesVisited)`, the card widget in two shapes, rendering to PNG and sharing, a prompt on the home screen, and "joined the family on" in the pet form. Tests `mobile/test/share_cards_test.dart`.

Then: both reviews, one fix pass, push.
