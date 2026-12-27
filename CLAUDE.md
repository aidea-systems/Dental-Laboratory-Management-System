# Dental Laboratory Management System

@AGENTS.md

## Read first

- `BUILD_PHASES.md`: build order, decisions, core rules, data model. **Section 2 wins over the
  SRS.** Anything covered by neither document: ask, do not guess.
- `Dental Laboratory Management System – Complete Software Requirements Specification.md`:
  the requirements. BUILD_PHASES.md refers to it as `SRS.md`.
- `PROGRESS.md`: current phase, decisions made so far, known issues. Check it before any work.

## Working rules (BUILD_PHASES 1.1)

1. One phase at a time, in order. Do not start the next phase until every "Done when" item
   of the current one passes.
2. At the start of a phase read that phase, the SRS sections it names, and BUILD_PHASES
   sections 2 to 5. Propose a short plan and wait for approval.
3. Nothing from later phases early. A table is created in its own phase.
4. Every schema change is a new migration file. Never edit an applied migration. Regenerate
   the TypeScript types after each one.
5. Every new table gets RLS, policies and permission tests in the same migration.
6. At the end of a phase: run all tests, update `PROGRESS.md`, commit, stop.
7. Check current docs before using a Supabase or Next.js API. Next.js docs for the installed
   version are in `node_modules/next/dist/docs/`. Do not rely on memory for auth, storage or
   proxy setup.
8. Invented data only. No real patient names, photos or scans anywhere.
9. Never show a feature that does not work. Hide it or label it "Uskoro".

## Commands

| Command             | What it does                                                 |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | Development server on http://localhost:3000                  |
| `npm run check`     | Lint, types, formatting, unit tests. Run before every commit |
| `npm run test`      | Vitest: logic and components                                 |
| `npm run test:db`   | pgTAP: permissions and database functions. Needs Docker      |
| `npm run test:e2e`  | Playwright against a production build                        |
| `npm run typecheck` | `next typegen` then `tsc --noEmit`                           |
| `npm run format`    | Prettier                                                     |
| `npm run db:start`  | Local Supabase (Docker). Also `db:stop`, `db:reset`          |

## Conventions

**Language.** Interface in Croatian; code, database, comments and commits in English (D29).

**Interface text.** Every string a user reads lives in `messages/hr.json` and is read with
`t("some.key")` or `tPlural("some.key", count)` from `@/lib/i18n`. Keys are type-checked.
ESLint rejects literal text in JSX under `app/`, `components/` and `features/`. Croatian
plurals have three forms (`one`, `few`, `other`). Plain words, no technical terms; an error
says what happened and what to do.

**Dates and numbers.** Always through `@/lib/format`, never `toLocaleString` or `Intl`
directly: the helpers give identical text on server and client.

- `formatDate` gives `27.12.2026.`; timestamps are shown in Europe/Zagreb; `todayInZagreb()`
  decides what "today" is.
- `parseDecimal` / `parseMoney` / `parseQuantity` accept a decimal comma and refuse
  ambiguous input such as `1.500`. Send `result.normalized` (a string) to the database, never
  a float.
- `formatMoney`, `formatQuantity(value, unit)`: a missing value shows `–`, never zero (D24).

**Components.** Use `components/ui/*`; import each file directly (no barrel file).

- Touch targets are 48 px or more: `Button` default size, all form controls. `size="sm"` is
  for dense desktop tables only.
- Every control has a visible `label`. Errors go in the `error` prop.
- Status is never colour alone: a `Badge` always has text.
- `ConfirmDialog` only for actions that are hard to undo; its button names the action.
- Every list has loading (`LoadingState`), empty (`EmptyState`) and error (`ErrorState`)
  states.
- A toast is hidden behind an open dialog. Show errors that happen inside a dialog as text
  inside it.

**Next.js 16 with Cache Components.** `cacheComponents` and `partialPrefetching` are on.

- On navigation a page is hidden, not unmounted, and its state is kept. Anything that must
  not survive (open menus, native dialogs, stale messages) needs a `useLayoutEffect` cleanup.
  `components/ui/modal.tsx` already does this for `Dialog` and `BottomSheet`.
- Use `useId()` for element ids; a hard-coded id can collide with a hidden page.
- Log out with a full page load (`window.location.href`), so no client state survives.
- `error.tsx` receives `{ error, retry }`.

**Tests.**

- Vitest files sit next to the code as `*.test.ts(x)`.
- Playwright: find elements with `getByRole` (it skips hidden pages); add
  `.filter({ visible: true })` to any other locator. Projects: `desktop` and `mobile`
  (375 px).
- pgTAP files go in `supabase/tests/`. `000_foundation.test.sql` holds standing guards
  (RLS on every table, no security definer function open to anon) that must keep passing.

**Supabase.** CLI v3 through npm (`npx supabase ...`); configuration is
`supabase/config.jsonc`. Use publishable and secret keys, not the legacy anon / service_role
keys. The secret key is server-only. State changes go through database functions
(BUILD_PHASES 4.1).
