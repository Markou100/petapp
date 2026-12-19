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
