# PROGRESS

Current state of the build. Updated at the end of every phase (BUILD_PHASES 1.1 rule 6).

| Phase | Result                               | State                                                                                                      |
| ----- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| 0     | Project runs, deploys, and tests run | **Built. CI and the preview are still open**: the owner sets up GitHub, Supabase and Vercel after Phase 1. |
| 1     | Login, roles, clinics, approval      | **Built and tested on this machine. Not yet run against a real Supabase project.**                         |
| 2-15  |                                      | Not started. Q1, Q3 and Q13 need answers before Phase 2.                                                   |

---

## Phase 1: Accounts, roles and clinics

Built on 2026-12-27, on the owner's instruction to start Phase 1 and to set up GitHub,
Supabase and Vercel afterwards. The plan was not approved separately (rule 2), so every
choice made on the way is listed under "Decisions made in Phase 1" and can be revisited.

### Done when

- [x] **All four roles log in and land on their own home screen.** In a real browser, at
      desktop size and at 375 px: `tests/e2e/auth.setup.ts`, `tests/e2e/accounts.spec.ts`.
- [x] **A pending dentist reads nothing through the interface or a direct API call.** Every
      address leads to "Čeka odobrenje"; direct API calls return nothing from any table
      except the dentist's own profile row (that is how the account learns its status).
      `010_accounts_permissions.test.sql` and `accounts.spec.ts`.
- [x] **Nobody can change their own role, status or clinic.** Tried for every role by direct
      API calls, and by a registration request that asks for the owner role (it still
      becomes a waiting dentist). pgTAP and `accounts.spec.ts`.
- [x] **A deactivated user with an open session loses access on the next request.** An
      employee is deactivated while signed in: the next click leads to "Pristup onemogućen",
      and an API session opened earlier reads nothing. Reactivation restores access.
- [x] **Permission tests cover every table for every role.** All 8 tables against: not signed
      in, owner, employee, accountant, a dentist, a dentist of another clinic, a dentist
      whose record is deactivated, and pending, rejected and deactivated accounts
      (144 checks).

