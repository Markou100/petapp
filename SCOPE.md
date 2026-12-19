# PetApp scope

Agreed on 2026-12-19. This replaces the MVP scope that used to live in `pet_claude_prompt` (the old text is in git history).

## What the app is

A companion app for pet owners in Greece: one place for the day-to-day care of a pet, with local shops and pet-friendly places around it. Greece is the first market and may be the only one, so the pilot is built to production quality, not as a prototype. Other countries are a possibility, not a plan.

It is not a medical record system. The state registry (pet.gov.gr, ΕΜΖΣ) already holds vaccinations, exams, operations, medication and lost/found declarations, and vets are legally bound to enter them there. The app covers what the registry does not.

## Who it is for

| Group | Role in the pilot |
|---|---|
| Pet owners | Primary user. Includes owners of pets other than dogs and cats, which the state registry does not cover. |
| Pet shops | Publish offers, get a door sticker and a map listing. First partners: the shops we already know. |
| Pet-friendly places (cafés first) | Get a door sticker and a map listing. |
| Vets | Read-only. They scan an owner's QR to see that pet's record. They enter nothing. |

## Pilot features

### Owner
- Language: Greek and English, Greek by default.
- Account: email and password, Google sign-in and Apple sign-in, working password reset, optional biometric unlock. Sign-up records acceptance of the privacy terms.
- Pets: create, edit, delete. Any species. Microchip number as the pet's ID where it has one.
- Owner's record: notes, weight, photos and documents the owner adds (prescriptions, test results, the official vaccination booklet as a file).
- Reminders: food running out, medication doses, flea and tick treatment, grooming, vaccinations, and custom ones.
- Pet QR: shows the pet's record to whoever the owner lets scan it (a vet), and identifies the pet on a collar tag if it is lost.
- Lost pet: alert to app users nearby, plus a poster and link to share on social media.
- Share cards: an image of the pet for birthdays, anniversaries and places visited, made for Instagram and Facebook.

### Shops
- Shop profile, products and offers, approved by an admin.
- Offers shown to owners nearby, with a notification.
- Food reminders can point to a shop offer.

### Pet-friendly places
- A place declares it welcomes pets and keeps water available.
- It gets a door sticker with a QR code and appears on the map.
- Owners who visit confirm or report the claim.
- Scanning the sticker counts as a visit; after a number of visits the place may give a treat.

### Admin
- Approve shops and places.
- Remove listings that owners report.

## Not in the pilot

- Chat between owners and vets.
- Vet accounts that write medical notes, and the web vet dashboard.
- Appointment booking.
- A community feed or forum inside the app.
- Service providers (groomers, pet hotels, sitters, walkers, trainers).
- Payments and in-app purchases.
- Insurance and brand sponsorship.
- Any integration with pet.gov.gr.

## Rules

- No claim of government approval or connection. The app may store a file the owner exports from gov.gr; it does not present itself as official.
- No diagnosis and no treatment advice. Show a medical disclaimer wherever health data appears.
- Treat owner and pet health data as GDPR-sensitive: consent at sign-up, account deletion, data export, and no public file URLs.
- Server-sent notifications are needed for offers and lost-pet alerts. Reminders stay on the phone.

## Open questions

- How shops pay: placement fee, per redeemed offer, or free during the pilot.
- Whether to ask the Ministry of Interior for registry access. The pilot does not depend on it.
- Which city or neighbourhood the pilot starts in.
- Sticker rules: what a place must offer to qualify, and who prints and delivers the stickers.
