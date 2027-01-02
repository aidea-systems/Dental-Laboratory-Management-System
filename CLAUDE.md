# Dental Laboratory Management System

@AGENTS.md

## Read first

- `BUILD_PHASES.md`: build order, decisions, core rules, data model. **Section 2 wins over the
  SRS.** Anything covered by neither document: ask, do not guess.
- `Dental Laboratory Management System – Complete Software Requirements Specification.md`:
  the requirements. BUILD_PHASES.md refers to it as `SRS.md`.
- `PROGRESS.md`: current phase, decisions made so far, known issues. Check it before any work.
- `OWNER_TODO.md`: what only the owner can do (accounts, Docker, questions for the
  laboratory). Add to it whenever a phase needs something from the owner.

## Working rules (BUILD_PHASES 1.1)

1. One phase at a time, in order. Do not start the next phase until every "Done when" item
   of the current one passes.
2. At the start of a phase read that phase, the SRS sections it names, and BUILD_PHASES
   sections 2 to 5. Propose a short plan and wait for approval.
3. Nothing from later phases early. A table is created in its own phase.
4. Every schema change is a new migration file. Never edit an applied migration. Regenerate
   the TypeScript types after each one.
5. Every new table gets RLS, policies and permission tests in the same migration.
6. At the end of a phase: run all tests, update `PROGRESS.md` and `OWNER_TODO.md`, commit,
   stop.
7. Check current docs before using a Supabase or Next.js API. Next.js docs for the installed
   version are in `node_modules/next/dist/docs/`. Do not rely on memory for auth, storage or
   proxy setup.
8. Invented data only. No real patient names, photos or scans anywhere.
9. Never show a feature that does not work. Hide it or label it "Uskoro". (The one
   exception is the owner's own, 2027-01-01: the owner of a free laboratory sees the
   items of the paid parts with a lock, "Tiers" below.)

## Commands

| Command                           | What it does                                                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                     | Development server on http://localhost:3000. Needs `.env.local`                                                                                          |
| `npm run local`                   | The demo laboratory and the development server in one command, on http://localhost:3000. Does not read or change the Supabase values of `.env.local`     |
| `npm run demo:obracuni`           | Five obračuni of three jobs each (O-90 to O-94) for trying the feature out, added to a running LOCAL stack. `npm run local` already does it at its start |
| `npm run lite`                    | Docker-free local stack (Postgres, PostgREST, stand-in Auth and Storage) with demo accounts; prints the `.env.local` values                              |
| `npm run check`                   | Lint, types, formatting, unit tests. Run before every commit                                                                                             |
| `npm run test`                    | Vitest: logic and components                                                                                                                             |
| `npm run test:db`                 | pgTAP: permissions and database functions. Needs Docker                                                                                                  |
| `npm run test:db:lite`            | The same pgTAP files on a throwaway Postgres, no Docker                                                                                                  |
| `npm run test:e2e`                | Playwright against a production build and the local stack                                                                                                |
| `npm run typecheck`               | `next typegen` then `tsc --noEmit`                                                                                                                       |
| `npm run format`                  | Prettier                                                                                                                                                 |
| `npm run db:start`                | Local Supabase (Docker). Also `db:stop`, `db:reset`                                                                                                      |
| `npm run db:types`                | Regenerate `lib/supabase/database.types.ts` from local Supabase. Needs Docker                                                                            |
| `npm run db:types:remote`         | The same, from the linked hosted project. No Docker                                                                                                      |
| `npm run setup:owner`             | Create the laboratory owner (the only way to get one)                                                                                                    |
| `npm run setup:admin`             | Create a system administrator (the only way to get one). Asks for the password at the keyboard; never put one in a file, a command or a chat             |
| `npm run demo`                    | The local stack with the demo laboratory (34 invented jobs, every role, a partner laboratory). Every start is a clean demo                               |
| `npm run demo:reset`              | Empties a HOSTED demo project and makes the demo again. Refuses a project with a login that is not `@lab.test`                                           |
| `npm run assets`                  | Draws the icons and writes `public/offline.html` from `messages/hr.json`. Run it after changing either                                                   |
| `npm run backup`                  | Backs up the database and every stored file, encrypted. Needs the variables in `docs/backup-and-restore.md`                                              |
| `npm run backup:restore`          | Restores a backup into an EMPTY project with the same migrations. Refuses anything else                                                                  |
| `npm run backup:rehearse`         | Backup, restore and the alarm, on two local stacks with the demo. Run it after changing `scripts/backup` or adding a table                               |
| `npm run owner:reset-second-step` | Removes the devices of the second step of an owner, the administrator or a doctor (`docs/second-step-recovery.md`). Never without that person asking     |

## Conventions

**Language.** Interface in Croatian; code, database, comments and commits in English (D29).

**Interface text.** Every string a user reads lives in `messages/hr.json` and is read with
`t("some.key")` or `tPlural("some.key", count)` from `@/lib/i18n`. Keys are type-checked.
ESLint rejects literal text in JSX under `app/`, `components/` and `features/`. Croatian
plurals have three forms (`one`, `few`, `other`); a plain text is never given one of
those three names as its key (a test takes its group for an unfinished plural). Plain words, no technical terms; an error
says what happened and what to do.

**Dates and numbers.** Always through `@/lib/format`, never `toLocaleString` or `Intl`
directly: the helpers give identical text on server and client.

- `formatDate` gives `27.12.2026.`; timestamps are shown in Europe/Zagreb; `todayInZagreb()`
  decides what "today" is.
- `parseDecimal` / `parseMoney` / `parseQuantity` accept a decimal comma and refuse
  ambiguous input such as `1.500`. Send `result.normalized` (a string) to the database, never
  a float.
- `formatMoney`, `formatQuantity(value, unit)`: a missing value shows `–`, never zero (D24).
  A quantity is always shown with its unit, also in a field's label ("Količina (g)").
- A number typed into a form is checked with `numberField({ maxDecimals })` or
  `optionalNumberField` (`lib/validation/fields.ts`) and goes to a database function
  through `numericParam(result)` (`lib/supabase/numeric.ts`), which keeps the exact text.
- A date in a form is a `DateInput` (`components/ui/date-input.tsx`): typed as
  `27.12.2026.`, with a calendar button. Never `<input type="date">`: it writes the date
  in the browser's language. Validate with `optionalDateField`, which gives `2026-12-27`.

**Components.** Use `components/ui/*`; import each file directly (no barrel file).

- Touch targets are 48 px or more: `Button` default size, all form controls. `size="sm"` is
  for dense desktop tables only.
- Every control has a visible `label`. Errors go in the `error` prop.
- Status is never colour alone: a `Badge` always has text.
- Employee screens show nothing that counts time: no start of a stage, no duration, no
  time of day on a list or a form (SRS 7.3). A completed stage shows its day
  (`formatDate`); only history entries carry a time. A browser test checks this.
- `ConfirmDialog` only for actions that are hard to undo; its button names the action.
- A yes-or-no choice in a form is a `Checkbox` (`components/ui/checkbox.tsx`): its name is
  the label, its hint is the description, and the form receives `on`.
- A dialog is drawn where it is written, so a `FormDialog` is never placed inside another
  `<form>`: render it after the form's closing tag (`complete-stage-form.tsx`).
- Every list has loading (`LoadingState`), empty (`EmptyState`) and error (`ErrorState`)
  states.
- A toast is hidden behind an open dialog. Show errors that happen inside a dialog as text
  inside it.
- A `Select` in a form takes `value` and `onChange` (keep the choice in state). React
  resets a form after its action, and `defaultValue` is lost then.
- In a form longer than a phone screen use `<FormMessage reveal ... />`: the error scrolls
  into view. `FormDialog` does this already.
- `BackLink` (`components/layout/back-link.tsx`) at the top of a page that is reached from
  a list.
- A page that needs width (a table, a board, a calendar) wraps its content in `Wide`
  (`components/layout/wide.tsx`); every other page keeps the column of 56rem. The table
  of jobs has headings from 1536 px (`2xl:`); below that each job is a card.
- A row that scrolls sideways (`overflow-x-auto`) is also `relative`. An `sr-only` label
  inside it is a positioned element; without `relative` it counts as part of the page
  and makes the page wider than a phone, where the bar at the bottom then cannot be
  pressed. When Playwright says that something in the page "intercepts pointer events"
  of the bottom bar, measure `document.documentElement.scrollWidth` first.
- A button that repeats on a page (one per file, per version) names what it acts on for
  screen readers: the visible text is followed by a `<span className="sr-only">` holding a
  space and the name, so it reads "Preuzmi model.stl, verzija 2" (see `DownloadButton`).
- A file field never shows the browser's own button (it says "Choose File" in the browser's
  language): hide the input and open it from a `Button`, as `NewVersionButton` does.
- Two buttons that take each other's place (a "Dalje" and a submit button in a form with
  steps) each get their own `key`. Without it React keeps one element and changes its
  type under the finger, and the press on "Dalje" sends the form.
- `FormDialog` calls `onSuccess` from the action itself, so it also runs when the success
  removes whatever opened the dialog (an accepted inquiry has no "accept" button any
  more). Do not move it into an effect.

**Next.js 16 with Cache Components.** `cacheComponents` and `partialPrefetching` are on.

- On navigation a page is hidden, not unmounted, and its state is kept. Anything that must
  not survive (open menus, native dialogs, stale messages) needs a `useLayoutEffect` cleanup.
  `components/ui/modal.tsx` already does this for `Dialog` and `BottomSheet`.
- A form on a page that creates something is wrapped in a parent that changes its `key`
  after success, so the form is empty the next time (`features/jobs/components/new-job-form.tsx`).
- Use `useId()` for element ids; a hard-coded id can collide with a hidden page.
- Log out with a full page load (`window.location.href`), so no client state survives.
- Anything kept in the browser's own storage (the draft of an inquiry,
  `features/inquiries/draft.ts`; the unsent "Završi fazu" form with its request key,
  `features/production/draft.ts`) is kept under the id of the account, holds text only,
  and is removed by `LogoutButton`. A new kind of stored data must be removed there too.
- The employee's layout holds `RefreshOnReturn`
  (`components/layout/refresh-on-return.tsx`): the pages read their data again when the
  app comes back to the foreground. It keeps client state, so a form must not depend on
  being re-created by it.
- `error.tsx` receives `{ error, retry }`.

**Speed (2026-12-30).** A page is as slow as the number of requests to the database that
wait for one another, so they are kept few.

- A page starts its reads beside its role check and waits for them after it
  (`lib/auth/session.ts`): first `const reading = begin(() => listClinics());`, then
  `await requireRole("owner");`, then `await reading`. `beginAs((me) => …)` is the same
  for a read that needs to know who is asking (which jobs are "mine", what has been
  read). The reads run with the visitor's own session, so the database gives a visitor
  without the role nothing, and what was read is looked at only after the check. Before
  the check a page waits for nothing but `params` and `searchParams`:
  `lib/auth/guards.test.ts` fails otherwise. A Server Action still STARTS with its check;
  `begin` is for reading only.
- `begin` takes a function, not a promise: it waits for `io()` first, so nothing of the
  read runs while the build, or Next.js ahead of a click, prepares the page (a read that
  looks at the clock would stop the build). For the same reason a page that looks at
  the clock itself before its check (`todayInZagreb()` in the calendar) says
  `await io()` first: the check used to do that for it, and no longer comes first.
- A part of a page that reads by itself (`JobFiles`, `InternalFiles`, `DeliveryCard`,
  the two threads, `NotificationsScreen`) has a `preload…` function beside it, and its
  query is wrapped in React's `cache`; the page calls the preload before its check and
  the part gets the read that is already on its way. The preload and the part must call
  the query with the same arguments. Wrap a query in `cache` only when no Server Action
  calls it. Where the arguments are objects, the page starts the read and hands it over
  (`readInvoiceList` and the `reading` of `InvoiceList`).
- A read does not wait for another without need: `Promise.all`, or one request with the
  related table in it (`getClinic` reads the clinic's dentists in the same request). The
  pages of a job ask for the whole card at once, also for what an inquiry does not show.
- A click is answered at once by `NavigationProgress` (root layout,
  `components/layout/navigation-progress.tsx`): a bar along the top, the old page faded
  (`html[data-navigating]` in `globals.css`), and the pressed item of the menu drawn as
  current (`nav-links.tsx`; `aria-current` still follows the address). A control that
  moves with `router.push` goes through `navigateWithProgress`. There is no
  `loading.tsx`: React keeps such a screen up for 300 ms at least, so pages would arrive
  later, and a page inside another would still wait without a sign.
- `npm run dev` reads `.env.local`, which on the owner's computer points at the hosted
  project: a page whose code is ahead of that database's migrations fails there. To look
  at unapplied work, use `npm run local`. `allowedDevOrigins` in `next.config.ts` holds
  `127.0.0.1`: without it the development server, opened under that name, cannot show an
  error and a failing page stays on "Učitavanje…" for ever (measured 2026-12-30).
- `vercel.json` runs the server's code in Frankfurt (`fra1`), where the Supabase project
  is. Left at Vercel's default (Washington) every request to the database crosses the
  ocean; measured, that was 0.7 to 1.2 s per click. If the database ever moves, this
  moves with it.
- To measure: the local stack waits on every request when asked
  (`/__lite/delay?ms=100`; always pass `ms`) and lists what was asked for
  (`/__lite/requests`, `?clear=1` empties it). Count the steps of a page there before
  and after a change to its reads. The stand-in Auth answers `getClaims` over the
  network, the real one does not, so every page has two steps more locally.

**Accounts and permissions.**

- Every page and every Server Action starts with `await requireRole("<role>")`, or
  `requireActiveUser()` for what every role has (`lib/auth/session.ts`). A layout is not
  enough: layouts do not run again on navigation. `lib/auth/guards.test.ts` fails when a
  page or action misses the check; an action a signed-out visitor may call must be added to
  its list with the reason. An action two roles share starts with
  `await requireAnyRole("owner", "dentist")`. In the features the owner manages, the test
  takes every action to be the owner's unless it is named in its `NOT_OWNER_ONLY` list.
- Role and status come only from the `profiles` table, read on every request by
  `getSessionUser()`. Never from `user_metadata`, never cached across requests, never
  `getSession()` on the server.
- Server code gets its client from `lib/supabase/server.ts`. It calls `io()` first, so
  nothing that depends on a session is prerendered. A server component that fetches
  without reading cookies must call `await io()` itself (see `app/(auth)/pozivnica`).
- The secret key (`lib/supabase/admin.ts`) has three users: the invitation page looks an
  invitation up, the action that accepts it creates the login, and
  `lib/auth/login-limit.ts` counts sign-in attempts (the owner agreed on 2026-12-28). A
  test lists the files allowed to import it. Ask before adding another.
- **The second step is switched ON** (the owner, 2026-12-31: "bring back 2FA"; it was
  off for the MVP from 2026-12-29): `OWNER_SECOND_STEP = true` in
  `lib/auth/second-step-switch.ts` and `private.second_step_required()` returning true
  (`20270121100000_second_step_on.sql`). The two are switched together (a unit test
  compares them). Were it switched off again, the owner's password would be enough,
  `/dva-koraka` and the owner's devices page would lead home, and no device could be set
  up.
- The owner signs in in two steps (Phase 10). `private.active_role()` gives an owner no
  role until the session's `aal` claim is `aal2`, so every policy and every function
  refuses a password-only owner without knowing about it. In the app `requireRole`,
  `requireAnyRole` and `requireActiveUser` send such an owner to `/dva-koraka`.
  `requireOwnerBeforeSecondStep()` is for that page and the three actions that set a
  device up or check a code, and nothing else: a test names them.
- **The people of a clinic sign in in two steps as well** (the owner, 2027-01-01:
  "clinic people should also have authenticator";
  `20270202100000_clinic_second_step.sql`): every doctor and every contact person of a
  partner laboratory. Who has a second step is `SECOND_STEP_ROLES`
  (`lib/auth/second-step-switch.ts`: owner, admin, dentist), and the database names the
  same roles in `private.active_role()` (a unit test compares the two); the employee
  and the accountant sign in with the password alone. For a dentist the database has
  two more helpers that say who is asking, `private.current_clinic_id()` and
  `private.current_dentist_id()`, and both answer nothing before the second step: **a
  new helper that recognises a dentist from `profiles` by itself must look at the
  session too**, and the audit's identity `dentist_step1` fails when one does not. A
  doctor sets the first device up at the first sign-in (after accepting the invitation,
  or after being approved) and manages devices on `/doktor/profil/dva-koraka`. A lost
  only device is reset by the system administrator with
  `npm run owner:reset-second-step` and the doctor's address; a laboratory's owner
  cannot do it. `requireOwnerBeforeSecondStep()` lets all three roles through (its name
  is from the time of the owner alone).
- **The demo's visitor has no second step** (`hasSecondStep` in `lib/auth/routes.ts`, and
  `or p.view_only` in `private.active_role()`): it is one login that everybody who
  presses "Demo" shares, so nobody could hold its device, and its requests change
  nothing whatever it signed in with. Ask `hasSecondStep(user)`, never
  `OWNER_SECOND_STEP` alone, where a page or an action is about devices.
