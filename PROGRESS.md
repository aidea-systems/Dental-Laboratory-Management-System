# PROGRESS

Current state of the build. Updated at the end of every phase (BUILD_PHASES 1.1 rule 6).

| Phase | Result                               | State                                             |
| ----- | ------------------------------------ | ------------------------------------------------- |
| 0     | Project runs, deploys, and tests run | **Built. Two "Done when" items are still open.**  |
| 1     | Login, roles, clinics, approval      | Not started. Blocked until Phase 0 is fully done. |
| 2-15  |                                      | Not started                                       |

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
- [ ] **pgTAP: written but never executed.** `supabase/tests/000_foundation.test.sql` has
      four standing guards. It needs the local database, so it is unverified.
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

## Known issues and risks

- **pgTAP file is unverified** (see above). Its SQL is short and standard, but treat the
  first run as a test of the test.
- **CI is unverified.** In particular `package-lock.json` was generated on Windows; the
  first `npm ci` on Linux is the check that platform-specific packages resolve.
- **The build needs internet access** to download the Inter font files. Fine for CI and
  hosting; a build on an offline machine fails.
- **Toasts are hidden behind an open dialog.** This is by design of the browser's modal
  layer. Errors inside a dialog must be shown inside it (recorded in `CLAUDE.md`).
- **`jsdom` has no `<dialog>` support**, so component tests use a small stand-in
  (`vitest.setup.ts`). Real dialog behaviour is covered by Playwright.
