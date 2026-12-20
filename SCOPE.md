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
- Pets: create, edit, delete. Species: dog, cat, rabbit, bird, rodent, reptile, fish, other. Fields: name, breed (free text), sex, colour, neutered, date of birth, weight, photo, notes, and the microchip number as the pet's ID where it has one. A pet that dies is marked as passed away and its record is kept.
- Sharing a pet: several people can share one pet, each with their own account. The owner invites them. Co-owners can do everything; carers (family, a walker, a sitter) see the pet and its reminders but cannot delete it or manage who has access.
- Owner's record: one timeline per pet, in date order. Entry types: vaccination, vet visit, medication, weight, document, note; each with a date, text and optional photos or files (prescriptions, test results, the official vaccination booklet exported from gov.gr). Weight entries build a chart. A vaccination with a next-due date creates its reminder. Files are private to the people sharing the pet and to a vet through the QR. The owner types dates in; the app does not read documents.
- Reminders: food running out, medication, flea and tick treatment, deworming, grooming, vaccination, and custom. They can repeat (daily, weekly, monthly, every N days) and have a time of day. Food is calculated from bag size and daily portion, reminds a few days before it runs out, restarts with one tap, and can show a partner shop's offer. From the notification the owner marks it done or snoozes it; done medication and treatments go on the pet's timeline. Everyone sharing a pet gets the reminder, and one person marking it done clears it for the others.
- Vet code: a temporary QR the owner shows on their phone. Scanning it opens a read-only web page with the pet's timeline and files; the vet needs no account and no app. It expires after 24 hours, the owner can cancel it sooner, and the owner sees when it was opened.
- Collar code: a permanent QR on a collar tag (printed on the Bluetooth tag, printed by the owner, or supplied by a partner shop). Anyone can scan it with a phone camera. It shows the pet's name and photo, a missing banner if set, and a button to tell the owner the pet was found, with the finder's location if they allow it. It never shows the record, surname or address. The owner can choose to show a phone number for a direct call; otherwise contact goes through the app. A lost tag's code can be replaced.
- Lost pet: the owner marks a pet missing with where and when it was last seen. App users nearby who agreed to help get an alert with the photo; the area widens after some hours without a sighting. One tap makes a poster and a link for social media, opening a page where anyone can report a sighting. The owner sees sightings on a map in time order (from Bluetooth tags, the poster link, the collar code, and photo reports of untagged pets). The app reminds the owner to declare the loss on pet.gov.gr. Marking the pet found withdraws the alert and thanks those who helped; helping earns a thank-you, not points. Sighting locations are deleted after a short period. A found pet nobody has reported can be posted with a photo and place.
- Share cards: an image with the pet's photo, name, a line of text and a small app logo with a link, in story and square shapes, shared through the phone's share menu. Occasions: the pet's birthday, the anniversary of joining the family, and milestones (pets met, places visited). The app prompts on birthdays and anniversaries. Other owners' pets never appear on a card. The app does not connect to social media accounts.

### Shops
- Shop profile (name, address, hours, phone, photo, map pin, brands carried), approved by an admin.
- Wish list: an owner lists what they want for each pet (a brand, a product, a type of item). The food entered for the food reminder is added automatically.
- Offers: a shop publishes offers with a brand, product, discount, image and dates. An owner is notified only about offers that match their wish list, so there is no general advertising.
- Demand: shops see what owners are asking for, as counts without names, so they can publish offers people want.
- Reach: matching is not limited by distance. An owner chooses nearby only or anywhere in Greece, so a small shop can serve an owner far away.
- Getting the item: the app informs; it does not take orders or payments. Each offer says how to get it: in the shop, shipped by the shop (link to its website or phone), or through a delivery service the shop is on (link to its efood or Wolt page).
- Counting: in the shop the owner shows a code and the use is counted. For shipping and delivery the app counts taps on the order link, and a shop can attach a coupon code to the offer.

### Pet-friendly places
- A place (café, bar, restaurant or similar) has a name, address, hours, photo and map pin, and declares: pets inside or outside only, water bowl provided, any size limit. An admin adds it.
- It gets a door sticker with a QR code unique to that place, and appears on the map with the shops. Shops get the same sticker. Scanned without the app, the code opens a page about the place with a link to install.
- Scanning the sticker with the app earns points once per place, ever, and only when the phone is at the place. Repeat scans earn nothing. A separate inside code to reward regulars is not in the pilot.
- After a visit the app asks whether the place was pet-friendly as described; repeated "no" answers flag it for admin review. No reviews or star ratings.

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

- Phones supported: iPhones on iOS 15 or later (iPhone 6s and newer). Agreed on 2026-12-20; the notification service needs it.
- No claim of government approval or connection. The app may store a file the owner exports from gov.gr; it does not present itself as official.
- No diagnosis and no treatment advice. Show a medical disclaimer wherever health data appears.
- Treat owner and pet health data as GDPR-sensitive: consent at sign-up, account deletion, data export, and no public file URLs.
- Notifications sent from the server: offers matching a wish list, lost-pet alerts, sightings and found reports for the owner's own pet, invitations to share a pet, and a shared reminder being marked done by someone else. Reminders themselves and nearby-pet notifications are raised on the phone.
- Each kind of notification has its own switch. Offers are capped at a few a week and held during night hours. Alerts about the owner's own missing pet are never held.

## Needed from the project owner before release

These cannot be created by a developer; each needs the owner's own account or decision.

- An email-sending (SMTP) account, for password reset emails.
- Google OAuth client IDs for the Android and iOS apps, for Google sign-in.
- A paid Apple Developer account, for Apple sign-in and for publishing on the App Store.
- The privacy terms: the text itself (written or checked by a lawyer) and a public address where it can be read.
- A Firebase project, for notifications sent from the server.

## Open questions

- How shops pay: placement fee, per redeemed offer, or free during the pilot.
- Whether to ask the Ministry of Interior for registry access. The pilot does not depend on it.
- Which city or neighbourhood the pilot starts in.
- Sticker rules: what a place must offer to qualify, and who prints and delivers the stickers.