- An action a signed-out visitor can call that checks a secret (a password, a code) or
  makes the system send an e-mail starts with `loginGate(kind, account)`
  (`lib/auth/login-limit.ts`): return `tooManyAttemptsMessage` when it says wait, and
  call `record` with the outcome. It hashes the account and the visitor's address; never
  send either as typed.
- An action a dentist calls and the action with which the owner enters the same thing
  for the dentist are two actions (`approvePrototypeAction` / `recordApprovalAction`):
  the dentist's sends no source, so a dentist cannot claim one.
- **The system administrator** (the owner, 2026-12-31: the platform is to hold many
  laboratories, and one account opens accounts for all of them) is the role `admin`,
  with the folder `/admin`. It manages accounts and reads NOTHING of a laboratory's
  work: the database gives it `profiles`, `clinics`, `dentists`, `invitations`,
  `laboratories`, `laboratory_clinics` and its own notifications to read, `clinics` to
  add to, and the six account functions
  (`approve_dentist`, `reject_dentist`, `set_user_active`, `create_invitation`,
  `renew_invitation`, `revoke_invitation`), which it shares with the owner, and four
  of its own: `create_laboratory`, `rename_laboratory` and `unlock_laboratory` (the
  page "Laboratoriji": a laboratory is opened together with the invitation of its first
  owner, as a full one or on the free tier, and a free one is unlocked) and
  `create_clinic` (the page "Ordinacije": a clinic or a partner laboratory is opened
  together with the invitation of its first person, `openClinicAction`; adding a
  clinic alone, `createClinicAction`, is the owner's). Never give
  it a policy on a table of jobs, files, patients or money, and never a page that shows
  one. Only the administrator invites an owner or deactivates one, only the administrator
  invites a dentist (below), and its invitation of a
  laboratory's person names the laboratory (the list "Laboratorij" in its dialog);
  nobody is invited as an administrator; an owner reads no administrator and no invitation that makes an
  owner. One is made by `npm run setup:admin` alone (`bootstrap_admin`, the server's
  key). It signs in in two steps as the owner does: `hasSecondStep` says so for both,
  and `requireOwnerBeforeSecondStep()` lets both through. An action the two share
  starts with `await requireAnyRole("owner", "admin")` and is named in `NOT_OWNER_ONLY`.
  The administrator's address is a real person's: it is never written into the
  repository. The invented one (`DEMO_ADMIN`, `admin@lab.test`) is made on the local
  stack and in the browser tests only, never by the seed of a hosted demo.
- **Nobody registers by themselves** (the owner, 2026-12-31): there is no registration
  page; an account begins with an invitation: the administrator's, or, for an employee
  or an accountant of a laboratory, its owner's.
  "Registracija" on the website and "Nemate račun?" on the login page open a message to
  the contact address (`lib/site.ts`, the one real address in the repository). The
  database still makes a waiting dentist of a login made at the Auth service directly,
  so "Čeka odobrenje" and the approving stay. Such a login belongs to no laboratory:
  the administrators are told and approve or reject it on `/admin`; an owner reads it
  and is told only while there is one laboratory.
- **Every account of a doctor comes from the system administrator** (the owner,
  2026-12-31: "dentists need to create their profiles… they can reach out and i can
  create profile for them and they can connect via code"; asked: "Only I create them";
  `20270129100000_dentist_accounts_by_admin.sql`). An owner invites the laboratory's
  own people and no dentist: `create_invitation` and `renew_invitation` answer an
  owner's dentist with `dentist_account_by_admin`, the owner's dialog offers
  "Zaposlenik" and "Računovodstvo" (`invitableRoles`; the administrator's has four,
  `adminInvitableRoles`), and the list of a clinic's doctors has no "Pozovi". A
  laboratory still writes a clinic's doctors down as records without a sign-in (a job
  names a doctor), deactivates the people of a clinic it keeps, and revokes an
  invitation it reads. The page of a kept clinic and "Korisnici" say where a doctor
  asks for an account (`dentists.accountHint`, `users.dentistsHint`: the website's
  "Registracija", the contact address). The administrator opens the clinic together
  with the invitation of its first person on "Ordinacije" (the owner, 2027-01-01: as a
  laboratory is opened; `create_clinic`, so there is never a clinic of the
  administrator's that nobody can enter), and invites a further doctor, or a doctor
  into a clinic a laboratory keeps, on "Korisnici" (there it can name a record the
  laboratory wrote down, "Doktor u evidenciji", so that there is one doctor and not
  two); the clinic then connects by code. **Never give an owner, or a dentist, a
  way to make a dentist's account**, and **nothing merges two records of one clinic**
  (the owner: "remove merging"): a laboratory's hand-made record and the clinic's own
  account stay two.
- **An invitation is e-mailed where e-mail is switched on** (the owner, 2027-01-01:
  "invitation link to be sent to their mail once i as admin input their information").
  `invitationLink` (`features/accounts/invitation-link.ts`) is the one place that
  hands an invitation over, for every action that makes or renews one: it sends the
  message when `emailReady()`, to the invited address alone, and says in `emailed`
  what happened (`sent`, `failed`, `off`). The link is still shown once in
  `InvitationLinkDialog`, which says which of the three it was. The message's text is
  fixed (`invitations.emailBody`: the link and the day it ends; never who invited, a
  laboratory, a clinic or a name). The address the link starts with comes from
  `siteOrigin()` (`lib/site-origin.ts`: `SITE_URL`, then Vercel's production domain,
  then the request's `Origin`), so on the hosted application no header of a request
  decides where a link in an e-mail leads: keep that order. A new kind of invitation
  goes through `invitationLink`, never through `sendEmail` by itself.
- **`/` is the public website** (`features/site`): one page in Croatian, prepared at
  build time, that reads no session and nothing from the database and sets no cookie.
  Keep it so. Every sentence on it is about something the application does today; a new
  claim is checked against the code first. Its texts are under `site.*` in
  `messages/hr.json`; its typeface is Figtree (`features/site/font.ts`, loaded by
  `next/font`, served from the application) and its colours are `site-*` and the
  brand's teal (`globals.css`). **What a laboratory gets is on the first screen** (the
  owner, 2026-12-31: "user needs to see advantages of this platform within 5s"): the
  title, the four advantages and "Registracija" are visible before any scrolling, on a
  phone too, and `site.spec.ts` fails when they are not. Below, each advantage is shown
  with a piece of the application drawn in its own words with invented values (the
  application's sentence for a history entry, its label for a button); such a piece is
  a `figure` whose caption says it is an example, and what cannot be pressed in it is
  text, never a `button`. Two pieces work (`RoleViews`: one job as each role reads it,
  kept in step with matrix 4.8; `ClosedFigures`: amounts closed until asked for). No
  picture, no numbered steps, no label above a heading, one moment of motion (the
  example opening in the wall). It is the one page a search engine may
  list (`app/robots.ts`). **`/ulaz`** is where a signed-in person is sent on to the home
  of their role: redirect there (`ENTRY_PATH`), never to `/`. The proxy sends a
  signed-in visitor from `/` to `/ulaz`.
- Each role has its own folder: `/vlasnik`, `/zaposlenik`, `/doktor`, `/racunovodstvo`,
  `/admin`.
  Navigation (`components/layout/nav-links.tsx`) lists only pages that work. The bar at the
  bottom of a phone holds four items at most: mark the rest `only: "side"` and reach them
  through a "Više" page (`only: "bottom"`, `covers: [...]`), as the owner's does. `covers`
  holds beginnings of addresses, and an `exact` item still counts them (the dentist's
  "Poslovi" is `/doktor` and covers `/doktor/poslovi`).
- **The employees have a calendar** (the owner, 2027-01-01: "add calendar to workers
  sidebar (all unfinished jobs)"): `/zaposlenik/kalendar`, every job in production by
  the day it is due, drawn by the grid the owner's calendar uses (`MonthCalendar`,
  `features/overview/components/month-calendar.tsx`) from
  `listProductionJobs({ kind: "due", from, to })`. Days only, nothing that counts time,
  and no finished job. **It belongs with "Svi poslovi"** (the owner, 2027-01-02:
  "calendar needs to be under All jobs not my jobs"): right under it in the side menu,
  and a link at the top of that page (`PageLink`, `components/layout/page-link.tsx`),
  which is the way to it on a phone, where the bar keeps "Svi poslovi" lit on the
  calendar (the item is listed twice, once per shape of the menu, and the bar's one
  `covers` the calendar). "Novi posao" (`only: "side"`) is in the menu of an employee
  who can create jobs and of nobody else, and on a phone is reached from "Moji
  poslovi".

- Pages that belong together share one item of the owner's navigation and a row of tabs
  above each of them (`components/layout/owner-sections.tsx`: `FinanceTabs` for
  "Financije" and "Računi", `CatalogueTabs` for "Vrste radova" and "Predlošci"; the
  owner's words of 2026-12-29). Each tab keeps its own address; the item lists the other
  tab's address in `covers`. A new group is a new function there, built on
  `SectionTabs`.

- **A partner laboratory** (the owner, 2026-12-30: another laboratory that orders work
  here) is a clinic with `clinics.kind = 'laboratory'` ("Vrsta" in the owner's form) and
  its people are dentists' accounts: no role, table, folder or function of its own, and
  never add one. `SessionUser.clinicKind` says which a dentist's clinic is. It chooses
  words and whether a form asks for a patient, and is never a right. Words: a text a
  laboratory's person reads, or the owner reads about a laboratory, goes through
  `tk(kind, "some.key")` (`lib/i18n`), which takes `partner.some.key` from
  `messages/hr.json` when there is one ("Laboratorij" for "Ordinacija", "Kontakt osoba"
  for "Doktor"). A new text with a word of a clinic or a doctor in it, on a dentist's
  page or in a part a dentist's page shows, gets a `partner` twin; a part that says such
  a thing takes a `kind` prop. The addresses stay under `/doktor`.
- **The demo's visitor** (`features/demo-viewer`; the partner laboratory's button "Demo")
  is an owner with `profiles.view_only`: it reads what an owner reads and every change
  of its requests is refused by the database (`public.before_request()`, which the Data
  API runs before every request, makes such a request read-only; the error's code is
  `25006`). `SessionUser.viewOnly` only chooses what is shown (the notice, no menu of
  roles). Never check it to allow or refuse a change in the application, and never give
  an owner's function or page a branch for it: the refusing has one place. The page
  `/demo` works only with `DEMO_VIEWER=on` (a database of invented data: whoever opens
  it reads everything) and the button is shown only with `DEMO_URL`. Such an account is
  made by `make_demo_viewer` (the server's key; the demo seed) and by nothing else.

**Security headers and error reports (Phase 10).**

- Every answer carries the headers of `lib/security/headers.ts`. The Content Security
  Policy allows the application's own address and the Supabase project, nothing else: a
  script, picture, font or request from any other address is refused by the browser. A new
  outside address is a line there, and a decision. There is no nonce (the pages are partly
  prerendered), and `eval` is forbidden. A hosted project takes uploads at a second
  address (`<project>.storage.supabase.co`): the policy gets it from
  `resumableUploadEndpoint`, the function `sendFile` asks, so the two cannot differ. The
  local stack has one address, so **no browser test can see a policy that refuses the
  hosted one**: an address the browser is to reach on a hosted project is added to the
  unit test `lib/security/headers.test.ts`.
- `zod` is imported from `@/lib/validation/zod`, never from `"zod"` (ESLint refuses
  it): that file switches off zod's use of `new Function`, which the policy reports.
- A route handler that answers a form POST with a redirect sends a relative `location`
  (`app/odjava/route.ts`): `form-action 'self'` refuses a form whose answer leads to
  another origin, and the server does not always know its own name.
- An error report (`instrumentation.ts`, `/api/greska`, `sendReport`) holds the page as
  a pattern, the kind of code, the error's class and its scrubbed message and stack
  (`lib/monitoring/scrub.ts`). Never the address that was asked for, a header, an id or a
  value. An error our code throws is a fixed English sentence with no data in it
  (`throw new Error("Could not read the invoices")`).
- `AreaError`, `app/error.tsx` and `app/global-error.tsx` report errors of the browser
  with `reportClientError`. A new error screen does the same.

**Forms and actions.**

- A Server Action returns a `FormState` (`lib/validation/form-state.ts`): one plain
  sentence, field errors, and the typed values so the form keeps them. Passwords are never
  sent back.
- Validate with Zod using the shared rules in `lib/validation/fields.ts`; their limits match
  the database constraints.
- Turn Supabase errors into text with `databaseErrorMessage` / `authErrorMessage`
  (`lib/supabase/errors.ts`). Database functions raise short codes (`email_taken`); add
  each new code to the map there.
- `FormDialog` for a form in a dialog, `ActionButton` for a one-click action (with an
  optional confirmation).
- Read a form's text with `text(formData, name)`: it stores a line break as one character
  (a browser sends two).
- A Zod rule that can fail on what a person did (nothing chosen in a list) has its own
  Croatian sentence. `z.union` and a bare `z.uuid()` answer in English ("Invalid UUID"):
  use `.refine(..., t("..."))` or pass `{ error: t("...") }`, and test the sentence.
- An action file exports only actions; its types live in `schemas.ts`. An action's return
  type is a named type (`FormState<CreatedJob>`), never an inline `{ ... }`: the guard
  test reads the signature.
- A list edited as a whole (the stages of a template or a job) is sent as JSON in one
  hidden field and read with `parseStageList` (`features/templates/stage-list.ts`). The
  material step of "Završi fazu" is sent the same way, in the field `materials`, and read
  with `readStageMaterials` and `checkStageMaterials`
  (`features/materials/stage-materials.ts`).
- The owner's list of jobs is driven by the address (`features/overview/filters.ts`):
  the search, the filters, the order and the page are query parameters in Croatian.
  Link to a list with `jobListPath(base, { due: "overdue" })`, never with a query string
  written by hand; a control that changes a filter pushes a new address and keeps no
  state. Lists, boards, the calendar and the dashboard show no money.
- **A job is called by its patient** (the owner, 2027-01-01: "worker in laboratory
  needs to see patient name, in UI wherever its JOB-XXXX change it to patient name (in
  dentist, worker, owner and free tier lab"). On the screens of the owner, the
  employees and the clinic a job's name is the patient's, with the number small beside
  it, so that two jobs of one patient differ, a number said on the phone is found, and
  a job without a name (a partner laboratory's, one whose data were deleted) is still
  called something. The parts: `JobTitle` (`features/jobs/components/job-title.tsx`)
  in a list and at the top of a job's page; `jobTitle(job)` for a sentence or a
  dialog's title (the texts' placeholder is still `{number}`); `jobNamed(job)`,
  "Ana Primjer (JOB-0027)", where one patient has several jobs in one list (money,
  obračuni, the lines under an invoice); `jobSpoken(job)`, "JOB-0027, Ana Primjer",
  after a repeated button for a screen reader. The first column of the owner's table
  is "Pacijent" and sorts by the name (`poredak=pacijent`). **The name is looked up
  when a page is shown and stored nowhere new**: a notification and a history entry
  still hold the number alone (`describeNotification(type, payload, jobName)`), and an
  invoice, its lines, its PDF, a purchase order and an e-mail never name a patient.
  **The accountant sees no patient**, and the retention screen keeps the number (it
  is what is typed to delete).
- **An employee reads the patient's NAME and nothing else of a patient**, through
  `job_patient_names(job ids, job numbers)` alone (`features/jobs/patient-names.ts`:
  `patientNamesOf`, `patientNamesByNumber`): for a job in production, and for one a
  stage of which that employee completed ("Moja aktivnost"). The function answers the
  owner for every job of the laboratory, a dentist for the clinic's own, and the
  accountant and the administrator with nothing. Employees still have no policy on
  `job_patient_data`: the reference and the description of the case stay the owner's
  and the clinic's. Never give that function another column.
- **A doctor's own list of jobs names the patient and the laboratory** (the owner,
  2027-01-01): the first line of `ClinicJobRow` is the patient and the laboratory with
  `|` between them and the job's number small beside, the badges are on the next line,
  then the work type and the two days (sent, expected). A partner laboratory's job
  without a patient begins with its number, and the laboratory is named on every row,
  also when the clinic has one. **The list has three tabs** (the owner, 2027-01-02:
  "add another column next to svi poslovi ordinacije and samo moji called finished
  jobs"): "Svi poslovi ordinacije" (`/doktor`), "Samo moji" (`?moji=1`) and "Završeni
  poslovi" (`?zavrseni=1`). A job is there once every part of it is on an invoice that
  stands or paid in full (`clinic_settled_jobs()`, which counts parts as the money
  does; a free laboratory's job, which is never paid here, once it is delivered), and
  **it is then on that tab alone** (asked: "Move it"); a job that waits for the doctor
  (a question, a prototype, ready to collect) stays under "Čeka vaš odgovor" on the
  other two as well. Nothing is stored about it: `ListedClinicJob.settled` is read
  with the list.
- **"Posao skraćeno"** (the owner, 2027-01-01) on the owner's page of a job saves a PDF
  of the boxes "Pregled" and "Pacijent" and nothing else: no stage, no instruction, no
  file, no money. It is drawn in the owner's browser from what the page shows
  (`JobSummaryButton`, `features/jobs/pdf/summary-layout.ts`) and is stored and sent
  nowhere. It holds the patient on purpose: it is the owner's own sheet. **The job's
  number is not on the sheet** (the owner, 2027-01-02: "i dont want to see JOB-002
  field on it"): its title is the patient (the kind of work for a job without one),
  under it the day it was made; the number is in the file's name alone.
- A financial figure is never part of a page as it loads (BUILD_PHASES 3.4). The section
  is closed every time, and its button calls an action that reads the figures
  (`MaterialCost` in `features/materials/components/job-materials.tsx`; "Prikaži iznose"
  on the owner's list of invoices). The accountant's list of invoices is the one place
  where amounts are on the page: it is that role's whole application.
- Money (prices, payments, balances, external costs: `features/finance`) is on a page
  only inside a section that loads closed. The section reads through
  `useFigures(load, failed, seconds)` (`features/finance/components/use-figures.ts`;
  the jobs and prices on "Novi obračun" and the jobs of an obračun come the same way):
  the figures come from an "open…" action when the button is pressed, and are dropped
  when the section is closed, when the page is hidden, and after `seconds` without a
  touch or a key (`DASHBOARD_CLOSE_SECONDS`, `SECTION_CLOSE_SECONDS`). A new financial
  screen uses the same hook and the parts in `features/finance/components/parts.tsx`.
- An amount in a form is split in cents (`features/finance/money.ts`: `toCents`,
  `spread`), never with floating-point euros. A payment's form sends a request key and
  its allocations as JSON in hidden fields.
- A list with filters keeps them in the address, in Croatian, and its controls push a new
  address: `features/overview/filters.ts` for jobs, `features/invoices/filters.ts`
  (`invoiceListPath`) for invoices. The month of "Zaposlenici" and the year of
  "Mjesečni rezultat" are in the address as well (`features/salaries/months.ts`:
  `salaryPath`, `resultPath`); a new month or year is a new, closed section. On
  "Računi" the obračuni are the open ones unless the address says `?obracuni=svi`
  (`features/statements/queries.ts`), and the clinic chosen among the filters of the
  invoices narrows the obračuni too.
- A form that shows many people's rows and saves them together sends only the rows
  that were touched (`salary-month.tsx`: an untouched field has no `name`), so a second
  window is not written over with what the first one read when it opened.

**Laboratories** (the owner, 2026-12-31: the platform is to hold many laboratories;
`20270123100000_laboratories.sql` is part 1 of 5, `20270124100000_laboratory_reads.sql`
part 2, `20270125100000_laboratory_numbers.sql` part 3,
`20270126100000_new_laboratories.sql` part 4 and `20270127100000_connections.sql`
part 5; `20270128100000_logo_upload_holder.sql` came out of the proof of separation).

- **A laboratory is made by the system administrator alone** (part 4):
  `create_laboratory` (the page "Laboratoriji", `features/laboratories`) adds the row
  and, in the same step, the invitation of its first owner, so there is never a
  laboratory that nobody can enter; `rename_laboratory` renames one. No other function
  and no right adds a row to `laboratories`, and `390` asks the catalogue for both.
  Never add another function, page or grant that does. A new laboratory holds its start
  rows (below) and nothing else: no clinic, no work type, nobody but the owner who
  accepts. Section E of the permission audit finds nothing since part 3, which is what
  made a second laboratory safe to make.
- Every table is one of two kinds, and `390_laboratories.test.sql` names both lists and
  fails for a table in neither. **A table of a laboratory's work** (46 of them: jobs,
  stages, files, materials, money, settings) has `laboratory_id uuid not null default
private.current_laboratory_id() references laboratories`, the trigger
  `laboratory_wall` (`private.laboratory_wall()`, before insert, update and delete),
  the restrictive policy `<table>_laboratory_wall`, and, when it hangs on another such
  table, `laboratory_from_parent` (before insert: it takes the parent's laboratory) and
  `laboratory_wall_links` (`private.laboratory_links('column', 'table', …)`, one pair
  per foreign key to another such table). A new table of this kind gets all of them in
  its own migration. **A shared table** (`profiles`, `clinics`, `dentists`,
  `invitations`, `logos`, `notifications`, `audit_log`, …) is named in that test's
  list.
- **Nothing names a laboratory**: whose a row is comes from the writer's account, or
  from the row it hangs on. Never add a parameter for a laboratory, and never write
  `laboratory_id` from the application. The three exceptions are the administrator's,
  who belongs to no laboratory: `create_invitation(p_laboratory_id)` for an owner, an
  employee or an accountant (refused from anybody else, and for a dentist:
  `laboratory_not_allowed`; an owner's invitation is for the owner's own laboratory
  and says nothing about it), `rename_laboratory` and `unlock_laboratory`. `390`
  names the three and fails for a fourth.
- **Never a second foreign key between two tables** (`(job_id, laboratory_id)` beside
  `job_id`): the Data API takes every foreign key for a way to join, two between the
  same tables make every such join ambiguous, and the browser tests then fail
  everywhere. A link that must stay inside a laboratory is a pair of
  `laboratory_wall_links`.
- A clinic is not a laboratory's: it is connected to it in `laboratory_clinics` (one row
  per pair, kept after they part), and can be connected to several. A job, a price, a
  payment, an obračun and an invoice name only a connected clinic (a foreign key).
  `private.connected_clinic(clinic)` asks whether a clinic is the asker's laboratory's
  or was; `private.working_with(clinic)` whether it is today;
  `private.clinic_laboratories()` gives the laboratories the asker's clinic works with
  today, `private.clinic_laboratories_ever()` also those it parted with.
- **A clinic and a laboratory find each other by code** (part 5; the owner, 2026-12-31;
  `features/connections`). Each has a code (`connection_codes`: eight characters out
  of 32 that cannot be mistaken for one another, shown as `ABCD-EFGH`); an owner reads
  the laboratory's on "Ordinacije", a doctor the clinic's on "Ordinacija"
  (`my_connection_code`), and either replaces it (`replace_connection_code`).
  `connect_by_code` connects the two at once, with no confirmation by the other side:
  an owner types a clinic's code, a doctor a laboratory's. A code that does not exist
  is an ANSWER (`code_not_found`), never an error, and is counted: five wrong ones an
  hour per account (`connection_attempts`). Nobody has a right to either table, and
  neither has a policy: never add one, and never a function that lists codes or says
  whose a code is before it connects. `end_connection(connection)` is either side's.
  **Whose side a call is on comes from the account**: none of the four takes a
  parameter for a laboratory or a clinic, and the three actions are shared by both
  roles (`requireAnyRole("owner", "dentist")`).
- **A clinic is KEPT by the laboratory that added it by hand, or STANDS ON ITS OWN**
  (`clinics.independent_since`): from its first connection by code, or from the start
  when the administrator adds it among several laboratories. A kept clinic has one
  laboratory, always (a second one frees it: the trigger `laboratory_clinics_frees`).
  The keeping laboratory adds and deactivates its doctors and says its kind
  and whether it is in use (`private.keeps_clinic`, in the policies of `clinics` and
  `dentists`); it gives none of them a sign-in, which is the administrator's in every
  clinic. **In a clinic that stands on its own no laboratory does any of that**
  (`clinic_independent`; only the administrator closes its accounts, and the open
  invitations a laboratory made into it, from the time when laboratories invited
  doctors, are revoked when it becomes independent):
  an account of a clinic reads the clinic's jobs at every laboratory, so no single
  laboratory may hand one out. Whether a clinic is kept is a fact of ITS OWN row,
  never "how many laboratories it has": a rule that looked at other laboratories'
  connections would make one laboratory's answers depend on another's rows, and
  section E fails for that.
- **A clinic's details are its own once somebody of it has an account** (name, address,
  OIB, e-mail, phone: `update_my_clinic`, the dentist's "Uredi podatke"; the clinic
  comes from the account). Until then they are the keeping laboratory's. A laboratory
  that changes them afterwards gets `clinic_edits_itself` (the trigger
  `clinics_details`); the owner's form then holds the kind alone
  (`setClinicKindAction`, "Promijeni vrstu"). The owner's pages decide what to show
  from `ClinicDetail.connection`, `standsAlone` and `hasAccount`
  (`app/vlasnik/ordinacije/[id]/page.tsx`); the database decides again.
- **Parting ends what is new and keeps what is there.** No new job
  (`clinic_not_connected`) and no new inquiry (the work types of a laboratory the
  clinic left are "not found"); the jobs, obračuni, invoices and payments the two have
  stay readable, payable and invoiceable, and the clinic keeps reading the names of
  that laboratory and of its work types. They come back by code, into the same row. A
  laboratory does not part with a clinic nobody signs in to
  (`clinic_without_account`): its code is read by its own people alone, so it could
  never come back; such a clinic is deactivated instead. A list that offers clinics
  for something NEW (a job, an invitation) holds those the laboratory works with
  today (`getJobFormOptions`, `listClinicOptions("kept")`); a filter over what exists
  holds all of them.
- **What a laboratory shows a clinic is the pair's** (`laboratory_clinics.shares_invoices`,
  `private.shares_invoices(laboratory, clinic)`): there is no such column on `clinics`
  any more. A new switch between a laboratory and a clinic is a column of the pair.
- **One sign-in of a clinic reads its jobs at every laboratory** (the owner's answer 4).
  Each laboratory numbers its jobs, obračuni and invoices by itself, so two of a
  clinic's jobs can carry the same number: a clinic's job page always names the
  laboratory, and its lists do when the clinic has or had more than one
  (`ClinicDetail.laboratoryCount`; `clinic_invoices`, `clinic_statements` and
  `clinic_debt` return `laboratory_name`). Whatever a dentist's page lists across
  laboratories carries the laboratory's name. An inquiry goes to the laboratory of its
  work type: "Novi upit" has a list "Laboratorij" when the clinic works with several,
  which only narrows the work types and is not sent; `update_inquiry` refuses a work
  type of another laboratory.
- **While there is one laboratory, whatever names none belongs to it**
  (`private.only_laboratory()`): an account the server makes an owner
  (`bootstrap_owner`, `make_demo_viewer`), a clinic the administrator adds, an account
  that waits for approval. With two, such a write is refused (`laboratory_required`)
  or the thing is nobody's: a clinic the administrator adds works with no laboratory
  ("Bez laboratorija" on the administrator's list, until its doctor types a
  laboratory's code), and
  a login nobody invited is the administrators' alone to read, approve or reject
  ("Čekaju odobrenje" on `/admin`; they are told by `private.notify_admins`). Do not
  add another use of `only_laboratory()`: each one is a place that a later part must
  replace with a real answer. Part 3 did so for a dentist's inquiry (it goes to the
  laboratory of its work type), part 4 for an invitation (one that makes a
  laboratory's person always carries its laboratory:
  `invitations_laboratory_by_role`), part 5 for a new clinic (the one place left is
  `private.new_clinic_laboratory()`).
- **A function reads through the views** (part 2). Each of the 46 tables, and
  `clinics`, `dentists`, `profiles`, `invitations` and `logos`, has a view of the same
  name in the schema `private`. A view of a laboratory's table holds, for a laboratory's
  person, that laboratory's rows; for a dentist, the rows of the laboratories the clinic
  works with or did (which of them are the clinic's is still the function's question);
  for the server's own work, with nobody signed in, every row; for anybody else,
  nothing. A function that runs with its owner's rights (`security definer`) reads,
  updates and deletes `private.jobs`, never `public.jobs`. It inserts into
  `public.jobs`, where the wall gives the row its laboratory, and its variables keep
  the table's type (`v_job public.jobs`). So another laboratory's job is "not found" in
  the function's own words, and a list holds the own rows; the wall is still under it.
  A function that runs with its caller's rights (`external_conversations`,
  `invoice_clinics`, the server's `get_invitation` and `redeem_invitation`) keeps
  reading the tables: its caller has no right to a view. `390_laboratories` fails for a
  function that reads a table past the views unless it is named there with its reason
  (it asks who the caller is; it is the wall's own; it decides who is told).
- A row of a view handed whole to a helper that takes a row of the table is written
  `row(j.*)::public.jobs` (`retention_jobs`, `allocate_credit`): the two have the same
  columns and different names.
- A migration that adds a column to one of those tables ends with
  `select private.make_laboratory_view('<table>');`: a view keeps the columns it was
  made with, and `390` compares them. A new table of a laboratory's work calls it too.
- **"The owners" are the owners of one laboratory**: `private.notify_owners` tells those
  of the laboratory of whoever acts, `notify_owners_about_job` those of the job's.
  `notify_every_owner` is for what is the whole platform's (a backup that failed) and
  for nothing else.
- **Whatever writes the audit log says whose laboratory the entry is**: the trigger
  takes the row's own or the actor's, `record_export` the owner's. `390` fails for a
  writer that does not (part 4 found `record_export` naming none: with a second
  laboratory no owner would have read the trace of an export). An entry of no
  laboratory (an administrator's or a dentist's change of a shared row) is read by an
  owner only while there is one laboratory.
- **What must not repeat, must not repeat within a laboratory** (part 3). A rule of
  "only one" on a table of a laboratory's work (a unique constraint or index) starts
  with `laboratory_id`, or holds a column that points at a row of the laboratory (the
  stages of a job): a name (work type, template, material, quick note, saved address),
  a number (job, obračun, invoice) and a request key are taken within a laboratory,
  never in the whole platform. `390` fails for a rule that does neither unless it is
  named there with its reason. A function looks for its request key through the view,
  so a key that were unique in the whole table would be "not there" for a second
  laboratory and then could not be written.
- **A series of numbers is a laboratory's** (`counters.laboratory_id`,
  `private.next_counter(key, laboratory)`), and the function that takes a number says
  whose: the owner's laboratory for a job, an obračun and an invoice; for a dentist's
  inquiry the laboratory of its work type (`submit_inquiry` takes it from a work type
  of a laboratory the clinic works with today, and that is where the inquiry goes);
  nobody's for a clinic's own purchase orders (the key starts with `order_` and holds
  the clinic). Nobody has a right to `counters`, and it is not behind the wall: a new
  function that starts or takes a number names the laboratory from the caller's
  account or from the row it numbers, never from a parameter.
- **Settings are a laboratory's**: `settings`, `invoice_settings` and
  `retention_settings` hold a row per laboratory, and `private.setting_int` reads the
  caller's laboratory's. Somebody of no laboratory (a dentist, the administrator, the
  server) gets the value every laboratory starts with. That is right only while no
  screen changes the two settings they ask for (`max_file_size_mb`,
  `invitation_valid_days`): before one of them gets a screen, its function says whose
  setting it reads.
- **A laboratory starts with rows of its own** (the trigger `laboratories_start`,
  `private.start_laboratory()`): its series of job numbers, an empty row of details for
  invoices, a row per retention category. Whatever every laboratory must have from its
  first day is added there, in a new migration that also gives it to the laboratories
  there are.
- **Section E of `900_permission_audit`** makes a second laboratory and calls every
  function as its owner, employee, accountant and a dentist of a clinic of its own, with
  the ids of the first laboratory's rows, in two worlds: as things are, and with the
  first laboratory's data taken away. The two answers, and whatever the call wrote into
  the shared tables, must be the same (a write refused at the wall is allowed). A new
  function is covered by itself. A new parameter that names a row needs a line in
  `tests.candidates`, and the audit fails until it has one. The last assertion expects
  no function whose answers differ, and since part 3 there is none: never give it a
  list of exceptions to make the audit pass.
- **Section E also tries the stored files, both ways.** Reading: the second
  laboratory's people see no object of the first in any bucket. Writing
  (`tests.stored_writes`): the first laboratory gets a pending upload of each kind and
  two files past their retention period, and each upload names as its uploader first
  the first laboratory's owner (the control: it must get through) and then each of the
  second laboratory's people, written by hand as a function would leave it that forgot
  whose the job is. None of them may send the bytes, replace or remove anything. **A new
  kind of upload is added there**, and its `can_upload_…` function asks two things:
  that the pending record names the caller, and that the record is one the caller
  could hold. For a table of a laboratory's work the view answers the second; for a
  shared table the function says it itself (`can_upload_logo`: the laboratory's logo
  for its owner, the own clinic's for a dentist).
- What a migration fills in is kept out of the audit log (disable the table's audit
  trigger around the UPDATE, or add the column with a constant default): the log says
  who did what.
- A migration is rehearsed on a database that already holds rows before it is applied
  to the hosted project: the test database starts empty, so an UPDATE in a migration
  touches nothing there. Apply every migration but the new one, fill the tables (the
  fixtures of `900_permission_audit` up to "The audit itself", committed), then apply
  the new one. A migration that changes who reads what is also rehearsed on the hosted
  state itself (PROGRESS, "Step 5"): the tree that is on GitHub exported to a folder,
  its own stack and demo, then the newer migrations, and each person's count of
  readable rows per table compared before and after.
- The types can be generated without Docker: start the throwaway database
  (`startLocalDatabase` in `scripts/db/local-database.mjs`) and run
  `npx supabase gen types typescript --remote=<its address> --schema public`. The
  output differs from the hosted project's in places a migration does not touch, so
  generate before and after the migration and apply only the difference to
  `lib/supabase/database.types.ts`.
- **The local stack and the browser tests hold two laboratories**
  (`DEMO_SECOND_LABORATORY` in `scripts/lite/config.mjs`: "Laboratorij Drugi" with the
  owner `vlasnik2@lab.test`, made at the start by the invented administrator through
  `create_laboratory`). The first one is `DEMO_LABORATORY` ("Zubotehnički laboratorij
  Demo"), named by the same administrator: a database made from nothing gets its
  laboratory from the migration as "Laboratorij", a hosted one that already had
  invoices gets it named as they name it. It is empty and shared: a test never changes it or signs its
  owner out, and makes a laboratory of its own (`uniqueName`) when it needs one to
  change. So every browser test runs in the world of many laboratories, where nothing
  "belongs to the one laboratory": whatever works only with one fails there first (an
  owner approving a login nobody invited; the trace of an export). A hosted demo keeps
  one laboratory: `scripts/demo/reset.mjs` passes neither the invented administrator
  nor the second laboratory.

**Tiers** (the owner, 2027-01-01: "partner lab is essentialy free tier of this
platform"; `20270201100000_laboratory_tiers.sql`, step 1 of 3; `lib/auth/tiers.ts`,
`features/tiers`).

- **A laboratory is `full` or `free`** (`laboratories.tier`). A free one is a partner
  laboratory that RECEIVES work: its person is an owner, and it has clinics (by code or
  added by hand), work types, inquiries, jobs, files, the patient, the conversation
  with the clinic, delivery and the archive. It has **no** employees, accountant,
  templates, stages, materials, price list, payments, obračuni, invoices, e-mailed
  invoices or salaries. Only the administrator says which a laboratory is
  (`create_laboratory(…, p_tier)`) and only the administrator changes it, one way:
  `unlock_laboratory` makes a free one full, its jobs and its owner stay (the owner:
  "jobs stay and person becomes owner"), and nothing makes a full one free.
- **The database refuses, in one place per table: the trigger `tier_wall`**
  (`private.full_tier_only()`, the error `full_tier_required`) on the table every paid
  part begins with: `materials`, `clinic_prices`, `payments`, `external_costs`,
  `statements`, `invoices`, `invoice_email_addresses`, `salary_records`,
  `declarations`, `invoice_settings` (its update), `production_templates` and
  `template_stages`.
  `invitations_tier` refuses an employee and an accountant, and
  `private.one_step_when_free()` a second stage of a job. **A new paid table gets a
  `tier_wall`** in its own migration, and a line in `410_tiers`. Never check the tier
  in a function to allow or refuse what a trigger already decides, and never give a
  paid function a branch for the free tier.
- **A job of a free laboratory has one step**, copied from the one template the
  laboratory starts with (`private.start_laboratory()`: "Izrada"; nobody of the
  laboratory can change it). So everything a job is (history, delivery, archive,
  corrections, what the clinic reads) works as in every laboratory, and **the four
  statuses are never stored**: `simpleStatusOf` (`features/tiers/status.ts`) reads
  them from what the database has (accepted: the job is started and its step waits;
  in work: its owner took the step; finished: the job is done; delivered: the delivery
  record). Never add a column or a table for them.
- **A price is typed every time** (the owner: "price (that needs to be filled every
  time so no preset cjenik)"): `create_simple_job` and `accept_simple_inquiry` are
  `create_job` and `accept_inquiry` with the laboratory's one template and a required
  price (`price_required`), and `start_work` takes the one step for the owner. The
  three answer a full laboratory's owner with `free_tier_only`. The owner's actions
  (`createJobAction`, `acceptInquiryAction`) choose the function by
  `SessionUser.laboratoryTier`; "Završi rad" is the ordinary `complete_stage` with no
  material and a fixed note.
- **A free laboratory records no payment** (the owner: "dont give them ability to
  upisi uplatu, we want to push them into becoming paying customer"). So nothing of it
  is ever "owed": the clinic reads the price beside the job (`clinic_job_price`, which
  answers for a free laboratory's job alone) and `clinic_debt()` leaves a free
  laboratory's jobs out. The owner's job page shows the price and "Promijeni cijenu"
  behind the usual button, and nothing else of money (`JobFinance simple`).
- **The owner of a free laboratory has the menu of a full one, with a lock on what
  the free tier lacks** (the owner: "add same sidebar as paying laboratory but put a
  lock symbol on it so they cannot press that button"). A locked item is TEXT with a
  lock and the words "zaključano, dio punog paketa" for a screen reader: never a link
  and never a button (`NavItem.locked`, `SectionTab.locked`, `LockedPageCard`, the
  tab "Faze" of `JobsTabs`). The first page leaves out the two cards that count stages
  and employees.
  Which pages are locked is `FULL_TIER_AREAS` (`lib/auth/tiers.ts`), and **every page
  under one of them calls `requireFullTier(…)` with what its role check returns**: a
  typed address leads a free laboratory's owner to `/vlasnik/paket`, which says what
  the full tier adds and how to ask for it (a message to the contact address).
  `lib/auth/guards.test.ts` compares the list with the pages both ways. A new page of
  a paid part goes under an area of the list, or the list gets a line.
- **`SessionUser.laboratoryTier` chooses what is shown and which function is
  called, and is never a right**: the database decides. A part of the owner's screens
  that differs on the free tier takes a `simple` prop (`NewJobForm`, `InquiryDecision`,
  `JobFinance`, `JobRows`, `DeliveryCard`, `ReturnCorrectionButton`), and its words
  are under `simpleWork.*` and `tier.*` in `messages/hr.json`: they speak of "rad"
  and "naručitelj", never of stages, templates or employees.
- **The demo on this computer has a free laboratory** (`DEMO_FREE_LABORATORY` in
  `scripts/lite/config.mjs`: "Laboratorij Besplatni", `besplatni@lab.test`, with a
  clinic, a doctor and three jobs), opened by the invented administrator in
  `scripts/demo/seed.mjs` (`openLaboratory` in `scripts/lib/accounts.mjs`). So
  `npm run local` shows the tier. The browser tests do not get it, and a hosted demo
  never does: it has no invented administrator.
- **Steps 2 and 3 are not built** (PROGRESS, "The free tier"): ordering from other
  laboratories with the same login, and the administrator's clinic form without the
  kind "Partnerski laboratorij". Until then a partner laboratory that only ORDERS is
  still a clinic marked as a laboratory (above), and the two are different things with
  one name: the free tier is a row of `laboratories`.

**Database.**

- Every UPDATE and DELETE has a WHERE clause, also on a table of one row
  (`where s.singleton`): the hosted project runs pg-safeupdate and refuses one without,
  the local stack does not. `lib/supabase/safe-update.test.ts` checks the migrations.
- Helper functions live in the `private` schema (not reachable through the API). Functions
  in `public` that only the server may call are granted to `service_role` alone.
- Every table: `revoke all` from `public`, `anon`, `authenticated`, then grant exactly what
  is needed (column by column for updates). Policies are written `to authenticated`.
- Audited tables get the `private.audit_row_change` trigger; a function names its action
  with `private.set_audit_action('dentist.approved')`. `audit_log` is append-only.
- `lib/supabase/database.types.ts` is generated, never edited by hand. After each
  migration is applied, regenerate it: `npm run db:types:remote` (the linked hosted
  project) or `npm run db:types` (local Supabase, needs Docker).
- An optional parameter of a database function has `default null`; the app leaves an empty
  value out (`value ?? undefined`) instead of sending null.
- Row Level Security hides rows, not columns. What one role may read and another may not
  goes in its own table: `job_patient_data` (owner and the clinic's dentists; an
  employee gets the name alone, from `job_patient_names`),
  `job_lab_instructions` (owner and employees). Never add such a column to `jobs`.
- **The owner works as well** (the owner, 2027-01-01: "in most laboratories owners
  work as well"; `20270205100000_owner_takes_stage.sql`): `take_stage` is the
  employees' and the owner's, and `reassign_stage` takes the owner's own id, so the
  owner's page of a job has "Preuzmi" on a free production stage and names the owner
  first in "Dodijeli". Nobody is notified of their own doing. The owner completed any
  stage before (`OwnerCompleteStageButton`). A free laboratory keeps `start_work`.
- A stage changes hands and state only through `take_stage`, `take_over_stage`,
  `complete_stage` (employee who has it, or the owner) and `reassign_stage` (owner). Each
  writes the job's history, a row of `stage_assignments` (append-only: who, from whom, to
  whom, why) and the notification. `complete_stage` takes a request key made by the form:
  the same key twice completes once, and takes material from stock once.
- A quantity of material changes only through `receive_material`, `complete_stage` (its
  `p_materials` list), `add_stage_material`, `adjust_stock` and
  `reverse_inventory_transaction`. Each writes a row of `inventory_transactions`
  (append-only) in the same step, so a LOT's `remaining_qty` is always the sum of its
  rows. Nobody, the owner included, writes a quantity directly. A wrong entry is taken back
  with a reversal and stays in the history; nothing is edited or deleted.
- `complete_stage` must be told what was used: `p_materials` is a list of
  `{"lot_id", "quantity"}`, an empty list means "Nije korišten materijal", and no list at
  all is refused. A row that fails undoes the whole request; the error's `details` (JSON:
  material, LOT, what is left, unit) become the sentence in `lib/supabase/errors.ts`.
- Cost and supplier live in `lot_costs` and `material_purchases`, which only the owner
  reads (D2). `materials`, `material_lots` and `inventory_transactions` hold no price:
  never add one there. What a job's materials cost comes from `job_material_costs()`,
  which says whether the cost is complete (D24: a LOT without a price is never zero).
- An employee cannot read `profiles`, `clinics` or `dentists`. Names come from
  `production_staff()` and `job_names()`; read them through `features/production/queries.ts`
  (`listStaff`), never by joining those tables in an employee's query.
- **An employee the owner trusts creates jobs** (the owner, 2027-01-01: "so that senior
  worker can create jobs when owner is not around";
  `20270204100000_employee_creates_jobs.sql`): `profiles.can_create_jobs`, true for
  employees only. It comes with the invitation (the checkbox "Može kreirati poslove"
  in the owner's dialog, shown for "Zaposlenik"; `create_invitation(…,
p_can_create_jobs)`, copied by `redeem_invitation`) or from the owner's switch on
  "Korisnici" (`set_job_creation`, the owner's alone). `private.can_create_jobs()`
  decides in `create_job`; `job_form_options()` gives the form's lists (clinics with
  their doctors, work types, templates) to whoever may create a job, because an
  employee reads no `clinics` and no `dentists`. The page is
  `/zaposlenik/novi-posao`, the owner's own form (`NewJobForm home="employee"`), and
  does not exist for any other employee. `SessionUser.canCreateJobs` chooses what is
  shown; the database decides. Such an employee creates and changes nothing else of
  the owner's: no `update_job`, no inquiry, no price, no clinic.
- A job is created and changed only by `create_job`, `update_job` and `save_job_stages`,
  and an inquiry by `submit_inquiry`, `update_inquiry`, `answer_inquiry_info` (dentist)
  and `accept_inquiry`, `reject_inquiry`, `request_inquiry_info` (owner). Each writes to
  `job_events`; an entry names what changed, never the values.
- **A job has one or several kinds of work** (the owner, 2027-01-02: "1 patient can
  need multiple vrsta radova … all that items should be on 1 job";
  `20270207100000_job_work_types.sql`, `features/work-types/job-kinds.ts`). They are
  the rows of `job_work_types` (the kind, its place in the list, a quantity from 1 to
  999; a kind is on a job once), read by whoever reads the job and written by nobody
  directly. `create_job`, `create_simple_job`, `update_job`, `submit_inquiry` and
  `update_inquiry` take the list as `p_work_types` (`[{"work_type_id", "quantity"}]`,
  one to twenty) beside `p_work_type_id`, which stays and is the list's first entry;
  a call without a list makes a job of that one kind, once. `jobs.work_type_id` is
  always the first kind, and every job has its row (the trigger
  `jobs_first_work_type`). A kind that is new on a job is one its laboratory offers
  today. A form sends the list as JSON in one hidden field (`WorkTypesField`,
  `KINDS_FIELD`, `jobKindsField`: a row with nothing chosen is no row; a kind chosen
  twice is refused with "raise its quantity"), and the form keeps the rows in state.
  **Whatever names a job's kind names all of them**: `private.job_work_label(job)` in
  a function ("Implantat, Keramička krunica × 3"), and in a query
  `workLabel(kindsOf(row.kinds))` over `kinds:job_work_types(work_type_id, position,
quantity, work_type:work_types(name))`, written out in the select (the types are
  inferred from the literal text). Never join `jobs.work_type_id` to `work_types` for
  a name any more. A job of one kind looks and is filled in as it always was.
- **The price of a job with several kinds is still one amount** (asked: "Sum, one
  amount"). From the clinic's list it is each kind's price times its quantity, added
  up; a kind the list does not price leaves the whole job without a price (D24). How
  the price splits is `job_financials.price_lines` (`[{"work_type_id", "amount"}]`),
  the owner's alone like the rest of that table: **never put an amount on
  `job_work_types`**, which employees and doctors read. The owner's "Promijeni cijenu"
  has a field per kind on such a job (`job_price_lines` reads them with the list's
  amounts beside, `set_job_price_lines` saves them and makes the price their sum);
  `set_job_price` with a new figure forgets the split, and a free laboratory types one
  price as before. The split counts only while it names exactly the job's kinds and
  adds up to the price (`private.price_lines_of`): after a kind is added or taken off
  the price stands and is one amount again, until the owner types the amounts.
- **Money is counted by PART of a job** (the owner, 2027-01-02: "obracun o-3 should
  have 3 lines for vrste radova … dentist says okay create invoice for allon4 and
  allon5 but allon6 i will pay in cash"; `20270208100000_money_by_kind.sql`). A job
  whose price is known kind by kind has a part per kind; every other job (one kind, or
  one figure typed for all) has one part, the job. **Nothing is stored about a part**:
  `private.job_parts(jobs)` works them out (amount, paid, the invoice that covers it),
  and `private.statement_lines` is the obračun's view of them. Two facts are stored,
  each where it already belonged: `payment_allocations.work_type_id` (the kind an
  amount pays; nothing there pays the job as a whole, and on a job with parts such an
  amount counts towards its kinds in the order of the list), and the kinds an
  invoice's row of a job prints (`invoice_items.lines`; `private.item_covers(lines,
kind)`: a row without lines covers the job). So a job can be on several invoices
  that stand, each with other kinds: there is no rule "one invoice per job" in the
  table any more, `create_invoice` keeps "one invoice per part". In the application a
  part is known by `partKey(jobId, workTypeId)` (`features/finance/money.ts`:
  `OpenJob.key`, `StatementJob.key`); the payment form's shares keep the field name
  `jobId` and hold the key, and `sharesJson` sends `workTypeId` where the share is a
  kind's. `coversKind` (`features/invoices/schemas.ts`) is `item_covers` for the one
  place the application asks it (which open parts an invoice's "Upiši uplatu"
  offers). A kind's amount cannot go below what was paid of that kind
  (`price_below_paid`), and **the kinds of a job on an invoice that stands cannot
  change** (`job_kinds_invoiced`): cancel the invoice first. A new list that shows
  money of jobs shows parts, never a job's kinds in one line with one amount.
- **A stage is done for a kind, or for the whole job** (the owner: "worker … needs to
  be able to select vrsta rada hes working on … and then those materials should be on
  izjava next to allon4"): `job_stages.work_type_id`, written by
  `complete_stage(…, p_work_type_id)`; nothing there means the whole job. On a job
  with several kinds "Završi fazu" asks, above the materials, and does not go on
  without an answer (`CompletionFields` with `kinds`; the choice "Sve vrste radova" is
  `STAGE_FOR_ALL` and sends no kind); on a job of one kind the form asks nothing.
  "Preuzmi" stays one press. A kind a stage was done for cannot be taken off the job
  (`work_type_used_on_stage`).
- **Every job of a clinic has a patient; a job of a partner laboratory need not**
  (the owner, 2026-12-30: "optional but it will be extremely rare that they insert
  patient"). The form's schema is chosen by the clinic's kind (`partnerInquirySchema`,
  `createPartnerJobSchema`), and `private.require_patient` decides. For an obračun every
  job of a laboratory counts as the same "patient" (`private.job_patient_key` gives
  `lab`), so any jobs of one contact person go together.
- **Every job has a patient** (the owner's decision of 2026-12-30: "job ALWAYS has a
  patient and make that field mandatory"). The name is required in the forms
  (`patientNameField` in `lib/validation/fields.ts`) and by the database: the trigger
  `job_patient_data_require_patient` raises `patient_required` for a job or an inquiry
  without one, and for a name taken off later. Only the retention functions empty it. A
  test, a pgTAP file or the demo gives every job an invented name (`TEST_PATIENT` in
  `tests/e2e/support/jobs.ts`).
- An inquiry is a row of `jobs` with status `inquiry` and no stages. Employees cannot read
  it until it is accepted. What the laboratory and the clinic say to each other about it
  (a question, an answer, the reason of a rejection) is in `job_inquiry_messages`, which
  only the owner and the clinic's dentists read.
- Whatever a dentist creates takes its clinic and its dentist from the account
  (`private.current_dentist_id()`). A function a dentist calls has no parameter for either.
- A dentist reads the history of a job only through `job_history_for_dentist()`: the
  entries marked for dentists, with nobody of the laboratory named (D5). Dentists have no
  policy on `job_events`.
- The two conversations of a job are two tables with two functions, two actions and two
  forms: `external_comments` / `send_external_comment` (owner and the clinic's dentists)
  and `internal_comments` / `send_internal_comment` (owner and employees). Nothing takes
  a parameter that chooses the conversation: never add one, and never one box with a
  switch (BUILD_PHASES Phase 7). On the owner's card they differ in colour, icon, badge
  and button ("Pošalji doktoru", "Pošalji zaposlenicima"). What a person has read is
  `comment_reads` (the last message number per person, job and conversation), marked
  from the browser once the page is shown (`MarkExternalRead`), never while rendering.
- A notification and a history entry say that something happened and on which job. They
  never hold the text of a message, a correction, an explanation or an instruction.
- A prototype and a correction change only through `mark_prototype_ready`,
  `approve_prototype`, `request_correction` and `resolve_correction`. A dentist's
  function call has no source; the owner entering a dentist's decision must give one
  (`phone`, `email`, `in_person`: D15), through an action of its own.
- A job has the status `correction` exactly while one of its requests is `open`, and its
  active stage is `paused` exactly then (`job_stages.paused_from` remembers what it was,
  `jobs.correction_from` what the job returns to). A finished stage is never reopened: a
  return to an earlier stage makes new rows with `round + 1` and marks the unfinished old
  ones `superseded`. The stages a job can return to come from `planStagesOf`
  (`features/corrections/plan.ts`).
- What the dentist wrote is in `correction_requests` (owner and the clinic). What the
  owner tells the employees is in `correction_instructions` (owner and employees). Never
  put the instruction on the request: dentists read that table (D3).
- An approval stage has no `completed_by`: `prototype_reviews` says who approved.
- A delivery changes only through `set_delivery_status` and `mark_delivered`, and the
  archive through `archive_job` and `restore_job` (owner only). The delivery record
  follows the job by a trigger (`private.follow_job_change`): "completed" when the last
  stage is done, a new record when a finished job goes back to production (the old one
  stays, `is_current = false`). Never write `deliveries` directly. "Delivered" is where
  the delivery stands, never a status of the job (D10): a delivered job is `done`.
- Everything the owner lists (the table, both boards, the calendar, the search, the
  archive) comes from `owner_jobs()`, and the dashboard from `owner_dashboard()`. A new
  filter or order is a parameter of `owner_jobs` (its ORDER BY is chosen from a fixed
  list, never built from what was sent). Neither returns a price; `owner_jobs` returns
  the patient's name (what the job is called) and nothing else of a patient.
- The search folds letters with `private.fold` (no extension: the local stack has none
  and every Supabase project would need it switched on). Stages are grouped by
  `private.stage_key` (D22).
- An invoice (D27) is a PDF the owner uploads with its data: `start_invoice`, the bytes,
  `finish_invoice`; `update_invoice` corrects the number, dates, amount and note. It is
  never deleted and its PDF is never replaced. The owner reads all, the accountant reads
  finished ones and writes nothing, employees and dentists read none. It keeps the
  clinic's name as text, so the accountant needs no right to `clinics`; the list of
  clinics for the filter is `invoice_clinics()`.
- **An "obračun"** (`statements`, `statement_jobs`; the owner's decisions of 2026-12-30)
  is the jobs of one patient with one dentist, put together before they are invoiced or
  paid. It is a number (`O-1/2027`, `private.next_statement_number`) and a list of jobs,
  on screen only: no PDF, no amount stored, nothing fiscal. It changes only through
  `create_statement` (a request key: twice makes one), `add_statement_jobs`,
  `remove_statement_job` and `cancel_statement`, and is read through
  `statement_candidates`, `owner_statements`, `statement_detail` (owner) and
  `clinic_statements` (the dentists of its clinic, always). **The accountant and the
  employees read nothing of it**; dentists have no policy on either table. A job goes on
  one while it is in production or finished, with a price, not paid in full, and is on
  one obračun at a time. A job on an invoice that stands or with a payment cannot be
  taken off, and an obračun with either cannot be cancelled; a cancelled one keeps its
  number. Whether it is "Zatvoren" is never stored: it is closed when every job of it is
  on an invoice that stands or paid in full. Never call it an invoice ("račun") on
  screen. The owner's list names the patient (the owner looks for "the obračun with
  Ivan"); amounts come only when a row or one of its forms is opened. Each job under an
  obračun and under "Poslovi na računu" says how far it is (the owner, 2027-01-01:
  `JobPhaseBadge`, `jobPhaseName` in `features/jobs/labels.ts`: "Završeno",
  "Korekcija", or "U izradi: Modelacija" with `jobs.current_stage_name`), on the owner's
  lists only: a clinic is not told the laboratory's stages there.
- An invoice made from jobs (Phase 12, `source = 'created'`) comes from `create_invoice`
  alone, **and only from an obračun** (`invoices.statement_id`): some or all of its
  lines (a job, or a kind of a job priced kind by kind: "Money is counted by PART",
  above) that are priced, on no invoice that stands and with nothing paid yet,
  **finished or still in production** (the owner, 2027-01-01: "allow R1 for jobs in
  production"; `20270130100000_invoice_jobs_in_production.sql`). A line something was
  paid of gets no invoice, and the day of delivery an invoice names is never in the
  future. Several invoices can come from one obračun. "Izradi R1" sends the lines that
  were ticked as `p_parts` (`[{"job_id", "work_type_id"}]`, in the hidden field
  `parts`, read by `readInvoiceParts`) beside `p_job_ids`, which stays and is the jobs
  those lines are of; a call without `p_parts` takes every line of the named jobs that
  can still go on an invoice. A line that is not there any more (the price was typed
  as one figure meanwhile) is refused with `invoice_parts_changed`. It is always `r1`. The
  database gives it its number (`private.next_invoice_number`, the shape from
  `invoice_settings.number_format`), today's date, and copies of the laboratory's and
  the clinic's details as of that day; its lines are `invoice_items` (work type, job
  number, dentist: never a patient). On the PDF a line says the work type alone (the
  owner, 2027-01-01: "only vrsta radova"); a purchase order a clinic made from an
  invoice (before 2027-01-02) still says the work type, the job's number and the
  doctor. **A job with several kinds is printed as
  a line per kind** (the owner, 2027-01-02: "One line per kind") while its price is
  known kind by kind, and as one line naming all its kinds otherwise:
  `invoice_items` still holds one row per job and invoice (its description names the
  kinds of the job that this invoice covers, its amount is their sum: the whole job
  where the invoice has all of it), and the row's `lines` is what is printed and
  which kinds each printed line is about (`private.invoice_lines_of(job, kinds)`);
  `invoice_document` hands the printed lines over as `items`, so the PDF code knows
  nothing of kinds. **A purchase order made from an invoice has the same lines** (the
  owner, 2027-01-02: "narudzbenica needs to have line per item"):
  `clinic_order_document` hands over the invoice's printed lines, each with its job's
  number and doctor, so such an order and its invoice always say the same; whatever
  changes what an invoice prints changes both functions. On an invoice that stands neither the price nor how it splits
  changes (`job_invoiced`). **Nothing is fiscalised or sent anywhere** (the
  owner's decision of 2026-12-28), and no VAT is calculated. It takes a request key: the
  same key twice makes one invoice.
- **Nothing makes a record of cash any more** (2026-12-30): a job paid without an invoice
  stays on its obračun and "Upiši uplatu" there records the cash. The kind `cash`
  (`invoices.kind`, the owner's decisions of 2026-12-29: a record `G-1/2027` of a job
  paid in cash) stays in the database and in the code that reads, for records made
  before; `tests.old_cash_record` in `270` makes one for the tests. What follows still
  holds for them. **The accountant never reads a record** (the policy,
  `private.can_read_document` and the month's ZIP, `listInvoiceFiles`, each say
  `kind = 'r1'`); **the dentists of its clinic always do**, through `clinic_invoices()`
  and `clinic_invoice_file()`, whether or not the clinic's invoices are shown to it
  (the pair's `shares_invoices` decides about invoices only). Whatever lets the accountant read
  invoices must say `kind = 'r1'`. Records have a number series of their own
  (`G-1/2027`, `private.next_cash_record_number`), so the invoices' numbers have no
  gaps; the PDF says "Ovo nije račun" in place of the sentence about VAT; a record counts
  as "Fakturirano" in the monthly result. An uploaded invoice is always `r1`
  (`invoices_cash_is_made`). Never call a record an invoice ("račun") on screen.
- Employees read a job only while it is in production (`jobs_select_employee`: status
  `started` or `correction`): a finished job is gone from every list of theirs before it
  is invoiced, and nothing of an invoice, a record, a price or a payment is theirs to
  read. Keep it so: never give employees a list of finished jobs.
- "Upiši uplatu" on a made invoice (`openInvoicePaymentAction`) and on an obračun
  (`openStatementPaymentAction`) opens the ordinary form of a payment (`PaymentDialog`
  with `start`) filled in from the document: for an invoice the lines it covers that
  are still owed, their sum and its number; for an obračun its lines that are on no
  invoice, their sum, the obračun's number and "Gotovina". A line is a job, or one kind
  of a job priced kind by kind: the owner leaves ticked what is being paid (the third
  kind, in cash) and types the amount. **Where the clinic has ordered some of an
  obračun's lines and not others, the two forms start from that** (the owner,
  2027-01-02: "owner creates R1 for items matching narudžbenica and unesi uplatu for
  jobs that are not in narudzbenica"): "Izradi R1" opens with the ordered lines ticked,
  "Upiši uplatu" with the others and their sum (`StatementPayment.ticked`,
  `orderedLeftOut`; each line says "Narudžbenica N-1/2027", from `order_numbers` of
  `statement_detail` and `clinic_statements`). It is a suggestion the owner can change,
  never a rule of the database. The payment is an ordinary `record_payment` of
  the clinic; nothing ties a payment to an invoice or an obračun but the jobs, and the
  kinds, on it. What an invoice has been paid is the payments of the kinds it covers
  (`private.invoice_paid`): cash for a kind that is not on it does not pay it.
- A made invoice is never edited or deleted (`invoices_keep_facts`,
  `invoice_items_keep_facts`; `update_invoice` and `cancel_invoice` raise
  `invoice_issued`). It is only cancelled: `void_invoice(id, reason)` marks it and its
  lines, it stays on every list, its number is never used again, and a cancellation is
  never undone. While a job is on an invoice that stands its price cannot change
  (`job_invoiced`).
- What an invoice has been paid is never stored: `invoice_payment_states` adds up the
  payments of its jobs, `overdue_invoices` lists those past their day with something
  owed. Both are the owner's alone; the accountant sees nothing of payments.
- A clinic sees what it owes (the owner's words of 2026-12-29): `clinic_invoices()` gives
  each document's amount, what is paid of it and what is left, and `clinic_debt()` the
  clinic's jobs that are not paid in full (price, paid, left, day of payment). Both take
  no clinic: it is the caller's own. The dentist's pages show them as they load, the
  debt and the obračuni on "Ordinacija" (`ClinicDebt`) and the invoices on a page of
  their own, "Računi" (`/doktor/racuni`, `ClinicInvoices`; the owner, 2027-01-01:
  "create invoice page on sidebar of dentist profile"): the clinic's own debt is not
  the laboratory's finances, so the rule of closed sections does not apply to it. An
  invoice there for which the clinic made a purchase order before 2027-01-02 has
  "Preuzmi narudžbenicu"; no order is made on that page any more (below).
  The clinic's logo for its orders is put in place on the same page. On a phone both
  pages are reached from "Profil". Dentists still read no
  table of money and nothing of the payments themselves (when, how, which document), of
  the price list, of costs or of another clinic; a dentist's job page shows no money.
- `invoice_items` and `invoice_settings` are the owner's alone. A dentist reaches the
  clinic's invoices only through `clinic_invoices()` and `clinic_invoice_file()`, and
  only while the laboratory shows them to the clinic (`laboratory_clinics.shares_invoices`,
  `set_clinic_invoice_sharing`: each laboratory's switch about a clinic is its own); it
  is on from the start (the owner's words of 2026-12-29) and the owner can switch it off
  for a clinic. Never give dentists a policy on `invoices`.
- One obračun, and so one made invoice, is one patient's with one dentist (the owner's
  words of 2026-12-29 and 2026-12-30): `create_statement` and `add_statement_jobs`
  refuse jobs of two patients (`statement_one_patient`) or two dentists
  (`statement_one_dentist`). Whose a job is comes from `private.job_patient_key` (the
  name, folded, runs of spaces counted as one). The patient is shown to the owner on
  "Novi obračun", on the list of obračuni and under "Poslovi na računu"
  (`getInvoiceLinesAction`, read when the section is opened), and to the clinic on its
  own obračuni; it is still never stored on an obračun, an invoice, its lines or its
  PDF. A test or the demo that puts several jobs on one obračun gives them one invented
  patient.
- **Invoices by e-mail** (the owner, 2026-12-30; `invoice_emails`,
  `invoice_email_items`, `invoice_email_addresses`): on "Računi" the owner ticks R1
  invoices that stand and have their PDF, and "Pošalji e-poštom" sends them as
  attachments of one message to one address the owner types. Never an obračun, a cash
  record, a cancelled invoice or one whose PDF is missing. A message is recorded before
  it is sent and marked afterwards: `start_invoice_email` (a request key: twice makes
  one), then `finish_invoice_email` or `fail_invoice_email` (a short code, never the
  service's words). The three tables are append-only and the owner's alone: **the
  accountant, the dentists and the employees read nothing of them**, and where an
  invoice went comes from `invoice_email_history()` (sent ones only). The saved
  addresses (`save_invoice_email_address`, `remove_invoice_email_address`, 50 at most)
  are typed by the owner; an address is never proposed from a clinic's data ("no
  suggestions"). The message's text is fixed (`features/invoices/email-text.ts`): the
  invoices' numbers, the owner's note, the laboratory's name; never an amount, a job or a
  patient. The whole feature is hidden, and nothing of it is read, until
  `emailReady()` (`lib/email/send.ts`: `RESEND_API_KEY` and `EMAIL_FROM`). The form's
  request key is replaced after every answer that is not a success, because a failed
  message keeps its key. `sendInvoicesByEmailAction` is the ONE place where the bytes
  of a file pass through the server (a browser cannot send e-mail): it reads each PDF
  with the owner's own session through a 60-second link. Do not copy that elsewhere.
  `sendEmail` logs a status code only: never an address, a subject or the service's
  answer.
- **A clinic's purchase order ("narudžbenica") is made from a JOB, before the
  invoice** (the owner, 2027-01-02: "Dentist should have Kreiraj narudžbenicu when he
  goes to Poslovi and presses on Posao. He should be able to select items … That
  narudzbenica should be downloadable for Owner"; the order of things is narudžbenica,
  R1, izjava; `20270209100000_orders_from_jobs.sql`, `features/orders`). On the
  doctor's page of a job the card "Narudžbenice" has "Kreiraj narudžbenicu": the
  doctor ticks kinds of the job, `create_job_order(job, kinds)` makes the order in the
  clinic's own series (`N-1/2027`) and its PDF is saved. The answers to what was
  asked: **items only, no price** (the kind and its quantity; the job's number and the
  doctor; never an amount, a material or a patient); **any number of orders per job,
  a kind on one order that stands** (`order_item_taken`); **the doctor cancels one**
  (`cancel_job_order`) while none of its kinds is on an invoice that stands
  (`order_item_invoiced`): it keeps its number, is shown as "Poništena", cannot be
  downloaded, and its kinds are free for a new order. An order is made for a job the
  laboratory accepted (not an inquiry: `order_job_not_accepted`), also a finished one.
  A kind on an order that stands cannot be taken off the job (`work_type_ordered`).
  **The order is a row of `purchase_orders` that hangs on the job** (`job_id`, `items`:
  what was ordered, as it was called that day, `cancelled_at`); the orders made from
  an invoice before that day hang on `invoice_id`, stay as they are and are still
  downloaded on "Računi" (`clinic_order_document`, `getClinicOrderAction`):
  `create_clinic_order` is gone, and **nothing makes an order from an invoice any
  more**. A row is never changed but for the one cancellation
  (`private.keep_order_facts`) and never deleted. **Who reads**: the dentists of the
  clinic and the owner of the job's laboratory, through `job_orders(job)` (the list)
  and `job_order_document(order)` (what the PDF is drawn from; a cancelled order is
  "not found"); the owner's page of a job lists them right under the files, with
  "Preuzmi" alone (the laboratory makes and cancels none). Dentists still have no
  policy on the table; **employees and the accountant read nothing of an order**. The
  PDF is drawn in the browser at every download (`features/orders/order-pdf.ts`,
  `pdf/job-order-page.ts`, the invoice's layout without a total) and stored nowhere;
  the clinic's copy carries the clinic's logo, the laboratory's copy none.
  `private.part_orders(job, kind)` says which standing orders hold a part.
- **The declaration** ("Izjava o proizvodnji i uporabi proizvoda izrađenih po
  narudžbi", Annex XIII; Phase 13 as the owner asked for it on 2027-01-02;
  `20270206100000_declarations.sql`, `features/declarations`) goes with an invoice:
  "Preuzmi izjavu" beside "Preuzmi račun" (it was "Preuzmi PDF") on the owner's
  "Računi", for an R1 made from jobs that stands. **It is printed on the owner's own
  form**, `public/templates/izjava.pdf`, a fillable PDF: `pdf/layout.ts` reads where
  each value goes from the form's own fields (`FIELD` there names them), draws the
  form's page as a background and the values over it, and leaves no field to type
  into. A changed form is a new file with the same field names; never a coordinate in
  the code. What goes where (`sheet.ts`, the owner's words): the number; the clinic as
  the invoice names it; as "radni nalog" the number of the clinic's purchase order
  (every standing order that holds a kind the invoice covers, and an order made from
  the invoice itself: "N-1/2027, N-3/2027"), and the patient's name while there is
  none; the laboratory's name and address as the
  invoice names them; a row per kind of work of each job of the invoice, with the
  materials of the stages done for that kind and of the stages done for the whole job
  ("Cirkonij, LOT ZR-100"; what was taken back with a reversal is not among them; a
  job of one kind is one row with everything used on it); "DA" marked on every row,
  never "NE"; the patient at the bottom. A
  job without a patient (a partner laboratory's) is known by its number in both
  places. **The line "Mjesto, datum" is filled in** (the owner, 2027-01-02: "choose
  city from laboratory address and choose today date"): the place is the city of the
  laboratory's address as the invoice names it (`private.city_of`: what follows the
  postal code, else what follows the last comma; where the invoice's copy names no
  city, the address of "Podaci za račun" as it is today), the day is today. **The
  place is never typed** (the owner, 2027-01-02: "mjesto is always the same and always
  city lab is in … just remove modify on place and keep modify on date and broj
  izjave"): the dialog shows it as text and holds two fields, the number and "Datum";
  with no city to be found it says to enter the address, and the sheet has the day
  alone. The signature is by hand. Seven rows a page; more go on
  with a further page of the form. **Only the number and the day are
  stored** (`declarations`: one per invoice; `issued_on`; the column `place` is
  gone): the sheet is drawn in the owner's browser every time from
  `declaration_document(invoice)`, as things are at that moment, and is stored and
  sent nowhere. It names the patient, so **it is the owner's alone: the accountant,
  the employees and the dentists get neither function nor a row**; never give it to
  the accountant, and never store the sheet or the patient on it. The number: the
  press opens a dialog with one more than the number the laboratory used last
  (`counters`, key `declaration`: it holds the number typed last, whatever it was), or
  the number this declaration has; the owner may change either (`save_declaration`).
  A number is not refused for having been used: a laboratory that starts from 1 each
  year must be able to. A cancelled invoice has no declaration. **The rows are the
  kinds the invoice covers**: a kind of the job that was paid in cash, or is on
  another invoice, is not on this declaration, and neither are the materials of the
  stages done for it (the materials of a stage done for the whole job are beside
  every kind that is).
- Money (Phase 11) is the owner's alone: `clinic_prices`, `job_financials`,
  `external_costs`, `payments` and `payment_allocations` have a select policy for the
  owner and no direct write for anybody. They change only through `save_clinic_prices`,
  `set_job_price`, `add_external_cost`, `cancel_external_cost`, `record_payment`,
  `allocate_credit`, `reverse_payment` and `set_payment_invoice`, and are read through
  `job_finance`, `job_payments`, `clinic_finance`, `clinic_open_jobs`,
  `clinic_payments`, `finance_overview`, `finance_clinics`, `cash_without_invoice` and
  `jobs_without_price`, each of which refuses whoever is not the owner.
- What a job owes is never stored: it is `job_financials.price` minus the sum of the
  job's rows in `payment_allocations` (`private.job_balances()`), and the payment status
  follows from it. Never add a column for a balance or a status of payment. A job with
  no price is not priced (null), never zero.
- A job gets its price by the trigger `jobs_price_new` when it becomes a job, from
  `clinic_prices` as of that moment. Nothing copies a later change of the list to a job.
- `payments` and `payment_allocations` are append-only. A reversal is a new payment row
  of kind `reversal` with the opposite amount and negative allocation rows on the
  original payment. What a payment has left unallocated is the clinic's credit.
  `record_payment` takes a request key: the same key twice records once.
- A cash payment names its invoice (`invoice_number`) or waits for one
  (`invoice_pending`), exactly one of the two; a bank transfer has neither.
- Salaries (Phase 14) are the owner's alone, and typed by the owner: `salary_records`
  (one row per employee and month: salary, working hours, amount paid out, note) has a
  select policy for the owner and no direct write. It changes only through
  `save_salary_month` (the employees whose values changed; a row with nothing in it
  removes the record) and is read through `salary_month`. Never calculate a salary, a
  working time or anything else about an employee from stages or history (SRS 7.3, 20).
- The monthly result comes from `monthly_results(year)` alone. It adds up and never
  subtracts: the screen and the Excel file subtract, in cents
  (`features/salaries/schemas.ts`: `monthResult`, `yearResult`). "Fakturirano" and
  "Naplaćeno" are two views of revenue and are never added together. What is missing
  (a LOT without a price, a month with revenue or costs and no salaries) is said beside
  the result, never counted as zero in silence. No overhead categories (BUILD_PHASES
  Phase 14). A new kind of figure is a column of that function and a line of "Što se
  ubraja u koji mjesec" on the page.
- History entries about money (`finance.*`, written by `private.finance_event`) are for
  the owner only, hold no amount, and are left out of the dashboard's recent activity.
  No notification ever mentions money.
- `private.cleanup_unfinished_uploads` is replaced as a whole by every phase that adds a
  kind of upload. The new version must repeat every earlier kind (clinic files, purchase
  documents, internal files, invoices): the one left out stops being tidied.
- `backup_runs` is written only by `record_backup_run` (the server's key, called by
  `npm run backup`); `backup_status()` tells the owner whether the last backup is fine.
  The backup script finds tables and stored files by asking the database, so a new table
  or bucket is backed up without a change; run `npm run backup:rehearse` to see it.
- An export (`features/export`) is the owner's only, reads with the owner's own session
  and is built in the browser. It holds a patient or a price only when the owner ticks
  that, and ends with `record_export` (filters and counts, never values).
- Retention (`20270104100000_retention.sql`): `retention_settings` has no period until
  the owner enters one, through `set_retention_period`. Only
  `delete_expired_patient_data` and `delete_expired_job_files` delete, one job at a
  time, after the period, with the job's number typed. A deleted file keeps its record
  with `purged_at` set and no name; restrictive policies hide such records from every
  role, and the one DELETE policy on `storage.objects` lets the owner remove exactly
  those objects through the Storage API (never `delete from storage.objects`).
- The audit log keeps whole rows. A table that holds a patient's data or a file's name
  must be added to what those two functions empty and to their `private.scrub_audit`
  calls, in a new migration; `private.forbid_change` lets that function, and nothing
  else, take values out of old entries.
- `login_attempts` holds hashes for one day and has no policy: only `login_wait` and
  `record_login_attempt` touch it, with the server's key.
- A deadline is announced once per job and kind: `run_deadline_check` writes
  `deadline_notices` and the notifications, and the trigger forgets a job's notices
  when its deadline changes. It runs when the owner opens the application
  (`DeadlineCheck` in the owner's layout), not on a schedule.

**Files and Storage.**

- An upload is three steps: `startUploadAction` records a pending upload, the browser sends
  the bytes straight to Storage (`features/files/send-file.ts`: resumable, 6 MB parts, the
  person's own session token), `finishUploadAction` confirms. File bytes never pass through
  a Server Action or a route handler.
- Buckets are private, created in a migration together with their policies on
  `storage.objects`: writing only at the path of the caller's own pending upload, reading
  for whoever may read the file's record, and **no** policy for update or delete. Never
  `getPublicUrl`, never a public bucket.
- An object's path holds ids only (`{clinic}/{job}/{version}`). The file's name lives in
  the database and comes back through the download link.
- A download is `getDownloadUrlAction`: a permission-checked read, then a link valid for
  60 seconds. Pictures are plain `<img>` with a signed link, never `next/image`: the
  optimiser would keep copies of patient photographs.
- What may be uploaded (extensions, size) is in `features/files/rules.ts` and in the
  migration; `rules.test.ts` fails when the two lists differ.
- The owner's documents of a purchase (invoice, delivery note) are in a second private
  bucket, `documents`, at `purchases/{purchase}/{document}`, with the same three steps
  (`features/materials/upload-document.ts`). Its rules are in `features/materials/rules.ts`
  and in the migration, compared by a test in the same way.
- The PDF of an invoice is in the same bucket `documents`, at `invoices/{invoice}`
  (`features/invoices/upload-invoice.ts`, rules in `features/invoices/rules.ts`): PDF
  only, 20 MB.
- The PDF of an invoice made from jobs is drawn in the owner's browser
  (`features/invoices/store-pdf.ts`) from what `invoice_document()` says, and goes the
  same three steps; its bytes never pass through the server. `pdf/layout.ts` (where
  things go on the page) and `pdf/page.ts` (what the invoice says) import nothing of the
  application, because `scripts/demo/seed.mjs` draws the demo's invoices with the same
  two files: keep them free of `@/` imports and of syntax Node cannot strip. The letters
  are DejaVu Sans in `public/fonts` (the fonts every PDF reader has lack č, ć and đ).
  An invoice whose PDF did not arrive stays pending with its number and is never tidied
  away; "Dovrši" draws the same PDF again.
- "Preuzmi sve s popisa" (`features/invoices/month-download.ts`) builds its ZIP in the
  browser with `features/export/zip.ts` and `xlsx.ts`; each PDF is asked for through
  `getInvoiceUrlAction`, one link at a time.
- The laboratory's own files of a job are in a third private bucket, `internal-files`,
  at `{job}/{file}`, with their records in `internal_files` (owner, and employees while
  the job is in production; never a dentist). The same three steps
  (`features/communication/upload-internal-file.ts`), the extensions of an attachment.
- A dentist uploads only while the clinic's inquiry is still open, or while a correction
  the clinic asked for waits for the laboratory (`ClinicJobFiles during="correction"`). Such a file has
  `job_files.from_clinic` set, is always visible to the clinic, and the owner cannot stop
  sharing it. A dentist's picture links live 10 minutes, the owner's one hour
  (`PREVIEW_SECONDS`).
- The local stack's Storage (`scripts/lite/storage.mjs`) serves only the requests the app
  uses. A new kind of Storage call must be added there, and it must keep asking the
  database for every permission.
- The real Storage sits behind a CDN that keeps answering a session which has already
  downloaded a file, for minutes after its permission is withdrawn (measured in Phase 3,
  whatever `cacheControl` says). Never promise that withdrawing access takes a file back;
  a test of "no access any more" signs in again first. A signed link works until it
  expires, so keep links short (60 seconds for a download).
- **A logo** (the owner, 2026-12-30; `features/logos`, the table `logos`) is a PNG in a
  fourth private bucket, `logos`, at `{logo}`, 1 MB at most, put in place in the same
  three steps (`start_logo`, the bytes, `finish_logo`; `remove_logo` takes it off;
  `current_logo` reads it). There are two kinds in the one table: the laboratory's
  (`clinic_id` null), which the owner puts in place on "Podaci za račun" and which is
  drawn at the top of invoices made here, and a clinic's, which a dentist of that clinic
  puts in place on "Računi" and which is drawn at the top of the purchase orders the
  clinic makes (on the clinic's own copy; the copy the laboratory downloads from the
  job's page has no logo, since `current_logo` gives an owner the laboratory's and
  takes no parameter). **Whose logo a call is about comes from the account** (the owner's is
  the laboratory's, a dentist's the own clinic's): no function or action takes a
  parameter for it, and never add one. The owner reads every logo, a dentist the own
  clinic's, the accountant and the employees none. The browser makes the chosen picture
  ready before it is sent (`prepare.ts`: really a PNG by its first bytes, drawn no
  larger than 600 × 240 pixels and written out again), so what is stored is always small
  and always readable by the PDF code. A document is drawn with the logo of the moment
  (`loadLogo`, then `drawInvoicePdf(page, fonts, logo)`), and a logo that cannot be
  fetched or read is left out: a document is never held up by its logo. An invoice's PDF
  is stored once, so it keeps the logo of its day; a purchase order is drawn at every
  download, with the clinic's logo of that moment. Nothing about a logo is copied onto
  an invoice or an order. The old picture of a replaced logo stays stored and is shown
  nowhere.
- This Supabase project refuses files over 50 MB (free plan), whatever the setting says.

**Installed application (PWA).**

- The service worker (`public/sw.js`) keeps two things on the device: the page shown
  without a connection and one icon. It answers page loads only, always from the network
  first, and never stores an answer of the server. Do not add caching of pages, data or
  files to it (BUILD_PHASES Phase 9); `tests/e2e/pwa.spec.ts` reads the device's cache
  and fails when anything else is in it.
- `public/offline.html` and the icons are generated (`npm run assets`); a unit test
  fails when the offline page no longer matches `messages/hr.json`.
- A new version is announced, never loaded by itself: `AppUpdates` (root layout) compares
  the build's commit (`NEXT_PUBLIC_APP_VERSION`, set in `next.config.ts`) with
  `/api/verzija` and shows "Osvježi". A person in the middle of a form loses nothing.
- `proxy.ts` lets `manifest.webmanifest`, `sw.js` and `offline.html` through without a
  session. Nothing else is public.

**Demo data.**

- `scripts/demo/seed.mjs` makes the demo through the application's own functions, as the
  person who would do each step. Every name in it is invented and every address ends in
  `@lab.test`. It checks itself at the end (`DEMO_PROMISE`). When a phase adds something
  worth showing, add it there, through its functions, never with an insert. A doctor of
  the demo gets the account through `giveDoctorAccount` (`scripts/lib/accounts.mjs`):
  the invented administrator invites where there is one (the local stack, the tests);
  a hosted demo has none and one laboratory, and there the owner approves a login that
  waits, which is what an owner does with such a login while there is one laboratory.
- `npm run demo:reset` is the only script that deletes on a hosted project. Its rules are
  in `scripts/demo/guard.mjs` with their own unit test: the project must be the linked
  one and hold demo logins only, and a person types the project's id. Never run it, or
  `supabase db reset --remote`, without the owner's yes for that run.

**Tests.**

- Vitest files sit next to the code as `*.test.ts(x)`. A test that needs Node and no
  page (reading a PDF back with `pdfjs-dist`, `features/invoices/pdf/pdf.test.ts`)
  starts with `// @vitest-environment node`.
- Playwright: find elements with `getByRole` (it skips hidden pages); add
  `.filter({ visible: true })` to any other locator. Projects: `desktop` and `mobile`
  (375 px).
- A Playwright test never signs out or changes one of the shared demo accounts
  (`scripts/lite/config.mjs`); it makes its own with `uniqueEmail`, and its own work types,
  templates and jobs with `uniqueName`. Look an error up as
  `getByRole("alert").filter({ hasText })`: Next.js has an empty alert element of its own.
- A test that holds or replaces a request (`page.route`) runs with
  `serviceWorkers: "block"` (`test.use`): once the service worker controls the page, the
  browser hides requests from the test, and the test fails only some of the time.
- The accessible name of an optional field ends in "(neobavezno)". A text field with
  suggestions (a `list` attribute) has the role `combobox`, not `textbox`.
- Tests run in parallel against one database: never assert on a whole table ("the list has
  3 rows"), only on rows the test made.
- `tests/e2e/support/jobs.ts` makes what a test needs to start from: `newJob`,
  `ownCatalogue`, `newClinicWithDentist`, `newInquiry`. File contents are made up in the
  test (`invented`); never commit a real scan or photograph.
- From Phase 4 each SRS demo scenario has its own file, `tests/e2e/scenario-N-*.spec.ts`,
  with the phase's "Done when" items beside it. Their shared locators and file helpers are
  in `tests/e2e/support/screen.ts`. A test that needs a dentist's screen makes its own
  clinic and dentist (`newClinicWithDentist`: the owner adds the clinic and the invented
  administrator invites the dentist into it, never a registration that the owner
  approves) and signs in on the login page
  (`signInDentist`): that dentist's list holds only the test's own jobs, and the test may
  log out. The same for an employee: `newEmployee` and `signInEmployee`, with jobs from
  `newProductionJob` (urgent, so it is near the top of every list). The lists of jobs in
  production are shared by all tests: find a job's card by its number (`jobCard`).
  A material with a purchased LOT comes from `newMaterial`; `lotRemaining` reads what is
  left. A job in the test's own clinic comes from `newClinicJob` (with `prototype: true`
  its second stage is a prototype approval); `completeStage`, `stagesOf` and `jobState`
  move it and read it.
- A field's error is plain text under the field (`dialog.getByText`), not an alert; only
  the message of a form and an error toast have the role `alert`. A test that completes a stage on screen ticks "Nije korišten materijal" or adds a
  row, and one that calls `complete_stage` sends `p_materials`.
- A quantity on screen has a non-breaking space before its unit. `toContainText` and
  `getByText` treat it as a space; an option of a list is chosen with `chooseContaining`.
- A click returns before a Server Action has finished. Wait for what the person would see
  (`statusWith`, `alertWith`) before reading the database in a test.
- pgTAP files are plain SQL (no psql `\` commands), so they also run through
  `npm run test:db:lite`. Each phase has one file that covers its tables for every role
  (`010_accounts_permissions`, `030_jobs_permissions`, `050_files_permissions`, which
  also covers `storage.objects`, `070_inquiry_permissions`,
  `090_production_permissions`, `110_materials_permissions`,
  `130_communication_permissions`, `150_delivery_permissions`) and one for its functions
  (`020_account_functions`, `040_job_functions`, `060_file_functions`,
  `080_inquiry_functions`, `100_production_functions`, `120_material_functions`,
  `140_correction_functions`, `160_delivery_functions`; invoices: `180_invoice_permissions`
  and `190_invoice_functions` (the two kinds of a made invoice are at the end of `270`); Phase 10: `200_second_step`, `210_backup_log`,
  `220_export_log`, `230_retention`, `240_login_limits`; Phase 12:
  `270_job_invoice_permissions`, `280_job_invoice_functions`; the obračun:
  `320_statement_permissions`, `330_statement_functions` (the owner's story of Ivan's
  three jobs, step by step); Phase 14:
  `290_salary_permissions`, `300_salary_functions` (two months calculated by hand in
  its comments: change the comment and the expectation together); Phase 11:
  `250_finance_permissions`, `260_finance_functions`, whose `tests.books_agree()`
  compares the owner's figures with sums written out over the tables and is called
  after every step: call it after every step a new test adds). `170_scale` generates 5,000
  jobs and fails when a list, a board, the search or the dashboard takes 500 ms or more:
  run it after any change to `owner_jobs` or to an index.
- `900_permission_audit` compares the whole database with matrix 4.8: it asks the
  catalogue for every table, function and bucket and tries each as every role and as
  accounts that are pending, rejected and deactivated. A new table needs a row in its
  `tests.matrix`, a new function a row in `tests.doors` (who may call it), and a fixture
  row so that "reads nothing" is not true only because the table is empty. Until then the
  audit fails, which is its purpose. Run it after every migration.
- `370_logos` covers the logos (whose a logo is, the three steps, who reads which, the
  bucket). In the browser tests (`logos.spec.ts`) the laboratory's logo is one setting
  for the whole laboratory, shared by every test: a test puts one in place and never
  takes it off; taking one off is tried with the test's own clinic. `picturesIn` there
  counts the pictures a PDF's first page draws.
- `360_invoice_emails` covers the invoices sent by e-mail (what can be sent, the request
  key, the record that cannot be changed, who reads it). In the browser tests
  (`invoice-email.spec.ts`) and in `npm run local` the local stack stands in for the
  e-mail service (`RESEND_API_URL` points at `/__lite/resend`): it keeps what it is
  handed, readable at `/__lite/sent-emails` (the names and sizes of the attachments,
  never their bytes), and sends nothing. It refuses a message to `odbijeno@…` and is
  "down" for `nedostupno@…`, for the tests of what the owner is told. The owner's saved
  addresses are shared by every test: a test saves one of its own (`uniqueEmail`) and
  looks only at that.
- `380_system_admin` covers the system administrator (who can make one, the two steps,
  what it reads and what it does not, invitations for an owner, who deactivates whom,
  and the laboratories: who makes and renames one, what a new one holds, its owner
  accepting into it, a waiting login told to administrators only once there are two).
  In the audit (`900`) it is the identities `admin` and `admin_step1`, with a column of
  its own in `tests.matrix` and a list of the function doors it passes. In the browser
  tests the invented administrator is one shared account (`ADMIN_AUTH_FILE`,
  `typeAdminCode`, `apiSignIn(DEMO_ADMIN.email, …)`): a test never signs it out or
  changes it, and what it makes with it (an owner, a clinic, an invitation) is its own.
  `site.spec.ts` covers the website. A waiting dentist of a test's own is made at the
  Auth service (`waitingDentist` in `accounts.spec.ts`), since no page registers one,
  and it is the administrator who is told and who approves or rejects it.
- `390_laboratories` covers the laboratories: the structure as the catalogue has it
  (both lists of tables, the wall on each, every link watched, a view for each table
  with the table's columns, no function reading past the views, every rule of "only
  one" within a laboratory), one laboratory as the
  migrations leave it, the one function that adds a laboratory and the two parameters
  that name one, and a second laboratory that the test makes by hand (it is about what
  its people reach; `380` makes one through the administrator's door): what its people
  read of the first one's rows (nothing, directly or
  through a function), what they can write to them (nothing, by any road), and that
  each of the two has its own numbers, names, settings and request keys. Its
  helpers `tests.sees()` and `tests.sees_of(laboratory)` count what the caller reads in
  the 46 tables; `tests.inside_as(user)` writes as a function would that forgot the
  views (the only way to reach the wall now); `tests.nobody()` is the server's own work,
  with nobody signed in (a pgTAP session keeps the last sign-in after `reset role`). A test
  that counts the policies of a table counts the permissive ones
  (`permissive = 'PERMISSIVE'`): the wall is restrictive and on every such table.
- `340_partner_laboratory` covers the kind of a clinic and the patient that is not
  required; `350_demo_viewer` the view-only account. Its last part makes the file's own
  transaction read-only, as a request of the visitor is, so nothing can be added after
  it: add new assertions above. A policy on `storage.objects` that only takes away is
  `restrictive`; the tests that count the policies there count the permissive ones.
- The pgTAP files that test the second step (200, 210, 220, 230, 290, 900) switch it on
  inside their own transaction, whatever the database says; `310_second_step_off`
  switches it off inside its own and tests that.
- A pgTAP session is signed in with the claim `aal: 'aal2'` (`tests.login_as`): without
  it the owner, the administrator and a dentist have no role. The audit's identities
  `owner_step1`, `admin_step1` and `dentist_step1` are those three before the second
  step and must read nothing but their own account and pass no function's door.
- Were the second step switched off, the browser tests would sign the owner in with the
  password alone, `typeOwnerCode` would do nothing and `second-step.spec.ts` would be
  skipped. It is on:
- In the browser tests the demo owner's and the demo doctor's devices are set up once,
  on screen (`auth.setup.ts`). `apiSignIn` passes the second step for whoever has one
  (`finishSignIn` in `scripts/lib/second-step.mjs` reads the account's own row), and
  gives an account of a test's own its first device, so a doctor from
  `newClinicWithDentist` has one. On screen `typeOwnerCode(page)` types the owner's
  code, `signInDentist` a doctor's, and `passSecondStepOnScreen(page, email)` does
  either thing for any account of the tests: the code where there is a device, the
  whole set-up where there is none (a doctor's first sign-in after an invitation). The
  key of a test account's first device is `secretFor(email)`. `npm run lite` prints the
  address that shows a code (`/__lite/code`, with `?email=` for another account). The local stack has two more helpers for tests only:
  `/__lite/age-job` (`ageJob`: a job closed years ago, for retention) and
  `/__lite/reports` (what was sent to "error monitoring").
- `400_connections` covers the codes and the connections: who has a code and that
  nobody reads the table, a kept clinic and its details, a doctor typing a second
  laboratory's code, what no laboratory does in a clinic that stands on its own, each
  laboratory's switch about invoices, parting and coming back, a clinic the
  administrator adds, wrong codes counted, a code replaced. In the browser tests
  (`connections.spec.ts`) a laboratory of a test's own comes from `newLaboratory` (the
  invented administrator opens it, its owner accepts and gets a device;
  `signInLaboratoryOwner` signs that owner in on screen). A test's own clinic
  (`newClinicWithDentist`) is KEPT by the first laboratory until a code connects it
  elsewhere: its name and kind are said when it is added (`{ kind, clinicName }`),
  because the owner cannot change them once its doctor has an account. Two
  laboratories both number from `JOB-0001`, and the first laboratory's name can be the
  beginning of another's: compare a laboratory's name whole (`exact: true`).
- `410_tiers` covers the tiers as one story: the administrator opens a free and a full
  laboratory, what the free one starts with, every paid table refused
  (`tests.inside_as`, as a function would write that forgot the tier), a job with a
  price and one step through the four statuses, an inquiry accepted with a price, a
  correction, what the clinic reads of the price and of its debt, and the unlocking
  (who may, the audit entry, the jobs and the owner that stay, the paid parts open).
  In the browser tests (`tiers.spec.ts`) a free laboratory of a test's own comes from
  `newLaboratory(testInfo, { tier: "free" })`; its clinic and doctor from
  `newClinicWithDentist(laboratory.api, testInfo)`. A locked item is found as
  `[data-locked="true"]`.
- `420_work_by_owner_and_senior` covers the work of 2027-01-01 as one story: the
  patient's name in `owner_jobs` and its order, who gets a name from
  `job_patient_names` and for which jobs, the owner taking, finishing and giving
  themself a stage, an employee with and without the right to create jobs, and the
  invitation that carries the right. In the browser tests
  (`work-by-owner-and-senior.spec.ts`) the employee is the test's own (`newEmployee`);
  the shared demo employee never gets the right. `rowOf` finds a job's link by the number as a word with more after it (the name begins with the patient; a button about the job ends with the number or has a comma after it), and `shownJobNumber(page)` reads the number from a job's title.
- `430_declarations` covers the declaration as one story (what the sheet says, who may
  ask, the number offered, corrected and started again, the clinic's purchase order, a
  cancelled invoice); `features/declarations/pdf/pdf.test.ts` draws the sheet and
  compares where each value is with the form's own fields. In the browser tests
  (`declarations.spec.ts`) the number offered is one for the whole laboratory, shared
  by every test: a test on the shared laboratory types a number of its own, and the
  test of the numbers makes a laboratory (`newLaboratory`). "Preuzmi izjavu" opens the
  dialog; the download starts from the dialog's button.
- `440_job_work_types` covers several kinds of work on one job as one story (what a
  list may hold, who reads the kinds, the price from the list and kind by kind, a
  doctor's inquiry, a stage done for a kind, the invoice's printed lines and the
  declaration's rows). In the browser tests (`job-work-types.spec.ts`) a row of the
  list is `getByRole("group", { name: "Vrsta rada 2" })`; a form with one row is
  filled in as before (`choice(page, "Vrsta rada")`).
- `450_money_by_kind` covers money by kind as one story (an obračun's line per kind,
  cash for one kind, an invoice of the others alone, what that invoice is paid, the
  purchase order's and the declaration's lines, parts named one by one, a job on two
  invoices, a payment that names no kind, reversals, a price as one figure); the
  declaration's place and day are in `430`. In the browser tests
  (`money-by-kind.spec.ts`) a line of an obračun is a `listitem` of the region
  "Poslovi na obračunu O-…", found by the kind's name; in the two dialogs a line is a
  checkbox whose name holds the kind.
- `460_orders_from_jobs` covers the purchase order made from a job as one story (who
  makes one and for what, a kind on one order, the cancellation, who reads the list
  and the document, a kind that cannot leave the job, the obračun's lines with their
  orders, cash and an invoice, the declaration's work order and its place, the
  finished jobs of a clinic, a cancelled invoice freeing the order, the row that
  cannot be changed). **An order made from an invoice exists only as it was made
  before**: a pgTAP file inserts one as the database's owner (`tests.old_order` in
  `270`), a browser test asks the local stack (`oldInvoiceOrder` in
  `support/jobs.ts`, `/__lite/old-order`, local stack only). In the browser tests
  (`orders-from-jobs.spec.ts`) an order's row is a `listitem` holding "Narudžbenica
  N-1/…", and its buttons are named "Preuzmi narudžbenicu N-1/…" and "Poništi
  narudžbenicu N-1/…"; a clinic of a test's own numbers its orders from `N-1`.
- `separation.spec.ts` is the proof of separation seen through the application, as
  `scenario-8-permissions.spec.ts` is for the roles: a script of another laboratory's
  owner that knows every id of the first laboratory's job, clinic, file, invoice and
  material gets nothing from the Data API, from the functions (each answers "not
  found" or with no row) and from Storage; on that owner's screen the addresses of the
  first laboratory's pages are "Stranica ne postoji"; and where a clinic works with
  both, each laboratory reads its own job of the clinic alone. A new table or page of
  a laboratory's work gets a line there. `sharedFile` (`support/jobs.ts`) stores a
  clinic file the way the owner's screen does. `newLaboratory().id` is read by the new
  owner: `create_laboratory` answers with the invitation, not with the laboratory.
- A partner laboratory of a test's own comes from `newPartnerLaboratory` (a clinic
  added as one, with a contact person who signs in with `signInDentist`); a job of its
  without a patient from `newClinicJob(…, { noPatient: true })`. The demo's visitor
  (`DEMO_VIEWER` in `scripts/lite/config.mjs`) is one shared account that can change
  nothing, so a test may sign in as it.
- The browser tests run beside a running `npm run local` with
  `PORT=3100 LITE_PORT=54521 npx playwright test`: without the two values Playwright
  reuses whatever listens on 3000 and 54421 and writes into that demo.
- A test that fails a sign-in on purpose comes from an address of its own
  (`extraHTTPHeaders: { "x-forwarded-for": ... }`, see `login-limit.spec.ts`), so the
  tries it wastes are not counted against the other tests.
- The retention periods are one setting for the whole laboratory: a test enters a
  period, never removes it, and looks only at jobs of its own.
- A browser test of money makes its own clinic (`newClinicWithDentist`), gives its
  jobs a price with `set_job_price` and compares the screen with the tables
  (`finance.spec.ts`: `priced`, `books`, `openFigures`, `figure`). The laboratory's
  totals are shared by every test: assert on the test's own clinic and jobs only. The
  automatic closing is tested with Playwright's clock (`page.clock`), not by waiting.
- An invoice of a test's own comes from `newInvoice` (uploaded) or `newMadeInvoice`
  (made from jobs: it puts them on a new obračun first, or on the one named with
  `statementId`; read the number it got), an obračun from `newStatement`. The jobs of
  one obračun share a patient: `TEST_PATIENT` unless the test names another. The
  owner's list of obračuni is shared by every test and names patients: narrow the page
  to the test's own clinic (`/vlasnik/racuni?ordinacija=${clinicId}`, which narrows
  both lists) and find the row by its number. The accountant's list is shared, so find the
  invoice by its number or narrow the list to the test's own clinic. The laboratory's
  details for invoices and the counter of numbers are shared by every test: enter them
  with `invoiceSettings(owner)` (the same values every time) and never assert on a
  number in advance. `ageInvoice` moves an invoice's dates into the past
  (`/__lite/age-invoice`, local stack only), for "overdue". `scenario-8-permissions.spec.ts` is the matrix seen on
  screen and with a script that knows every id.
- The months of the laboratory (salaries, the monthly result) are shared by every test
  and nothing entered there can be deleted, so `salaries.spec.ts` works in years long
  past: the screen of salaries in a year of its own per project, the result in the
  first year of its range that is still empty (`emptyYear`). A new test that needs a
  clean month does the same and never asserts on the current year.
  `tests/e2e/support/workbook.ts` reads an exported workbook back (`sheets`, `unzip`).
- The owner's list of jobs comes in pages of 50 and is shared by every test: find a job
  with `searchJobs(page, number)`, or narrow the list to the test's own clinic
  (`/vlasnik/poslovi?ordinacija=${clinicId}`). `jobsTab` is a tab above the lists,
  `finishJob` takes a job to GOTOVO and `deliveryOf` reads its delivery record.
- `private.audit_row_change` reads `new.id`: every audited table has a column `id`.
- A pgTAP helper that calls functions to see them refused really runs them for the roles
  that are allowed: count what it leaves behind in the expectations that follow.
- A pgTAP test that needs the details of an error catches it itself (`tests.failure` in
  `120_material_functions`): `throws_ok` compares the code and the message only. A write
  that Row Level Security does not allow changes no row and raises nothing: count the rows
  it changed.
- A pgTAP file runs in one transaction, so every `now()` in it is the same instant: never
  look for "the last" row by its time. Find an event by its type and details.
- pgTAP files go in `supabase/tests/`. `000_foundation.test.sql` holds standing guards
  (RLS on every table, no security definer function open to anon) that must keep passing.

**Supabase.** CLI v3 through npm (`npx supabase ...`); configuration is
`supabase/config.jsonc`. Use publishable and secret keys, not the legacy anon / service_role
keys. The secret key is server-only. State changes go through database functions
(BUILD_PHASES 4.1).
