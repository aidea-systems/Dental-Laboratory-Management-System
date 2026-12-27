# PROGRESS

Current state of the build. Updated at the end of every phase (BUILD_PHASES 1.1 rule 6).

| Phase | Result                               | State                                                                                                                                                                                                              |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Project runs, deploys, and tests run | **Built. CI and the preview are still open**: the owner sets up GitHub, Supabase and Vercel after Phase 1.                                                                                                         |
| 1     | Login, roles, clinics, approval      | **Built and tested on this machine.** On the real Supabase project, creating the owner, invitations and signing in as every role worked (2026-12-27). Registration, e-mails and password reset have not run there. |
| 2     | Templates, jobs, job numbers         | **Built and tested on this machine.** Uses the defaults for Q1 and Q3. On the real project jobs were created and the job card was used as part of the file check; its other screens have not run there.            |
| 3     | Files: upload, versions, sharing     | **Built and tested, on this machine and against the real Supabase Storage** (2026-12-27). Not tried: a real phone, files near the size limit.                                                                      |
| 4-15  |                                      | Not started.                                                                                                                                                                                                       |

## Hosted set-up (2026-12-27, after Phase 2)

- **GitHub:** private repository `aidea-systems/Dental-Laboratory-Management-System`, `main`
  pushed. The first CI run is the first time CI has ever run.
- **Supabase:** project in Frankfurt (`eu-central-1`), linked with the CLI. Both migrations
  applied with `supabase db push`. Checked: the API refuses every table to a visitor who is
  not signed in.
- **Types:** `lib/supabase/database.types.ts` is now generated from that project
  (`npm run db:types:remote`). It described the same schema as the hand-written file; the
  only change needed in the code was to leave empty optional values out of three Phase 1
  calls instead of sending null (same effect in the database).
- **After Phase 3:** the files migration is applied (three migrations in all). With the
  owner's agreement the project, still empty, was used once to check files against the
  real Storage, with invented accounts and invented bytes: results under Phase 3, "What the
  real Supabase Storage showed". Afterwards every stored object and every login was
  deleted and the database was rebuilt from the three migrations. **The project is empty
  again**: no login, no profile, no object; the bucket `clinic-files` exists. The types
  were generated again and matched what had been written by hand.
- **Not done yet:** Vercel, Site URL and e-mail templates, the owner account.

---

## Phase 3: Files

Built on 2026-12-27. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 3".
Q13 has no answer yet; the default (100 MB) is used.

### Done when

- [x] **A large STL uploads on a mobile connection and survives a brief interruption.** A
      7 MB file goes up in two parts; the connection is cut during the first one, and the
      upload goes on from what had arrived instead of starting again (the test counts the
      requests: one start, one "how much do you have", two parts). A second test, at 375 px
      on a slowed connection, takes the browser offline for four seconds in the middle; the
      file arrives whole and is downloaded again byte for byte. `tests/e2e/files.spec.ts`.
      **On the real Storage** both tests pass in a real browser, and a script cut a 7 MB
      upload after its first part: Storage had kept the 6 MB, the upload could not be
      confirmed half-way, and the rest was taken. **Not done on a real phone or a real
      mobile network** (see "Not verified yet").
- [x] **An employee cannot list, open or download a clinic file, even knowing its ID or
      path.** Asked every way the API allows: both tables, by id, through the job, listing
      the bucket and the job's folder, a direct download, a download link, a batch of
      links, for a private file and for a shared one. `files.spec.ts` and
      `050_files_permissions.test.sql`. The same holds for the accountant, a dentist waiting
      for approval, a deactivated account and a visitor who is not signed in. **On the real
      Storage** a script asked the same questions as an employee, an accountant, a waiting
      dentist and a visitor, and got nothing each time.
