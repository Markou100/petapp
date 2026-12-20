# PetApp backend

Node, Express and TypeScript on PostgreSQL 15.

## First run

```bash
cp .env.example .env        # then set real values
npm install
npm run migrate             # creates or updates the database
npm run dev
```

With Docker, create a file named `.env` in the repository root containing `JWT_SECRET=<at least 32 random characters>` (generate one with `openssl rand -hex 32`), then run `docker compose up` there. Every `docker compose` command reads that file. The container waits for the database, runs the migrations, then starts the server.

## Database changes

Every change to the database is a new file in `migrations/`, named `NNN_description.sql`. Files run once, in name order, each in a single transaction. Never edit a file that has already been applied anywhere; add a new one.

`npm run migrate` applies whatever has not been applied yet.

## Admin account

There is no sign-up for admins. Create or reset the admin account with the command below. Like the server, it needs `DATABASE_URL` and `JWT_SECRET` to be set (from `.env`).

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at least 12 characters' npm run create-admin
```

## Email

Password reset sends a 6-digit code by email. Set `SMTP_URL` (for example `smtps://user:password@smtp.example.com:465`) and `MAIL_FROM` (for example `PetApp <no-reply@example.gr>`). Any SMTP provider works.

Only a development server (`NODE_ENV=development`, the default when unset and what `docker-compose.yml` uses) prints the email to its log when `SMTP_URL` is missing. The container image runs as production: it refuses to start without both settings, and codes never reach a log.

## Google and Apple sign-in

The apps send the server a sign-in token from Google or Apple, and the server checks it. Set `GOOGLE_CLIENT_IDS` to the "web" OAuth client ID and the iOS client ID (comma-separated; Android tokens are issued for the web one), and `APPLE_CLIENT_IDS` to the iOS app's bundle identifier. `mobile/README.md` has the full setup. While a list is empty, that sign-in method answers "not configured".

## Notifications to phones

The server queues notifications and a dispatcher sends them through Firebase Cloud Messaging every 30 seconds, retrying failures after 1, 5 and 25 minutes. Each person's switches and quiet hours (judged by the clock in Athens) are applied when a notification is queued.

To turn sending on, create a Firebase project, generate a service-account key (Project settings, Service accounts), and set `FIREBASE_SERVICE_ACCOUNT` to that JSON file encoded as base64. Without it the server runs normally; queued notifications wait, and any that are still waiting after two days are dropped.

Just before a notification is sent the server checks again that the person still shares the pet it is about, still has that kind switched on, and is not in their quiet hours.

## QR codes and public pages

Two pages are served to people with no account, as plain HTML from this server:

- `/v/<token>`: the read-only record an owner shows a vet. The link works for 24 hours, or until the owner cancels it or makes a new one.
- `/c/<code>`: what anyone sees after scanning a collar tag: the pet's name and photo, and a form to tell the owners it was found. Owners are notified at once. A finder's location is removed after 30 days.

`PUBLIC_URL` must be the address people reach the server at, because it is written into the QR codes. It is required in production. Changing it later breaks every printed collar tag.

## Sign-in limits

Wrong sign-in attempts are limited per email address and per network address. Counts are kept in the server's memory, or in Redis when `REDIS_URL` is set (needed when more than one server instance runs). When the server sits behind a proxy or load balancer, set `TRUST_PROXY` to the number of proxies so it sees each caller's real address.

## Tests

Tests need a PostgreSQL database they are free to wipe.

```bash
npm run test:db             # starts a throwaway local Postgres on port 54329
npm test
scripts/test-db.sh stop
```

To use another database, set `TEST_DATABASE_URL`. Everything in it is deleted on each run.

## Resetting a database from the old setup

Databases created before the migrations existed cannot be upgraded; `npm run migrate` refuses them. Delete and recreate the database. With Docker: `docker compose down -v`, then start again. This deletes all data in it.
