# Nearby pets, missing-pet sightings and first-meeting points

Design agreed in conversation on 2026-12-19. Product scope is in `SCOPE.md`; this document adds to it.

Items marked **(decided)** came from the product owner. Items marked **(my call)** were chosen by the writer and can be overruled.

## Intent

An owner walking a pet should learn, without doing anything, that another app user's pet is close, and see a small card about it. The same mechanism should let a passer-by report a loose or missing pet without approaching it, and should reward two pets meeting for the first time.

Why: the app needs reasons to be opened that are not a yearly vaccine. Meeting other pets is frequent, social and local. Free collar tags are also the planned way to get people to install the app.

## Quality bar

"Pilot" means the first market, not a prototype. Greece may be the only market the app ever serves, so this is built to production quality. **(decided)**

## Goals

- Notify an owner when another app user's pet is nearby, and show its card.
- Let anyone with the app report a pet seen alone, and tell the owner where.
- When a pet is marked missing, collect sightings from passing phones automatically, in the manner of AirTags.
- Reward the first meeting between two pets with points for both owners, redeemable for a gift.
- Work with a Bluetooth collar tag from the first release.

## Non-goals

- Reading the pet's implanted microchip. It has no battery, answers only a vet's scanner at a few centimetres and cannot be read by phones. The microchip number is stored as the pet's identity only.
- Messaging, friend requests or any owner-to-owner contact inside the app. People who meet in a park can talk. **(my call, not objected to)**
- A live map of where other owners are.
- Finding a mate for a pet. The neutered field exists so owners know before pets meet. **(decided)**
- GPS tracking of a pet.

## Anti-goals

- Points that can be farmed. A pair of pets earns points once, ever. **(decided)**
- Revealing an owner's phone number, address, surname or home location to a stranger.
- Giving a stranger any way to learn who a tag belongs to or where it has been. (A fixed tag code can still be recognised by a scanner; that risk is accepted for the pilot, see Constraints.)
- Presenting sighting coverage as reliable. It depends on how many people nearby have the app.

## How it behaves

### The pet card

What another user sees when a pet is nearby:

- pet name, age, species and photo **(name, age decided; species and photo my call)**
- neutered or not **(decided)**
- owner's first name **(decided: "owner name"; first name only is my call)**
- whether the two pets have met before
- a clear "missing" banner if the owner has marked the pet missing

Each owner chooses whether their pet is visible to others at all, and can hide the owner name and the neutered field. Visibility is off until the owner turns it on. **(my call)**

### Nearby notification

- When another visible pet comes into range, the owner gets a notification and can open the card. **(decided)**
- A pet already met still triggers a notification, worded as a known pet. **(decided)**
- The owner can switch off nearby notifications, separately for new pets and known pets. **(decided that it can be disabled; the split is my call)**
- The same pet does not notify again within a few hours. **(my call)**

### Detection

Two sources feed the same "pet X is near phone Y" event:

1. **Bluetooth collar tag.** The tag broadcasts an identifier; a phone with the app hears it and asks the server for the card. This is the main source and ships in the first release. **(decided)**
2. **Phone to phone.** Not in the first release. It roughly doubles the Bluetooth work and is unreliable when the app is closed, especially on iPhones. If added later it may trigger nearby notifications but never earns points. **(my call)**

What research found (2026-12-19):

- iPhones can wake a closed app when a known beacon comes into range, if the owner grants "always" location access and background refresh is on. Developers report occasional failures; no published delay figures.
- Android supports background detection with background location permission. Some reports of scanning stopping with the screen off on recent phones.
- Conclusion: detection will work often, not always. Real numbers need a test with sample tags on real phones before anything is promised to users.

### Who scans, and consent

- Scanning for tags in the background is a separate choice from making your own pet visible. At first launch the app asks "help find missing pets near you" and explains that it needs "always" location; this is what the app stores are told the permission is for. **(my call)**
- Nearby notifications are a second, independent switch. **(my call)**
- A sighting uploads the scanning phone's position only for a pet currently marked missing. Hearing any other tag uploads nothing about where the phone is. **(my call)**