- [x] **A dentist from clinic A gets nothing from clinic B.** Same questions, with a shared
      file in each clinic: the dentist gets their own clinic's shared file, and nothing of
      the other clinic's, shared or not. A dentist who has left a clinic gets nothing.
      **On the real Storage** the same, in both directions between two clinics.
- [x] **Old versions remain downloadable, and only one version is marked final.** Three
      versions of one STL are uploaded and each is downloaded and compared byte for byte;
      marking the second final and then the third leaves exactly one mark. The database
      refuses a second mark by itself (a unique index), and nothing in the API can replace
      or delete a stored version: tried as the owner too. **On the real Storage** the
      browser test passes, and replacing, overwriting, moving and deleting a stored object
      were all refused to the owner.

**What "checked" means here.** Two things.

_On this machine:_ a real PostgreSQL 17 and a real PostgREST, with the migration's own
Storage policies in the database, and a stand-in for Storage (`scripts/lite/storage.mjs`)
that speaks the same requests as Supabase Storage and puts every permission question to
the database as the person asking, so the real policies decide.

_On the real Supabase project_ (2026-12-27, while it held nothing; invented accounts and
invented bytes, all removed afterwards): a script of 152 checks through the API, all
passed; and the owner's seven file tests in a real browser, at desktop size and at 375 px.
Of those, the seven at phone size and six at desktop size passed at once. One desktop test
failed once, on a five-second wait right after the server had started, and passed three
times in a row when repeated; that wait is 30 seconds now. The four tests that only call
the API were not run there (one of them registers a dentist, which sends an e-mail); the
script asks what they ask.

### What the real Supabase Storage showed

1. **It behaves like the stand-in in everything the "Done when" items ask.** Resumable
   upload works under the policies. The database function that confirms an upload sees
   the stored object and its size, and there is nothing for it to see until the last byte
   has arrived. Writing is refused (403) to an employee, a dentist, a visitor, and to the
   owner anywhere but the path of a pending upload; a second upload to a taken path is
   refused (409). A download link gives back the same bytes under the original name, does
   not open another path, and stops working when its time is up.
2. **This project refuses any file over 50 MB**: 40 MB was accepted, 60 MB and 100 MB were
   refused (only the size was announced, no bytes were sent). The refusal can be read by
   a browser, and a browser test replays it: the person reads "Datoteka je veća od
   dopuštene veličine." and is not offered to try again. The bucket itself allows 100 MB;
   the project's own limit is lower and wins.
3. **A browser on another address may upload** (the CORS answer allows it), and the app's
   own upload code works against the project's Storage address.
4. **One thing the stand-in cannot show: Supabase's CDN keeps answering a session that has
   already downloaded a file.** After the owner stopped sharing a file, the dentist's
   session that had downloaded it directly went on getting the same bytes from the CDN,
   for at least 15 minutes (the measurement stopped there), whether the file was stored
   as "do not cache" or with an hour. A new sign-in of the same dentist was refused at
   once, and so was everyone else; the old session was
   also refused the record, the listing and a new link at once. Nobody gets a file they
   had not already downloaded. See "Known issues and risks".
5. **A link works until it runs out**, also when sharing is withdrawn in the meantime: one
   minute for a download, one hour for a gallery picture.
6. **Accounts (Phase 1) on the real Supabase Auth:** creating the owner, inviting an
   employee, an accountant and two dentists, and signing in as each role, with each
   landing on its own home page, all worked on the first try.

### What was built

- [x] "Datoteke" on the owner's job card, in three parts: STL files, photographs, other
      attachments.
- [x] Upload by dragging files onto the part or with a button (on a phone: camera, photo
      library or files), several at once, two travelling at a time, each with its own
      progress, "Pokušaj ponovno" (continues, does not restart) and "Odustani". Leaving the
      page during an upload asks first.
- [x] STL versions: "Nova verzija" with an optional description; every version shows its
      number, who uploaded it and when, and can be downloaded. "Konačna verzija" marks one.
