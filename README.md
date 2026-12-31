# Dental Laboratory Management System

A simple web application for a dental laboratory: jobs, production stages, materials and
LOTs, a portal for dentists, and later invoices and declarations. The interface is in
Croatian; code, database and documentation are in English.

- **What it must do:** `Dental Laboratory Management System – Complete Software Requirements Specification.md` (the SRS)
- **In what order and how:** [BUILD_PHASES.md](BUILD_PHASES.md)
- **Where the build stands:** [PROGRESS.md](PROGRESS.md)
- **What the owner still has to set up:** [OWNER_TODO.md](OWNER_TODO.md)

> **No real patient data.** Until Phase 10 is complete, the system runs on invented data
> only. Never put real patient names, photos or scans in seeds, tests or screenshots.

## Requirements

| Tool           | Version        | Needed for                                               |
| -------------- | -------------- | -------------------------------------------------------- |
| Node.js        | 24.15 or newer | everything                                               |
| Docker Desktop | current        | local Supabase (`db:*`, `test:db`, `db:types`). Optional |

The Supabase CLI and Playwright are installed by `npm install`; nothing is installed globally.

## Run it

The app needs a database and a login service. There are three ways to give it one.

### 0. One command: the demo laboratory on this computer

```bash
npm install
npm run local       # the demo laboratory and the application, on http://localhost:3000
```

It starts the Docker-free stack with the demo (34 invented jobs, every role, a partner
laboratory and its button "Demo"; every start is a clean demo) and the development server pointed at it, and prints the accounts. On top of
the demo it makes five obračuni of three jobs each to try the feature on, numbered O-90 to
O-94 (`npm run demo:obracuni` adds the same five to a local stack started another way).
`.env.local` is neither needed nor changed. Use this to look at work whose migration is not
on a hosted project yet.

### 1. Without Docker (quickest)

```bash
npm install
npm run lite        # terminal 1: a local stand-in for Supabase, with invented accounts
```

`npm run lite` prints three lines for `.env.local` and the demo accounts (one per role, plus a
dentist waiting for approval). Copy `.env.example` to `.env.local`, paste the three lines, then:

```bash
npm run dev         # terminal 2
```

Open http://localhost:3000 and sign in with one of the printed accounts. The demo starts with
one clinic, three work types and two production templates, so the owner can create a job at
once ("Poslovi", "Novi posao").

What it is: a real PostgreSQL 17 and a real PostgREST (the program behind Supabase's data
API), so the permission rules are exactly the ones a real project enforces, plus a small
stand-in for Supabase Auth (`scripts/lite/auth.mjs`). E-mails are not sent; read them at
the `/__lite/outbox` address it prints, and the invoices "sent" from "Računi" at
`/__lite/sent-emails`. Files go to a stand-in for Supabase Storage
(`scripts/lite/storage.mjs`) that keeps them in memory and asks the database, with the real
policies, who may write or read each one. Everything is discarded when it stops. It is for
development and tests only.

### 2. Local Supabase (needs Docker Desktop)

```bash
npm run db:start    # start local Supabase and apply all migrations; prints URL and keys
npm run db:reset    # rebuild the database from migrations and seed.sql
npm run db:stop
```

Put the printed URL, publishable key and secret key in `.env.local`, run
`npm run setup:owner`, then `npm run dev`. E-mails arrive in the local inbox at
http://127.0.0.1:54324.

### 3. A hosted Supabase project

1. Create the project in an EU region (BUILD_PHASES 3.1).
2. Apply the migrations: `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
3. In the dashboard, under Authentication:
   - **URL Configuration:** set the Site URL to the address of the app.
   - **Emails:** paste `supabase/templates/recovery.html` into "Reset password" and
     `supabase/templates/confirmation.html` into "Confirm signup" (subjects are in
     `supabase/config.jsonc`). Without this, the links in e-mails do not lead to the app.
   - **Passwords:** minimum length 8.
   - Decide whether new dentists must confirm their e-mail address ("Confirm email").
4. Put the URL and the two keys in `.env.local` (and in the hosting platform's settings).
   The secret key is server-only: never commit it and never send it in a chat.
5. Create the owner: `npm run setup:owner`.

## The first owner

```bash
npm run setup:owner
```

Asks for a name, an e-mail address and a password (at least 12 characters, not shown while
typing) and creates the laboratory owner on the project named in `.env.local`. This is the
only way to become the first owner: nobody registers by themselves, and an owner cannot
invite an owner. A second owner is refused by this command. The laboratory's employees
and its accountant are invited by the owner inside the app (Korisnici > Pozovi
korisnika); a doctor's account comes from the system administrator.

## The system administrator

```bash
npm run setup:admin
```

Creates the account that opens accounts for laboratories and manages all of them (it
reads nothing of a laboratory's work). It asks for a name, an e-mail address and a
password at the keyboard; the first sign-in sets up the code from a phone. The
administrator opens a laboratory together with the invitation of its owner
(Laboratoriji > Novi laboratorij), and is the only one who gives a doctor an account
(Ordinacije > Nova ordinacija, then Korisnici > Pozovi korisnika > Doktor); the clinic
and its laboratories then find each other by code.

## Tests

```bash
npm run check         # lint, types, formatting and unit tests: run before every commit
npm run test          # unit and component tests (Vitest)
npm run test:db:lite  # database and permission tests (pgTAP) on a throwaway Postgres, no Docker
npm run test:db       # the same files on local Supabase; needs Docker. The reference, run by CI
npm run test:e2e      # end-to-end tests (Playwright); starts the local stack and the app itself
```

First time only, download the test browser: `npx playwright install chromium`.

`npm run test:e2e` runs against the Docker-free stack by default. To run it against a real
Supabase, set `E2E_SUPABASE_URL`, `E2E_SUPABASE_PUBLISHABLE_KEY` and
`E2E_SUPABASE_SECRET_KEY` (see `playwright.config.ts`). Use a throwaway project: the tests
create accounts, and some register dentists, which sends e-mail unless e-mail confirmation
is switched off there.

Other commands: `npm run lint`, `npm run typecheck`, `npm run format`, `npm run build`,
`npm run start`, `npm run db:types` (regenerates `lib/supabase/database.types.ts`; needs
local Supabase).

## Continuous integration and preview

`.github/workflows/ci.yml` runs all three test suites on every pull request and on `main`.
A preview is deployed by connecting the repository to a hosting platform such as Vercel and
setting the three variables from `.env.example` there.

## Project layout

```
app/                 pages and layouts (Next.js App Router)
components/ui/       base components: button, input, select, card, badge, dialog,
                     bottom sheet, toast, empty, loading and error states
features/<domain>/   queries, actions, schemas and components per domain
lib/auth/            who is signed in, role checks, where each role belongs
lib/supabase/        Supabase clients (browser, server, admin) and database types
lib/validation/      shared form rules and the form-state helper
lib/format/          Croatian dates, money and the decimal comma
lib/i18n/            typed access to the interface text
messages/hr.json     ALL interface text
proxy.ts             keeps the session fresh; sends signed-out visitors to the login page
scripts/             the owner set-up script, the Docker-free database and local stack
supabase/            migrations, pgTAP tests, e-mail templates, seed data, configuration
tests/e2e/           Playwright tests; one file per SRS demo scenario from Phase 4
```