### Missing and loose pets

- Marking a pet missing overrides "visibility off": the card is shown and sightings are collected until the owner clears it. **(my call)**
- A tagged pet whose owner has visibility off shows passers-by a blank card with no details and only the "seen alone here" button, so that report still works. **(my call)**

- An owner can mark a pet missing. **(decided)**
- While a pet is missing, any phone with the app that hears its tag sends a sighting (place and time) to the owner automatically, without the passer-by doing anything. **(decided)**
- A passer-by who opens the card of a missing pet can also send their location with one tap. **(decided)**
- For a pet that is not marked missing but is clearly alone, the passer-by can tap "seen alone here"; the owner gets a notification with the spot on a map. **(decided)**
- For a pet with no tag, a passer-by can report it with a photo and location; owners with a missing pet nearby are asked whether it is theirs. **(decided)**
- The owner and the passer-by never see each other's contact details. The app relays the report. **(my call)**

### Meetings and points

- Two pets "meet" when both wear a tag and the two tags are heard in the same place at the same time. A pet without a tag cannot earn meeting points, and a phone never stands in for a pet. **(decided)**
- The exact distance and duration are left to the builder, informed by tag testing.
- The first meeting of a pair gives both owners points and adds each pet to the other's list of pets met. **(decided)**
- Later meetings of the same pair give nothing. **(decided)**
- Points build towards a gift. **(decided)**
- Gifts are provided by partner pet shops, as a free item or a discount. **(my call, not objected to)**
- Visits to pet-friendly places (scanning the door sticker, see `SCOPE.md`) earn the same points, so there is one thing to collect. **(my call, not objected to)**
- The list of pets met can be turned into a share card. **(my call)**

## Constraints

- **Tag hardware is bought, not designed.** Ready-made Bluetooth beacon tags list at about $2 to $7 each in batches of 500 to 1,000; estimated landed cost in Greece is €3 to €8 each. Battery claims range from 10 months to 2 years. Waterproofing must be confirmed per model. The importer is responsible for CE conformity.
- **Tags are given away as free samples to drive installs.** How many is undecided and will be set when the app can support tags. **(decided)**
- **First step is a small sample order** of 20 to 50 tags from two suppliers, tested on real iPhones and Android phones. **(my call)**
- **A printed QR collar tag** (planned in `SCOPE.md`) remains the cheap option for everyone; the Bluetooth tag does not replace it.
- **Privacy law.** Location, a person's name and a pet's whereabouts are personal data under GDPR. Sightings and nearby events need consent, a stated purpose and a retention limit.
- **Tag privacy.** Tags with a fixed identifier are accepted for the pilot. **(decided)** Someone with a generic scanner could recognise the same tag again, so owners are told this plainly when they register a tag. The identifier must mean nothing without the server, and location history is never exposed to other users.
- **App store rules.** "Always" location access needs a justification both stores accept.
- Existing stack: Flutter mobile app, Node/Express/PostgreSQL backend. Server-sent notifications are already required by `SCOPE.md` and are a prerequisite here.

## Left to the builder

- Choice of beacon format and how tag identifiers are assigned, registered to a pet and transferred or retired.
- Distance and duration thresholds for "nearby" and for "met".
- How points, gifts and redemption at a shop are recorded, and how a shop confirms a redemption.
- How long sightings and nearby events are kept.
- How to limit false or abusive "seen alone" reports.
- Battery impact on the phone and how scanning is throttled.

## Order of work

**What to plan now:** only the sample-tag test, as a throwaway scanner app and a measurement method. The full feature is planned after the test and after the basic owner app exists. **(my call)**

**What counts as a pass:** a closed app on a current iPhone and a current Android phone notices a tag passing within 10 metres, within two minutes, in at least 7 of 10 passes. Below that, the park notification is dropped and only missing-pet sightings and the "seen alone" report are built, since those tolerate delay. **(my call; the numbers are a starting point)**


This comes after the basic owner app (accounts, pets, reminders, QR, shops) and after server notifications exist. Tag sample testing can start earlier, in parallel, because its result decides how much of this is worth building.
