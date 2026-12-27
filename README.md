# Dental Laboratory Management System

A simple web application for a dental laboratory: jobs, production stages, materials and
LOTs, a portal for dentists, and later invoices and declarations. The interface is in
Croatian; code, database and documentation are in English.

- **What it must do:** `Dental Laboratory Management System – Complete Software Requirements Specification.md` (the SRS)
- **In what order and how:** [BUILD_PHASES.md](BUILD_PHASES.md)
- **Where the build stands:** [PROGRESS.md](PROGRESS.md)

> **No real patient data.** Until Phase 10 is complete, the system runs on invented data
> only. Never put real patient names, photos or scans in seeds, tests or screenshots.

## Requirements

| Tool           | Version        | Needed for                             |
| -------------- | -------------- | -------------------------------------- |
| Node.js        | 24.15 or newer | everything                             |
| Docker Desktop | current        | the local database (`db:*`, `test:db`) |

The Supabase CLI and Playwright are installed by `npm install`; nothing is installed globally.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. The base components are shown at http://localhost:3000/dev/ui
(development only).

## Local database

Needs Docker Desktop running.

```bash
npm run db:start   # start local Supabase and apply all migrations
npm run db:reset   # rebuild the database from migrations and seed.sql
npm run db:stop
```

From Phase 1 the app needs environment variables. Copy the example and fill in the keys
printed by `npm run db:start`:

```bash
cp .env.example .env.local
```

## Tests

```bash
npm run check      # lint, types, formatting and unit tests: run before every commit
npm run test       # unit and component tests (Vitest)
npm run test:db    # database and permission tests (pgTAP); needs the local database
npm run test:e2e   # end-to-end tests (Playwright); builds and starts the app itself
```

First time only, download the test browser: `npx playwright install chromium`.

Other commands: `npm run lint`, `npm run typecheck`, `npm run format`, `npm run build`,
`npm run start`.

## Continuous integration and preview

`.github/workflows/ci.yml` runs all three test suites on every pull request and on `main`.
A preview is deployed by connecting the repository to a hosting platform such as Vercel;
the app needs no environment variables until Phase 1.

## Project layout

```
app/                 pages and layouts (Next.js App Router)
components/ui/       base components: button, input, select, card, badge, dialog,
                     bottom sheet, toast, empty, loading and error states
features/<domain>/   queries, actions, schemas and components per domain (from Phase 1)
lib/format/          Croatian dates, money and the decimal comma
lib/i18n/            typed access to the interface text
messages/hr.json     ALL interface text
supabase/            migrations, pgTAP tests, seed data, local configuration
tests/e2e/           Playwright tests; one file per SRS demo scenario from Phase 4
```