- [x] Photo gallery with a large view; a HEIC photograph is kept and offered for download
      (most browsers cannot show it).
- [x] "Podijeli s ordinacijom" on each file (D8). An upload starts as visible to the
      laboratory only.
- [x] Download through a link that is valid for one minute and carries the original name.
- [x] File types are limited per part, and size by the setting `max_file_size_mb`; both are
      checked before anything is sent and again by the database.
- [x] The job's history says that a file was added, shared or marked final (the kind of
      file, never its name).
- [x] Tables `job_files` and `job_file_versions`, the private bucket `clinic-files` and its
      policies, in one migration (`20261227230000_files.sql`), with permission tests.
- [x] The Docker-free stack (`npm run lite`) now has a stand-in for Storage, so files work
      in the local demo and in the browser tests.

**Not in this phase** (rule 3): a dentist's own screens and uploads (Phase 4), employees'
internal files (Phase 5), deleting a file (see P67).

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                     |
| ---------------------------- | -------------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                       |
| `npm run typecheck`          | pass                                                                       |
| `npm run format:check`       | pass                                                                       |
| `npm run test` (Vitest)      | 293 passed (25 files)                                                      |
| `npm run test:db:lite`       | 662 passed (4 foundation, 246 accounts, 223 templates and jobs, 189 files) |
| `npm run test:e2e`           | 139 passed, 12 skipped (see below)                                         |
| `npm run build`              | pass, 37 routes                                                            |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                    |
| Real Supabase Storage        | 152 of 152 API checks; browser tests as described above                    |

The 12 skipped browser tests: 9 that only call the API run once (in the desktop project)
and are skipped in the phone project; 3 are phone-only tests skipped on desktop.

### Not verified yet

Everything listed under Phases 1 and 2 still applies, and Phase 3 adds to it:

1. **A real phone.** A photograph taken with an iPhone camera (HEIC), choosing several
   photos at once, and an upload over a real mobile network. The tests use invented files
   and a slowed desktop browser.
2. **Files near the limit.** The largest file sent is 7 MB. On this project nothing over
   50 MB can be sent at all.
3. **The rest of the app on the real project.** Registration, e-mails, password reset and
   the screens of Phases 1 and 2 other than the job card have not run there: the full
   browser suite registers accounts, which would send e-mail to invented addresses.
4. **How long the CDN keeps a copy for a session** beyond what was measured, and whether
   it ends when the session's token does.

### Needed from the project owner

1. **The Supabase plan decides the real size limit.** The app allows 100 MB. This project
   refuses anything over 50 MB (measured); the person then reads "Datoteka je veća od
   dopuštene veličine."
   See `OWNER_TODO.md` section 3.
2. **Should a wrongly uploaded file be removable, and by whom?** Today nothing can be
   deleted (P67).
3. **Try it on a phone** once the app has an address (`OWNER_TODO.md` section 4).
4. **Is "Prestani dijeliti" strong enough?** It hides the file from then on; it cannot
   take back a copy that was downloaded, and Supabase's CDN may hand the same session that
   copy again for a while (`OWNER_TODO.md` section 6).

---

## Phase 2: Templates and jobs

Built on 2026-12-27. The owner asked for Phase 3 (files) next; files are attached to jobs,
and jobs did not exist yet, so Phase 2 was built first (rule 1: in order). The plan was not
approved separately (rule 2), so every choice is listed under "Decisions made in Phase 2".
The open questions Q1, Q3 and Q13 have no answers yet; the defaults of BUILD_PHASES
section 7 were used, as that section allows through Phase 9.

### Done when

- [x] **A job can be created in under a minute with only the required fields.** Four choices
      (clinic, dentist, work type, template) and one button; the test does it in a real
      browser in a few seconds, at desktop size and at 375 px. A choice with only one
      possible answer is filled in already. `tests/e2e/jobs.spec.ts`.