**What "checked" means here.** All of the above ran on this machine against a real
PostgreSQL 17 and a real PostgREST (the program behind Supabase's data API), with a small
stand-in for Supabase Auth. **Nothing has run against Supabase itself yet.** See "Not
verified yet" below.

### What was built

- [x] Login, log-out, forgotten password (link by e-mail), new password.
- [x] First owner by `npm run setup:owner`; never by registration. A second owner is refused.
- [x] Owner invites employees, the accountant and dentists: a single-use link, valid 7 days,
      shown once to copy or to send from the owner's own e-mail program. Renew and revoke.
- [x] Dentist self-registration, the "Čeka odobrenje" screen, approval (link to an existing
      clinic or create one, optionally to an existing dentist record) and rejection.
- [x] Clinics and dentists: create, edit, deactivate, reactivate. Dentists without a login
      (D13), who can be invited later from their row.
- [x] Users list for the owner: deactivate and reactivate.
- [x] Four separate areas with their own navigation: `/vlasnik`, `/zaposlenik`, `/doktor`,
      `/racunovodstvo`. Only working pages are in the navigation; a home page with nothing
      to show yet says "Uskoro".
- [x] Profile page for every role: name, phone, password.
- [x] Notification bell with unread count, notification list, "mark all as read".
- [x] Audit log: every change to profiles, clinics, dentists, invitations and settings is
      recorded by a trigger and cannot be edited or deleted by anyone.
- [x] Tables: `profiles`, `clinics`, `dentists`, `invitations`, `notifications`, `audit_log`,
      `counters`, `settings`, all with Row Level Security, in one migration.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                    |
| ---------------------------- | --------------------------------------------------------- |
| `npm run lint`               | pass                                                      |
| `npm run typecheck`          | pass                                                      |
| `npm run format:check`       | pass                                                      |
| `npm run test` (Vitest)      | 227 passed (18 files)                                     |
| `npm run test:db:lite`       | 250 passed (4 foundation, 144 permissions, 102 functions) |
| `npm run test:e2e`           | 93 passed, 2 skipped (phone-only tests on desktop)        |
| `npm run build`              | pass, 30 routes                                           |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                   |
| GitHub Actions               | **not run** (no repository)                               |

### Not verified yet

Each of these needs Docker or one of the owner's accounts. Until they are done, treat
Phase 1 as "works here", not as "works on Supabase".

1. **Supabase Auth itself.** Sign-in, sign-up, the reset e-mail and its link, creating and
   deleting a login with the secret key, and token checks with the project's own keys all
   ran against the stand-in (`scripts/lite/auth.mjs`). The app uses only documented
   `supabase-js` calls, but the real service has not answered them yet.
2. **`npm run test:db`** on local Supabase. The same files pass on plain Postgres with a
   thin imitation of Supabase's roles (`scripts/db/supabase-shim.sql`). Four checks run as
   the role Supabase Auth uses; where the runner may not become that role they are
   reported as skipped rather than failed.
3. **Generated database types.** `lib/supabase/database.types.ts` is written by hand. Run
   `npm run db:types` once Docker is installed and review the difference.
4. **E-mail confirmation switched on.** The code path exists (message "check your e-mail",
   link to `/auth/confirm`), but every test ran with confirmation off.
5. **E-mail templates on a hosted project.** They must be pasted into the dashboard
   (README, "Run it", option 3). Until then the reset link does not lead to the app.
6. **GitHub Actions.** Never run. The end-to-end job uses the Docker-free stack, which has
   only run on Windows; its first run on Linux is a test of the stack too.
7. **`npm run setup:owner` typed by hand.** The script was run end to end with values from
   the environment, and the hidden-password prompt was tested with simulated typing, not
   on a real keyboard.
8. **The e-mail reader for tests against local Supabase** (`latestRecoveryLink` in
   `tests/e2e/support/env.ts`, the branch that reads the local inbox).

### Needed from the project owner

1. **A Supabase project in an EU region.** Then follow README, "Run it", option 3: apply
   the migrations, paste the two e-mail templates, set the minimum password length to 8,
   put the URL and keys in `.env.local` and in the hosting platform (never in chat or in
   git), and run `npm run setup:owner`.
2. **Docker Desktop**, then `npm run test:db` and `npm run db:types`.
3. **A GitHub repository and a push**, so CI runs for the first time.
4. **Vercel** connected to the repository, with the three variables from `.env.example`.
5. **Two decisions for go-live:** whether self-registered dentists must confirm their
   e-mail address (recommended: yes), and which service sends e-mail in production
   (Supabase's built-in sender is meant for testing).
6. **Answers to Q1, Q3 and Q13** (BUILD_PHASES section 7) before Phase 2. They shape the
   job tables and are the most expensive answers to change later.

---

## Phase 0: Project foundation

Built on 2026-12-27.

### Done when

- [x] **A fresh clone runs using only the README.** Checked on this machine: a new clone,
      `npm install`, then `npm run check` and `npm run build` all pass with no other steps.
- [ ] **CI passes and a preview is deployed.** The workflow is written
      (`.github/workflows/ci.yml`) but **has never run**: there is no GitHub repository yet.
      No preview exists: there is no hosting account connected yet. See "Needed from the
      project owner" below.
- [x] **`2,5` parses to 2.5 and dates render as `27.12.2026.` in tests.**
      `lib/format/number.test.ts`, `lib/format/date.test.ts`, and again in a real browser in
      `tests/e2e/foundation.spec.ts`.

### What was built

- [x] Next.js 16.5 (App Router), React 19, TypeScript strict, ESLint, Prettier, Tailwind 4.
- [x] Base components in `components/ui/`: button, input, textarea, select, card, badge,
      dialog, confirm dialog, bottom sheet, toast, empty state, error state, loading state.
- [x] Croatian text file `messages/hr.json` with typed access (`lib/i18n`).
- [x] Helpers for dates, money and the decimal comma (`lib/format`).
- [x] Vitest and Playwright set up and passing. `CLAUDE.md`, `README.md`, this file.
- [ ] **Local Supabase: configured but never started.** `supabase/config.jsonc`, the
      migrations folder and `seed.sql` exist. Docker is not installed on the development
      machine, so `npm run db:start` has not been run.
- [x] **pgTAP guards run.** `supabase/tests/000_foundation.test.sql` (four standing guards)
      was first executed in Phase 1, on the Docker-free Postgres (`npm run test:db:lite`), and
      passes. It has still not run on local Supabase (`npm run test:db`).
- [ ] **Hosted demo project: not created.** It needs the owner's Supabase account
      (EU region, BUILD_PHASES 3.1).

### Test results (local, Windows, Node 24.19)

| Suite                   | Result                                             |
| ----------------------- | -------------------------------------------------- |
| `npm run lint`          | pass                                               |
| `npm run typecheck`     | pass                                               |
| `npm run format:check`  | pass                                               |
| `npm run test` (Vitest) | 159 passed                                         |
| `npm run test:e2e`      | 26 passed, 2 skipped (phone-only tests on desktop) |
| `npm run build`         | pass                                               |
| `npm run test:db`       | **not run** (no Docker)                            |
| GitHub Actions          | **not run** (no repository)                        |

### Needed from the project owner before Phase 1

1. **Install Docker Desktop** on the development machine. Phase 1 creates the first tables,
   and rule 5 requires their permission tests in the same migration; those cannot be run
   without the local database.
2. **Create a GitHub repository and push**, so CI runs for the first time.
3. **Connect the repository to a hosting platform** (Vercel is the natural fit for Next.js)
   to get preview deployments. No environment variables are needed yet.
4. **Create the hosted Supabase demo project** in an EU region and share its URL and keys
   through `.env.local` / the hosting platform, never in chat or in git.
5. **Phone call for Q1, Q3 and Q13** (BUILD_PHASES section 7) before Phase 2. They shape the
   database and are the most expensive answers to change later.

---

## Decisions made in Phase 0

These are choices the SRS and BUILD_PHASES left open. Each can be revisited.

| #   | Decision                                                                                                                                                                    | Why                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1  | Next.js **Cache Components** and **Partial Prefetching** are enabled.                                                                                                       | It is the default of the current `create-next-app`, and Next.js states both become the only mode in the next major version. Starting without them would mean a migration later.                                    |
| P2  | **No i18n library.** A small typed helper (`t`, `tPlural`) reads `messages/hr.json`.                                                                                        | The usual library (`next-intl`) is not confirmed to work with Cache Components without a locale in the URL. One language needs very little. If Q15 adds a second language, the helper can be swapped in one place. |
| P3  | **A dot in a number is refused when it is ambiguous.** `2,5` and `2.5` are 2.5; `1.500,25` is 1500.25; `1.500` alone is rejected with a message asking for `1500` or `1,5`. | BUILD_PHASES 3.4: "A dot must not silently change the value." `1.500` is 1500 in Croatia and 1.5 elsewhere; guessing either way is a thousand-fold error on a material quantity.                                   |
| P4  | Dates are zero-padded: `05.01.2026.`                                                                                                                                        | Matches the example `27.12.2026.`, keeps columns aligned, and is what Croatian business software commonly shows.                                                                                                   |
| P5  | Dates and numbers are formatted **by hand**, not with `Intl.NumberFormat` / `toLocaleString`.                                                                               | The server and each browser can carry different locale data, which would make the same value render differently or flicker on load.                                                                                |
| P6  | Dialog and bottom sheet use the **native `<dialog>` element**.                                                                                                              | Focus trap, Esc, Android back button and focus return come from the browser. No extra dependency.                                                                                                                  |
| P7  | A dialog that is open when the user leaves a page **opens again when they come back** to it.                                                                                | Next.js now keeps pages alive in the background. Reopening keeps a half-filled form (BUILD_PHASES Phase 5: "an unsent completion form must survive"). Change per dialog if it proves annoying.                     |
| P8  | **One light theme**, no dark mode.                                                                                                                                          | SRS 1.3 asks for a plain, consistent tool. A second theme doubles the checking for no stated need.                                                                                                                 |
| P9  | Font: **Inter**, with the `latin-ext` subset, downloaded at build time and served by the app.                                                                               | `latin-ext` carries č, ć, đ, š, ž. Self-hosting means no visitor's browser contacts Google.                                                                                                                        |
| P10 | `npm` as package manager; the **Supabase CLI and Playwright are project dependencies**, not global installs.                                                                | A fresh clone needs only Node (and Docker for the database). Everyone gets the same CLI version.                                                                                                                   |
| P11 | Stricter TypeScript than plain `strict`: `noUncheckedIndexedAccess`. Also `typedRoutes`.                                                                                    | Catches "this list item might not exist" and mistyped links at build time.                                                                                                                                         |
| P12 | ESLint **rejects literal text in JSX** under `app/`, `components/`, `features/`.                                                                                            | Enforces D29 ("all text goes through one translation file") instead of relying on memory.                                                                                                                          |
| P13 | `/dev/ui` shows all base components. It exists in development and in the Playwright test build only; a normal production build answers 404 (verified).                      | Gives the tests something real to drive before any feature exists, without shipping a non-feature (rule 9).                                                                                                        |
| P14 | The SRS file **keeps its original name**. `CLAUDE.md` records that BUILD_PHASES calls it `SRS.md`.                                                                          | It is the owner's document. Renaming it to `SRS.md` would make the references literal; say so if wanted.                                                                                                           |
| P15 | **Deferred to Phase 1:** the Supabase client modules (`lib/supabase/`), Zod, the `db:types` script.                                                                         | Rule 3 (nothing early) and rule 7 (check current auth docs when the code is written).                                                                                                                              |
| P16 | Playwright runs **Chromium** at desktop size and at 375 px. WebKit (Safari) is not installed yet.                                                                           | Enough for Phase 0. Add a WebKit project by Phase 3 (iPhone photo upload); real devices are checked in Phase 9.                                                                                                    |
| P17 | The home page is a placeholder ("Sustav je u izradi."). Search engines are told not to index the site.                                                                      | Phase 1 replaces the page with the login redirect. A private business tool should not be searchable.                                                                                                               |

---

## Decisions made in Phase 1

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                     | Why                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P18 | Addresses are Croatian: `/prijava`, `/registracija`, `/zaboravljena-lozinka`, `/nova-lozinka`, `/pozivnica/...`, `/ceka-odobrenje`, `/pristup-onemogucen`, and the areas `/vlasnik`, `/zaposlenik`, `/doktor`, `/racunovodstvo`.                                                                                                                                                                             | The address bar is part of a Croatian interface (D29).                                                                                                                                            |
| P19 | Access is checked in three places: the proxy (is there a session at all), `requireRole` at the top of every page and Server Action, and Row Level Security on every row. Only the last two decide anything.                                                                                                                                                                                                  | Layouts do not run again on navigation, and the proxy is a quick filter by design. A test fails if a page or action has no check.                                                                 |
| P20 | Role and status are read from `profiles` on every request and never cached between requests. Nothing is taken from `user_metadata`.                                                                                                                                                                                                                                                                          | It is what makes a deactivation work on the very next click.                                                                                                                                      |
| P21 | Deactivation is a status in our database, not a ban in Supabase Auth. A deactivated user can still sign in, sees only "Pristup onemogućen" and reads nothing.                                                                                                                                                                                                                                                | One source of truth, effective immediately, reversible with one click.                                                                                                                            |
| P22 | Invitations are our own links: a random 256-bit secret of which only the SHA-256 is stored; single use; valid 7 days (`settings.invitation_valid_days`); one open invitation per e-mail address (inviting an address again cancels its earlier open invitation). The owner sees the link once and copies it or opens it in their own e-mail program. **The app does not send the invitation e-mail itself.** | BUILD_PHASES asks for "email or copied link" and for hashed, single-use, expiring tokens. Sending it ourselves needs a production e-mail sender, which does not exist yet. Revisit when one does. |
| P23 | Employees and the accountant are added the same way, by invitation link, and choose their own password.                                                                                                                                                                                                                                                                                                      | "Owner adds employees and accountant" without the owner ever knowing someone else's password.                                                                                                     |
| P24 | The secret key is used for invitations only (looking one up, and creating the login when it is accepted) and by the set-up script. A test lists the files allowed to import it.                                                                                                                                                                                                                              | BUILD_PHASES 3.1: account administration and scheduled jobs only.                                                                                                                                 |
| P25 | A link in an e-mail opens a page with one button (`/auth/confirm`); the one-time code is spent on the click. Where the user goes next is decided by the kind of link, never read from it.                                                                                                                                                                                                                    | Mail scanners open links automatically and would use the code up. A destination inside a link could send someone to another site.                                                                 |
| P26 | One audit trigger on every audited table, plus a label set by the function doing the work (`dentist.approved`). The log is append-only for everyone, the owner included. Invitation hashes are never written to it.                                                                                                                                                                                          | A change cannot be forgotten by a function or skipped by a direct write.                                                                                                                          |
| P27 | Notifications in Phase 1: a dentist is waiting, your account was approved, an invitation was accepted. The bell is in the header for owner, employee and dentist; the accountant has none. The count is refreshed by asking the server at intervals.                                                                                                                                                         | Foundation only (BUILD_PHASES Phase 1). Live updates can come with the notification phase.                                                                                                        |
| P28 | Employees and the accountant cannot read clinics or dentists yet.                                                                                                                                                                                                                                                                                                                                            | Nothing early: Phase 2 (jobs) decides which names they need and how they get them.                                                                                                                |
| P29 | The owner cannot edit another person's name or phone, and cannot tie a login to a clinic by a direct write: only through approval or an invitation.                                                                                                                                                                                                                                                          | State changes go through database functions (BUILD_PHASES 4.1), so each one is checked and audited.                                                                                               |
| P30 | A dentist whose dentist record is deactivated keeps the login but no longer sees the clinic's data.                                                                                                                                                                                                                                                                                                          | Deactivating the record is how the owner takes a dentist out of a clinic.                                                                                                                         |
| P31 | There is exactly one owner: created by the set-up script, refused a second time by the database, impossible to invite, and unable to deactivate themselves.                                                                                                                                                                                                                                                  | "First owner by a setup script, never public registration." A second owner is a decision for the laboratory, not a default.                                                                       |
| P32 | Passwords: at least 8 characters (12 for the owner in the set-up script). Changing a password on the profile page asks for the current one.                                                                                                                                                                                                                                                                  | A sensible floor for Phase 1. The stronger protections (2FA for the owner, leaked-password check, limits on attempts, re-authentication) are Phase 10.                                            |
| P33 | Self-registration asks for name, clinic name, e-mail, optional phone and password. The clinic name is only a note: the owner links the dentist to an existing clinic, or creates one, when approving.                                                                                                                                                                                                        | The dentist cannot know how the laboratory has named their clinic, and must not be able to attach themselves to one.                                                                              |
| P34 | A rejected dentist keeps a login that leads only to a page saying the registration was not approved. The same e-mail address cannot register again.                                                                                                                                                                                                                                                          | Keeps the record of the decision. The owner can still invite that person later with another decision.                                                                                             |
| P35 | Two Docker-free tools were added as development dependencies: `npm run test:db:lite` (pgTAP on a throwaway PostgreSQL 17) and `npm run lite` (that database plus PostgREST and a stand-in for Supabase Auth).                                                                                                                                                                                                | Docker is not installed on the development machine, and rule 5 needs permission tests that actually run. They do not replace `npm run test:db`, which stays the reference.                        |
| P36 | `lib/supabase/database.types.ts` is written by hand in the shape the generator produces.                                                                                                                                                                                                                                                                                                                     | The generator needs Docker. To be replaced by `npm run db:types`.                                                                                                                                 |
| P37 | The password minimum and the Croatian e-mail templates are in `supabase/config.jsonc` and `supabase/templates/`. E-mail confirmation stays off for local development.                                                                                                                                                                                                                                        | So a local Supabase behaves like the app expects. A hosted project needs the same settings entered in its dashboard.                                                                              |

---

## Known issues and risks

- **CI is unverified.** In particular `package-lock.json` was generated on Windows; the
  first `npm ci` on Linux is the check that platform-specific packages resolve.
- **The build needs internet access** to download the Inter font files. Fine for CI and
  hosting; a build on an offline machine fails.
- **Toasts are hidden behind an open dialog.** This is by design of the browser's modal
  layer. Errors inside a dialog must be shown inside it (recorded in `CLAUDE.md`).
- **`jsdom` has no `<dialog>` support**, so component tests use a small stand-in
  (`vitest.setup.ts`). Real dialog behaviour is covered by Playwright.
- **Phase 1 is unverified against Supabase itself** (see "Not verified yet"). The first
  connection to a real project is the test.
- **Registration reveals whether an address has an account** while e-mail confirmation is
  off ("an account with this address already exists"). With confirmation on, Supabase
  hides this. Decide before real users (Phase 10 at the latest).
- **A signed-in session can set a new password without the old one** through the
  reset-password step. The current-password question on the profile page stops someone
  at an unlocked screen, not someone holding a stolen session. The fix is an Auth setting
  (re-authentication for password changes), planned with Phase 10.
- **No limits of our own on login, registration or invitation attempts.** Supabase Auth
  applies its own. Review in Phase 10.
- **Accepting an invitation is two steps** (create the login, then give it the invited
  role). If the second fails the login is removed; if that also fails, a login is left
  that shows up in "Korisnici" as waiting for approval, and the server log says why.
- **Do not delete users in the Supabase dashboard.** Deactivate them in the app. A deleted
  login takes its profile with it, and the database refuses the deletion once that person
  has created anything.
- **The sign-up trigger sits on Supabase's own `auth.users` table.** If it ever fails,
  nobody can register. It is covered by tests, including as the role Supabase Auth uses,
  but only on the local database so far.
- **The Docker-free stack is a development tool.** Verified on Windows only. Stopping it
  by force leaves a temporary database folder behind, which the next start removes.
- **The notification count is not live.** It refreshes at intervals and on navigation.