- [x] **Changing a template does not change existing jobs, and the reverse.** Checked in the
      browser in both directions (a job keeps its three stages after the template is cut to
      two; the template is untouched after the job's stages are changed) and in
      `040_job_functions.test.sql`.
- [x] **20 jobs created at once get 20 consecutive numbers.** Twenty requests sent at the same
      moment get twenty different numbers, and the whole series has no gap and no repeat
      (`jobs.spec.ts`; other tests create jobs at the same moment, so the check is on the
      series). Twenty in a row are consecutive in `040_job_functions.test.sql`. A job that
      is refused uses no number.
- [x] **An employee API request cannot return patient data.** Asked every way the API allows
      (the table, by job, embedded in the job, from the other side, the history, the audit
      log), after creation and after a later change. The employee does see the job itself,
      so the check is not passing on an empty answer. `jobs.spec.ts` and
      `030_jobs_permissions.test.sql`.

**What "checked" means here.** As in Phase 1: a real PostgreSQL 17 and a real PostgREST, with
a stand-in for Supabase Auth. **Nothing has run against Supabase itself yet.**

### What was built

- [x] Work types (`/vlasnik/vrste-radova`): add, rename, switch off and on.
- [x] Template editor (`/vlasnik/predlosci`): add, rename, remove and reorder stages, choose
      the stage kind ("Izrada" or "Odobrenje prototipa"), optional stage description, copy a
      template under a new name, switch it off and on. Stage names already in use are
      suggested while typing.
- [x] New job, Method B (`/vlasnik/poslovi/novi`): clinic, dentist, work type, template,
      priority, the date the dentist asks for, the expected date, description, instruction
      for the laboratory, patient name, patient reference, case description.
- [x] The template's stages are copied into the job. Stages that have not started can be
      changed on that job alone; started and finished stages cannot.
- [x] Job numbers `JOB-0001`, `JOB-0002`, ... without gaps (SRS 4.6).
- [x] Job card (`/vlasnik/poslovi/[id]`): overview, patient, instruction for the laboratory,
      stages, history. Sections whose module is not built are not shown. Correcting a job
      (dentist, work type, dates, priority, texts, patient data).
- [x] Job list (`/vlasnik/poslovi`): most pressing priority first, then the nearest deadline,
      jobs without a deadline last within their priority.
- [x] On creation the job is ZAPOČETO and its first stage is active at once.
- [x] Tables: `work_types`, `production_templates`, `template_stages`, `jobs`,
      `job_patient_data`, `job_lab_instructions`, `job_stages`, `job_events`, all with Row
      Level Security and permission tests, in one migration
      (`20261227200000_templates_and_jobs.sql`).
- [x] On a phone the owner's bottom bar is Početna, Poslovi, Ordinacije, Više; "Više" leads
      to templates, work types, users and profile.

**Fixed in shared parts while building this phase**

- A `<select>` forgot its choice when a form came back with an error (React resets a form
  after its action). Fixed once, in `components/ui/select.tsx`.
- "(neobavezno)" was joined to the label without a space for screen readers.
- An error message in a long form or dialog now scrolls into view (`FormMessage reveal`).
- The side menu stays in place on a long page.
- New `DateInput`: a date typed as `27.12.2026.`, with a calendar button (see P53).

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                          |
| ---------------------------- | --------------------------------------------------------------- |
| `npm run lint`               | pass                                                            |
| `npm run typecheck`          | pass                                                            |
| `npm run format:check`       | pass                                                            |
| `npm run test` (Vitest)      | 263 passed (22 files)                                           |
| `npm run test:db:lite`       | 473 passed (4 foundation, 246 accounts, 223 templates and jobs) |
| `npm run test:e2e`           | 120 passed, 7 skipped (see below)                               |
| `npm run build`              | pass, 37 routes                                                 |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                         |
| GitHub Actions               | **not run** (no repository)                                     |

The 7 skipped browser tests: 5 that only call the API run once (in the desktop project) and
are skipped in the phone project; 2 are phone-only tests skipped on desktop.

### Not verified yet

Everything listed under Phase 1 still applies, and Phase 2 adds to it:

1. **The app against the hosted project.** The migrations are applied and the types are
   generated from it (see "Hosted set-up"), but no screen has been used against it yet.
2. **The calendar button on real phones.** The date field itself is plain text and was
   tested; the button opens the device's own calendar, which the tests cannot see. Check on
   an iPhone and an Android phone (it is part of the Phase 9 device check at the latest).
3. **Speed with many jobs.** The list was tried with a few dozen jobs, not thousands. It
   shows the first 200 open jobs; filters and search come in Phase 8.

### Needed from the project owner

Nothing new is blocking. `OWNER_TODO.md` (new in this phase) is the single list of what
needs the owner's accounts, computer and decisions. For this phase in particular:

1. **Q1 and Q3** are now built in with their defaults (employees never see patient data;
   one active stage per job). A different answer means changing tables and policies.
2. **Read P40**: the instruction for the laboratory is kept in its own table, which differs
   from the data model in BUILD_PHASES section 5.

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
3. **Generated database types.** Done: generated from the hosted project (see "Hosted
   set-up").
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

## Decisions made in Phase 2

| #   | Decision                                                                                                                                                                                                                                                                                                             | Why                                                                                                                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P38 | Phase 2 was built when the owner asked for Phase 3.                                                                                                                                                                                                                                                                  | Files are attached to jobs, and rule 1 says phases go in order.                                                                                                                                                                   |
| P39 | Q1 and Q3 use the defaults: employees see no patient data; a job has one active stage at a time (the database refuses a second one).                                                                                                                                                                                 | BUILD_PHASES section 7: development through Phase 9 continues with the defaults. Both are marked in `OWNER_TODO.md` as the expensive ones to change.                                                                              |
| P40 | **Differs from the data model.** The instruction for the laboratory is in its own table, `job_lab_instructions`, not a column of `jobs`.                                                                                                                                                                             | Dentists read their clinic's rows of `jobs`, and Row Level Security hides rows, not columns. In its own table the instruction is out of a dentist's reach whatever the request asks for (D1: written by the owner for employees). |
| P41 | Patient name, reference and case description are in `job_patient_data` (D2), readable by the owner and the clinic's dentists only.                                                                                                                                                                                   | Same reason, the other way round: employees read `jobs`.                                                                                                                                                                          |
| P42 | A job is created and changed only through database functions (`create_job`, `update_job`, `save_job_stages`). The only direct writes in this phase are a work type's name and on/off, and a template's on/off.                                                                                                       | BUILD_PHASES 4.1. Each change is checked, written to the job history and audited in one place.                                                                                                                                    |
| P43 | A template, and the not-yet-started stages of a job, are saved as a whole list. Stages are moved with up and down buttons, not by dragging.                                                                                                                                                                          | A whole list cannot end up half saved. Buttons work the same with a mouse, a finger and a keyboard.                                                                                                                               |
| P44 | Job numbers come from one counter row that is locked for each number: `JOB-0001`, growing past `JOB-9999` without change. A refused job uses no number. Nobody can set a number by hand.                                                                                                                             | SRS 4.6: unique, sequential, no reuse.                                                                                                                                                                                            |
| P45 | List order: priority (Hitno, Visoki prioritet, Normalno), then deadline, then the older job first. The deadline is the expected date, or the date the dentist asked for when no expected date is set (D12). No deadline sorts last within its priority.                                                              | BUILD_PHASES Phase 2, "Watch out".                                                                                                                                                                                                |
| P46 | A job made by the owner starts as ZAPOČETO. Its first stage is "Slobodna", or "Čeka vlasnika" when the first stage is an approval of a prototype.                                                                                                                                                                    | SRS 4.1 Method B; an approval stage is not taken by an employee.                                                                                                                                                                  |
| P47 | Rows are already protected for the roles that have no job screens yet. A dentist can read the clinic's jobs and patient data through the API, but not stages, history, instruction or templates. An employee can read jobs in production, their stages, the instruction and the history entries meant for employees. | Rule 5: policies and tests come with the table. The screens come in Phases 4 and 5. Employees still cannot read clinic or dentist names; Phase 5 decides how they get them.                                                       |
| P48 | The job history names what was changed, never the old or new value. A change of patient data is an entry only the owner can read.                                                                                                                                                                                    | The history is read by more roles than the data it describes. The full before and after is in the audit log, which only the owner reads.                                                                                          |
| P49 | The owner's job list shows no patient data and lists open jobs only (not closed, not archived), the first 200.                                                                                                                                                                                                       | The list is often on a screen others can see. Filters, search and boards are Phase 8.                                                                                                                                             |
| P50 | After creation a job's clinic and template cannot be changed; its dentist (within the same clinic) and work type can.                                                                                                                                                                                                | A job belongs to one clinic for good (files, invoices and permissions hang on it). The stages are the job's own once copied.                                                                                                      |
| P51 | A work type or template is switched off, never deleted. Switched off, it is no longer offered for new jobs and stays on existing ones. There is no confirmation question.                                                                                                                                            | Nothing is lost and it is undone with one click (`ConfirmDialog` is for what is hard to undo).                                                                                                                                    |
| P52 | On a phone the owner's bottom bar has four items: Početna, Poslovi, Ordinacije, Više. The side menu on a wide screen lists every page.                                                                                                                                                                               | SRS 3.1 names "More"; seven items do not fit a 375 px bar with 48 px targets.                                                                                                                                                     |
| P53 | Dates are typed as `27.12.2026.` (also `27.12.2026` and `1.2.2027`), with a button that opens the device's calendar. The browser's own date field is not used for the text.                                                                                                                                          | That field writes the date in the browser's language: the same deadline reads `02/01/2027` in an English browser and `01.02.2027.` in a Croatian one.                                                                             |
| P54 | No notifications are sent in this phase. `notifications.job_id` was added for later.                                                                                                                                                                                                                                 | Nobody but the owner has a job screen yet.                                                                                                                                                                                        |
| P55 | The local demo (`npm run lite`) and the browser tests start with three invented work types and the two example templates from SRS 6.1.                                                                                                                                                                               | So a job can be created at once after starting the demo. Invented data only (rule 8).                                                                                                                                             |
| P56 | Optional parameters of database functions have `default null`, and the app leaves an empty value out instead of sending null.                                                                                                                                                                                        | It is the shape `npm run db:types` produces, so the hand-written types can be replaced without touching the calls.                                                                                                                |

---

## Decisions made in Phase 3

| #   | Decision                                                                                                                                                                                                                                                                                                                                 | Why                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P57 | In this phase only the owner uploads and has a screen for files. A dentist can already read the shared files of their own clinic through the API (tested), and gets screens and uploads in Phase 4. Employees and the accountant read no clinic file.                                                                                    | Rule 3: the dentist's side is Phase 4 and employees' internal files are Phase 5. The permissions are in place now so that those phases add screens, not rules.                               |
| P58 | One private bucket, `clinic-files`. The buckets for internal files and for documents are created in their own phases.                                                                                                                                                                                                                    | Rule 3.                                                                                                                                                                                      |
| P59 | A file is an STL file, a photograph or an attachment, and is either visible to the laboratory only or also to the clinic's dentists. An owner upload starts as laboratory only; "Podijeli s ordinacijom" changes it, in both directions.                                                                                                 | D8. Nothing reaches a clinic by accident.                                                                                                                                                    |
| P60 | Only STL files have versions. Version numbers are given when an upload is complete, in the order of completion. A photograph or an attachment is uploaded once. One version of a file at most is final; marking another moves the mark.                                                                                                  | SRS 11 asks for versions of STL files. A number given at the start would leave gaps after an abandoned upload. The single mark is a database index, so two requests at once cannot both win. |
| P61 | An upload is three steps: the app records a pending upload (`start_file_upload`), the browser sends the bytes straight to Storage in resumable 6 MB parts with the person's own session, and the app confirms (`finish_file_upload`), which checks that the object is there with the size that was announced.                            | The bytes never pass through the app's server (hosting limits a request to a few MB), and an interrupted upload continues. 6 MB is the part size Supabase requires.                          |
| P62 | Storage policies: an object can be written only at the path of the caller's own pending upload; it can be read only by someone who may read the file's record; there is no policy for changing or deleting, for anyone.                                                                                                                  | BUILD_PHASES 4.7. A stored version cannot be replaced or removed around the application, not even by the owner.                                                                              |
| P63 | An object's path is `{clinic}/{job}/{version}`: ids only. The file's name is kept in the database and given back when it is downloaded.                                                                                                                                                                                                  | No patient or clinic name in a path, a link or a log.                                                                                                                                        |
| P64 | A download uses a link valid for one minute, made by the server after a read that the permissions allowed. Gallery pictures use links valid for one hour and are shown as plain images, not through the Next.js image optimiser.                                                                                                         | 4.7 (signed downloads). The optimiser would keep copies of patient photographs outside Storage.                                                                                              |
| P65 | A gallery tile shows the full photograph, scaled down by the browser.                                                                                                                                                                                                                                                                    | Resized images are a paid Supabase feature. A gallery with many large photographs loads slowly on a phone: see "Known issues and risks".                                                     |
| P66 | An upload that was started and not finished is tidied after 24 hours, whenever someone starts a new upload: if all the bytes did arrive it is completed, otherwise its record is removed. No scheduled job and no secret key.                                                                                                            | Storage itself discards unfinished bytes after 24 hours.                                                                                                                                     |
| P67 | **A file cannot be deleted in this phase.** A file uploaded by mistake can be hidden from the clinic again, and stays on the job.                                                                                                                                                                                                        | Neither document says who may delete what, and a version that was once shared may be something a dentist relied on. Asked in `OWNER_TODO.md`.                                                |
| P68 | What may be uploaded is decided by the file's extension: STL files `.stl`; photographs `.jpg .jpeg .png .webp .heic .heif`; attachments those plus `.pdf`, `.stl` and other scan formats (`.ply .obj .3mf .dcm`), `.zip`, office documents and plain text. The list is in the database and repeated in the app; a test compares the two. | 4.7. The type a browser reports for an STL file is unreliable (often none at all).                                                                                                           |
| P69 | The largest file is a setting, `max_file_size_mb` (100; default for Q13). It is checked in the browser before sending, by `start_file_upload`, and by the bucket. The Supabase plan's own limit can be lower and then wins.                                                                                                              | Three places, so a person is told at once and the database still has the last word.                                                                                                          |
| P70 | Two files travel at a time; the rest wait in line. "Odustani" removes the pending upload; if every byte had already arrived, the upload is finished instead and the file stays.                                                                                                                                                          | More at once slows each one on a phone. The last answer of an upload can be lost on a bad connection; the file must not vanish then.                                                         |
| P71 | A HEIC photograph is stored as it is and shown as a tile with its name and a download button.                                                                                                                                                                                                                                            | Only Safari shows HEIC. Converting would change the original the laboratory was given.                                                                                                       |
| P72 | The history of a job says that a file was added, shared, unshared or marked final, with the kind of file and not its name. Employees and dentists do not see these entries.                                                                                                                                                              | A file name can contain a patient's name.                                                                                                                                                    |
| P73 | The Docker-free stack has a stand-in for Storage (`scripts/lite/storage.mjs`). It serves the requests the app uses and asks the database every permission question as the person who is signed in.                                                                                                                                       | So files can be developed and tested without Docker. It is not proof of how Supabase Storage behaves; that is checked on the hosted project.                                                 |
| P74 | New dependency: `tus-js-client`, for resumable uploads.                                                                                                                                                                                                                                                                                  | The client Supabase's documentation uses for them.                                                                                                                                           |
| P75 | The browser's own file button is hidden behind a Croatian button; the browser writes "Choose File" in its own language.                                                                                                                                                                                                                  | D29.                                                                                                                                                                                         |
| P76 | Buttons that repeat on a page carry what they act on in their name for screen readers ("Preuzmi model.stl, verzija 2").                                                                                                                                                                                                                  | Otherwise a screen reader announces five identical "Preuzmi" buttons.                                                                                                                        |
| P77 | A stored file tells caches not to reuse it without asking again (`cacheControl` 0).                                                                                                                                                                                                                                                      | Files of jobs can be patient data and should not stay fresh in a browser's cache. It does not govern Supabase's CDN (measured; see "Known issues and risks").                                |
| P78 | The real project was used once, while empty and with the owner's agreement, for a check with invented accounts and files, and was emptied again afterwards.                                                                                                                                                                              | It is the only real Storage available without Docker, and the check cannot be repeated there once the owner account exists.                                                                  |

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
- **The local stand-in for Storage has no CDN** (P73). Its permission rules are the real
  ones, from the migration, and the real service gave the same answers; what differs is
  the next point.
- **"Prestani dijeliti" does not take back what a dentist already downloaded, and
  Supabase's CDN keeps a copy for the session that downloaded it.** Measured on the real
  project: for at least 15 minutes (the measurement stopped there). A new sign-in is refused at once, and nobody gets a file they had not
  already fetched. It cannot be switched off from the app. Closing it would mean that
  dentists never read Storage with their own session and every link is made by the server
  with the secret key after the app's own check, which BUILD_PHASES does not allow as it
  stands (the secret key is for accounts and scheduled jobs only). **Decide before Phase
  4**, when dentists get their file screens.
- **A download link works until it runs out**, whatever happens to the permission
  meanwhile: one minute for a download, one hour for a gallery picture. Only the owner has
  a gallery so far; for dentists (Phase 4) the gallery links should be short.
- **This Supabase project refuses a file over 50 MB** (measured), whatever
  `max_file_size_mb` says. The app then says the file is too large. Decide the plan
  before real scans (Q13).
- **A file cannot be deleted** (P67), so a mistaken upload stays on the job. It can be
  hidden from the clinic.
- **Gallery pictures are the full photographs** (P65). Many large photos on one job load
  slowly on a mobile connection.
- **A gallery link is valid for one hour.** A job card left open longer shows broken
  pictures until the page is loaded again. Downloading still works: it makes a new link.
- **An upload does not survive closing the page.** It continues after a lost connection
  while the page stays open; after a reload the file has to be chosen again (the browser
  asks before leaving). An unfinished upload is tidied after 24 hours (P66).
- **Uploads are not checked for viruses**, and a file's content is not compared with its
  extension. Only the owner uploads so far; decide before dentists upload (Phase 4) or at
  the latest in Phase 10.
- **The instruction for the laboratory is not where the data model puts it** (P40). Anything
  written later from the data model alone must read it from `job_lab_instructions`.
- **Employees can read jobs but not the names of clinics and dentists** (P47). Phase 5 must
  give them the names without opening the `clinics` and `dentists` tables.
- **The calendar button of a date field is untested on real phones.** Typing the date
  always works.
- **A job list longer than 200 open jobs is cut**, with a line saying so. Phase 8 adds
  filters and search.
- **Stopping the browser tests prints a database "connection reset" message** from the
  Docker-free stack, after the results. It is the stack shutting down, not a failure.
