# BUILD_PHASES.md: Dental Laboratory Management System

Phased build plan for Claude Code. Companion to `SRS.md` (the full requirements specification).

- `SRS.md` says **what** the system must do.
- This file says **in what order** to build it, **how** the risky parts must work, and **what was decided** where the SRS is silent or contradicts itself.
- If the two disagree, section 2 of this file wins. Anything covered by neither: ask, do not guess.

---

## 1. How to work with this file

### 1.1 Rules for Claude Code

1. Build **one phase at a time**, in order. Do not start the next phase until every item in the current "Done when" list passes.
2. At the start of a phase, read that phase, the SRS sections it names, and sections 2 to 5 of this file. Then propose a short plan and wait for approval.
3. Do not build features from later phases early. Later-phase tables are created in their own phase, not up front.
4. Every schema change is a new migration file. Never edit a migration that has already been applied. Regenerate the TypeScript types after each one.
5. Every new table gets Row Level Security (RLS) enabled, policies, and permission tests **in the same migration/PR** as the table.
6. At the end of a phase: run all tests, update `PROGRESS.md` (done, decisions made, known issues), commit, and stop.
7. Check current official docs before using a Supabase or Next.js API. Do not rely on memory for auth, storage or proxy setup.
8. Use invented data only. Never put real patient names, photos or scans in seeds, tests, screenshots or prompts.
9. Do not show non-working features as if they work (SRS 25). Hide them, or label them "Uskoro".

### 1.2 Prompt to start each phase

```
Read BUILD_PHASES.md sections 1-5 and Phase N, plus the SRS.md sections listed there.
Check PROGRESS.md for the current state. Propose a plan for Phase N only: migrations,
functions, screens and tests. List anything unclear. Do not write code until I approve.
```

### 1.3 Phase overview

| Phase | Result | Milestone |
|---|---|---|
| 0 | Project runs, deploys, and tests run | |
| 1 | Login, roles, clinics, dentist approval | |
| 2 | Templates, owner creates jobs, job card | |
| 3 | File upload, versions, protected access | |
| 4 | Dentist inquiry, owner accepts | |
| 5 | Employees take, complete and hand over stages | |
| 6 | Materials, LOTs, stock | |
| 7 | Comments, prototype approval, corrections | |
| 8 | Completion, delivery, archive, dashboard, views, search | |
| 9 | PWA, accountant access, permission audit, scenarios | **DEMO** |
| 10 | 2FA, backups, export, retention | **SAFE FOR REAL PATIENT DATA** |
| 11 | Prices, payments, clinic balances | |
| 12 | Invoices and full accountant portal | |
| 13 | Declarations | |
| 14 | Salaries and profitability | |
| 15 | Email and AI document reading | |

**Hard rule: no real patient data enters the system before Phase 10 is complete.** The demo runs on invented data.

---

## 2. Decisions where the SRS is unclear or contradictory

Defaults, chosen so work can start. Those marked **[CONFIRM]** need the laboratory owner's answer; see section 7.

### 2.1 Access and privacy

| # | Problem in the SRS | Decision |
|---|---|---|
| D1 | Employees see "all active jobs" (2.2) but only what they need (7.7). Patient name is not addressed. | Employees do **not** see patient name, patient reference or the free-text case description. They see job number, clinic, dentist, work type, job description, deadline, priority, and lab instructions written by the owner. **[CONFIRM]** |
| D2 | RLS filters rows, not columns. Sensitive columns in a shared table would leak through the API. | Sensitive fields live in **separate tables**: `job_patient_data`, `job_financials`, `lot_costs`. |
| D3 | A correction arrives with the dentist's text and photos, which employees may not see. They still need to know what to fix. | When returning a job to production, the owner writes a required **instruction for employees**. |
| D4 | "Their own jobs" (8.4) vs "own clinic's jobs" (scenario 8). | A dentist sees all jobs of their clinic, with a "Samo moji" filter. **[CONFIRM]** |
| D5 | Dentists see the current stage but no employee information. | Dentists never read `job_stages`. They get the stage name through `jobs.current_stage_name`. Lab-side actors appear to them as "Laboratorij". |
| D6 | The activity history contains payments, internal notes and employee names. | Each event carries visibility flags. Default is owner only. |
| D7 | Employees review their own activity (2.2) but cannot see archived jobs (7.1). | "Moja aktivnost" returns only job number, stage, date, and their own note and materials. It does not open the job. |
| D8 | Unclear whether dentists see files uploaded by the owner. | Dentist uploads are visible to their clinic. Owner uploads are private until the owner turns on "Podijeli s ordinacijom". |
| D9 | A self-registering dentist needs a clinic, but the clinic list is confidential. | They type the clinic name as text. The owner links or creates the clinic when approving. |

### 2.2 Jobs and production

| # | Problem in the SRS | Decision |
|---|---|---|
| D10 | Only four statuses, but inquiries can be rejected and jobs can be cancelled. | Keep the four. Add `closed_reason` (`rejected`, `cancelled`), `closed_at` and `archived_at`. Closed jobs leave the Kanban and stay searchable. |
| D11 | "Request additional information" has no status. | `needs_info` flag, plus a message to the dentist. The job stays UPIT. |
| D12 | Requested and expected completion date are mixed. | Two fields: `requested_date` (dentist) and `expected_date` (owner). Deadline = expected, otherwise requested. |
| D13 | Owner-created jobs need a dentist, but that dentist may have no account. | `dentists` is separate from user accounts. A record can exist without a login and be linked later. |
| D14 | "Prototype approval" is a stage in the example template, but also a separate process. | Template stages have a `kind`: `production` or `prototype_approval`. Employees cannot take an approval stage. |
| D15 | A dentist without an account cannot click Approve. | The owner can record an approval or correction on the dentist's behalf, with source (phone, email, in person). It is logged as entered by the owner. |
| D16 | Not defined what happens to work in progress when a correction arrives. | The active stage is **paused**. The employee sees "Čeka odluku vlasnika" and cannot complete it. See 4.4. |
| D17 | Returning to an earlier stage must not erase history. | Finished stages are never reopened. New rows are created with a higher `round`. |
| D18 | Can a correction be requested after GOTOVO or delivery? | Yes, until archived. After that the owner must restore the job first. **[CONFIRM]** |
| D19 | Direct handover: when does the stage start? | At assignment. Timestamps show how long a stage was open, not work time (SRS 20). No Start button. |
| D20 | Can stages run in parallel? | No. One active stage per job, enforced by the database. **[CONFIRM]** |
| D21 | "All eligible employees" but no eligibility rules. | Every employee can take every production stage. **[CONFIRM]** |
| D22 | Phase Kanban across templates could produce dozens of columns. | Group by stage name, ignoring case and extra spaces. The template editor suggests existing names. The board is read-only, because completing a stage requires a note. |

### 2.3 Materials, finance and language

| # | Problem in the SRS | Decision |
|---|---|---|
| D23 | Employees may create LOTs, but LOTs have a cost and employees may not see costs. | They enter material, LOT number, quantity received and expiry. Cost stays empty and the LOT is marked for review. It is usable immediately. **[CONFIRM]** |
| D24 | Material cost is wrong while a LOT has no price. | Show "Trošak nepotpun" with the LOTs concerned. Never treat a missing price as zero. |
| D25 | Expiry date recorded, but no behaviour defined. | Employees cannot select an expired LOT. The owner can allow an exception, which is logged. **[CONFIRM]** |
| D26 | Same LOT bought twice at different prices. | Quantity is added, and unit cost becomes the weighted average. |
| D27 | Demo scenario 8 needs accountant access, but invoices are scheduled after the demo. | Demo version: the owner uploads an existing invoice PDF with basic data; the accountant can list, filter and download. |
| D28 | "No email automation" (15), but invitations and password reset need email. | Account emails are allowed through a custom SMTP provider. The owner can also copy an invitation link and send it any way they like. |
| D29 | Interface language never stated; statuses are Croatian. | The interface is in **Croatian**. All text goes through one translation file. Code, database and commits are in English. **[CONFIRM]** |
| D30 | Patient name and reference are both optional, but the declaration must identify the patient. | Optional at job creation. At least one is required before a declaration can be generated (Phase 13). |

---

## 3. Technical foundation

### 3.1 Stack

- Next.js (App Router), React, TypeScript in strict mode, Tailwind CSS
- Supabase: Postgres, Auth, Storage. **EU region.**
- Zod for input validation
- Vitest for logic, pgTAP (`supabase test db`) for permissions and database functions, Playwright for the scenarios

Setup details to verify against current docs:

- Use Supabase **publishable and secret keys**, not the legacy `anon` / `service_role` keys, which are being retired.
- From Next.js 16 the session-refresh file is `proxy.ts` (earlier versions: `middleware.ts`).
- In server code verify users with `getClaims()` or `getUser()`. Never trust `getSession()` there.
- The secret key is used only in server-only modules, and only for account administration and scheduled jobs. Normal requests use the signed-in user's session so RLS applies.

### 3.2 Suggested structure

```
app/
  (auth)/            login, registration, invitation, password reset, pending approval
  (owner)/           dashboard, jobs, clinics, inventory, documents, more
  (employee)/        my jobs, available, notifications, profile
  (dentist)/         my jobs, new job, messages, documents, clinic
  (accountant)/      invoices, archive, downloads, profile
components/ui/       shared components
features/<domain>/   queries, actions, schemas, components per domain
lib/supabase/        browser, server and admin clients
messages/hr.json     all interface text
supabase/migrations/ supabase/tests/ supabase/seed.sql
tests/e2e/           one file per SRS scenario
```

### 3.3 Database conventions

- UUID primary keys; `created_at`, `created_by` on every table.
- Status values are English codes, translated in the interface: `inquiry` = UPIT, `started` = ZAPOČETO, `correction` = KOREKCIJA, `done` = GOTOVO.
- Money: `numeric(12,2)`. Quantities: `numeric(12,3)`. Never floats.
- Timestamps: `timestamptz`. Deadlines: `date`. "Today", "overdue" and "this month" are calculated in `Europe/Zagreb`.
- Nothing with history is hard-deleted. Materials, templates, users and clinics are deactivated.
- `job_events`, `audit_log` and `inventory_transactions` are append-only. Mistakes are fixed with a reversing entry.

### 3.4 Interface rules

- Employee screens are designed at 375 px width first. Touch targets at least 48 px. One main button per screen.
- Dates as `27.12.2026.`; decimal **comma** accepted in number fields (`2,5`). A dot must not silently change the value.
- Plain Croatian, no technical words. Errors say what happened and what to do.
- Every list has loading, empty and error states.
- Status is never shown by colour alone.
- Actions that are hard to undo ask for confirmation. Ordinary ones do not.
- Financial sections load closed every time, and the data is not requested until opened. Prices never appear on the main dashboard, in job lists or in notifications.

---

## 4. Core rules that must be exactly right

### 4.1 State changes go through database functions

Clients cannot directly update status, stage, assignment or stock columns. Each operation is one Postgres function running in one transaction. It checks role and state, makes the change, then writes the event, audit entry and notification.

`accept_inquiry` · `reject_inquiry` · `create_job` · `take_stage` · `take_over_stage` · `reassign_stage` · `complete_stage` · `mark_prototype_ready` · `approve_prototype` · `request_correction` · `resolve_correction` · `set_delivery_status` · `mark_delivered` · `archive_job` · `restore_job` · `receive_material` · `adjust_stock`

For every `security definer` function: set `search_path = ''`, check the caller's role **inside** the function, and revoke execute from `public` and `anon`.

### 4.2 Job and stage states

```
Job:    inquiry -> started -> done -> (delivered) -> (archived)
        inquiry -> closed (rejected)
        started / correction -> closed (cancelled)
        started or done -> correction -> started

Stage:  pending -> available -> in_progress -> completed       (production)
        pending -> awaiting_owner -> awaiting_dentist -> completed   (prototype approval)
        any active -> paused      (correction received)
        any unfinished -> superseded   (job returned to an earlier stage)
```

- Partial unique index: at most one stage per job in (`available`, `in_progress`, `awaiting_owner`, `awaiting_dentist`, `paused`).
- Completing the last stage sets the job to `done` and records `completed_at`.
- `jobs.current_stage_name` is updated by the same functions.
- Only `pending` stages can be edited, removed or reordered on a running job.

### 4.3 Taking and completing a stage

- **Take:** one conditional update, `... where id = $1 and status = 'available'`. Zero rows means someone was faster; show "Ovaj posao je upravo preuzeo/la {ime}."
- **Complete:** only the assigned employee (or the owner). In one transaction: save the required note, record materials, reduce stock, complete the stage, open the next one, apply the handover choice. If one LOT has too little stock, **nothing** is saved and the message names that LOT.
- A repeated request (double tap, bad connection) must not record materials twice. Use an idempotency key.
- **Take over:** reason required, offered as quick choices plus free text. The previous employee is notified.
- If the next stage is a prototype approval, the handover choice is not shown. After approval the following stage becomes available.

### 4.4 Corrections

1. The dentist submits a description and optional files. The job becomes `correction`, the active stage is paused, and the owner is notified.
2. The owner either:
   - **returns it to production**: picks a stage, writes the employee instruction (D3), optionally assigns someone. If it is the paused stage, it resumes. Otherwise unfinished stages become `superseded`, and new rows are created from the chosen stage to the end with `round + 1`;
   - **or declines it** with an explanation to the dentist. The job returns to its previous state.
3. Requests that arrive while one is open are added to the list. The job stays in `correction` until the owner has handled all of them.
4. If the job was already `done` or delivered, a new delivery record is started. The old one stays.
5. A correction during prototype review closes that review as "correction requested". A new approval round follows when that stage is reached again.

### 4.5 Stock

- `inventory_transactions` is the source of truth: `receipt`, `consumption`, `adjustment`, `reversal`. `material_lots.remaining_qty` is updated in the same transaction.
- Consumption uses `... where remaining_qty >= $qty`, plus a check constraint. Only the owner can go below zero, through `adjust_stock`, with a reason.
- Every consumption row stores job, stage, employee, material, LOT, quantity and time.

### 4.6 Numbering

Use a `counters` table with a row lock inside the creating transaction. Postgres sequences leave gaps when a transaction fails. The same mechanism serves jobs (`JOB-0001`, growing past 9999), and later declarations and invoices. Job numbers are given at submission, so rejected inquiries keep theirs.

### 4.7 Files

- Private buckets only: `clinic-files` (owner, dentists of that clinic), `internal-files` (owner, employees), `documents` (owner, plus specific access).
- Upload directly from the browser to Storage with resumable uploads. Do not send STL files through Next.js server routes; hosting platforms limit request size.
- Flow: create a pending record, upload, finalise. Clean up unfinished uploads daily.
- Download through short-lived signed URLs, created only after a permission check.
- Check extension and size. STL files often arrive with a generic MIME type, so do not reject on MIME type alone.
- Storage paths contain IDs only, never patient names or original file names.

### 4.8 Permission matrix

| Data | Owner | Employee | Dentist | Accountant |
|---|---|---|---|---|
| Jobs, basic data | all | started/correction, not archived | own clinic | no |
| Patient data | all | no | own clinic | no |
| Stages, notes, assignments | all | active jobs | no (stage name only) | no |
| Clinic files (STL, photos) | all | **no** | own clinic, shared only | no |
| Internal files and comments | all | active jobs | **no** | no |
| External comments | all | **no** | own clinic | no |
| Materials, LOTs, stock | all | yes, without cost or supplier | no | no |
| Prices, payments, costs, salaries | all | **no** | no | no |
| Invoices | all | **no** | own clinic, if enabled | read only |
| Declarations | all | no | own clinic, if shared | no |
| Users, audit log, settings | all | no | no | no |

An account that is `pending`, `rejected` or `deactivated` can read nothing except its own status. This is checked in the policies, not only at login, so deactivation takes effect immediately.

---

## 5. Data model

Main fields only. Created in the phase shown.

| Table | Purpose and key fields | Phase |
|---|---|---|
| `profiles` | user account: role, name, phone, status | 1 |
| `clinics` | name, address, OIB, contact, active | 1 |
| `dentists` | clinic, name, email, phone, optional `profile_id` | 1 |
| `invitations` | email, role, clinic, hashed token, expiry, used | 1 |
| `notifications` | recipient, type, job, read_at | 1 |
| `audit_log` | actor, action, entity, before/after, time | 1 |
| `counters`, `settings` | numbering, configuration | 1 |
| `work_types` | crown, bridge, All-on-4 ... | 2 |
| `production_templates`, `template_stages` | name, sequence, `kind` | 2 |
| `jobs` | number, clinic, dentist, work type, description, lab instruction, dates, priority, status, current stage name, closed/archived | 2 |
| `job_patient_data` | patient name, reference, case description | 2 |
| `job_stages` | job, name, `kind`, sequence, `round`, status, assignee, started/completed, note | 2 |
| `job_events` | job history: type, actor, details, visibility flags | 2 |
| `job_files`, `job_file_versions` | category, visibility; version, description, final mark, uploader, path | 3 |
| `stage_assignments` | from, to, reason, changed by, time | 5 |
| `materials` | name, category, manufacturer, unit, minimum stock, needs review | 6 |
| `material_lots` | material, LOT number, received, remaining, expiry, needs review | 6 |
| `lot_costs` | LOT, supplier, unit cost | 6 |
| `material_purchases` | supplier, LOT, quantity, price, date, attachment | 6 |
| `inventory_transactions` | LOT, type, quantity, job, stage, employee, reason | 6 |
| `external_comments`, `internal_comments` | two separate tables with separate policies | 7 |
| `prototype_reviews` | job, stage, round, result, by whom, source | 7 |
| `correction_requests` | description, status, owner instruction, target stage | 7 |
| `deliveries` | method, status, delivered at, confirmed by | 8 |
| `invoices` | clinic, number, dates, amount, PDF, source | 9 |
| `job_financials`, `clinic_prices` | price; price per clinic and work type | 11 |
| `payments`, `payment_allocations` | amount, method, date; split over jobs/invoices | 11 |
| `external_costs` | job, description, amount | 11 |
| `declarations` | number, version, data snapshot, PDF | 13 |
| `salary_records` | employee, month, amount, note | 14 |

---

## 6. The phases

### Phase 0: Project foundation

**SRS:** 1.3, 24, 27

**Build**
- Next.js project with strict TypeScript, linting, formatting, Tailwind
- Local Supabase through the CLI, plus a separate hosted demo project
- Base components: button, input, select, card, badge, bottom sheet, dialog, toast, empty state
- Croatian text file and helpers for dates, money and decimal comma
- Test setup for Vitest, pgTAP and Playwright, with CI running all three
- `CLAUDE.md` pointing to `SRS.md` and this file, with commands and the rules from 1.1; `PROGRESS.md`

**Done when**
- [ ] A fresh clone runs using only the README
- [ ] CI passes and a preview is deployed
- [ ] `2,5` parses to 2.5 and dates render as `27.12.2026.` in tests

---

### Phase 1: Accounts, roles and clinics

**SRS:** 2, 3, 8.1, 8.2, 22.1 to 22.3

**Build**
- Login, logout, password reset
- The first owner is created by a setup script, never through public registration
- Owner adds employees and the accountant; owner invites dentists by email or copied link
- Dentist self-registration, a "Čeka odobrenje" screen, approval or rejection with clinic linking
- Clinics and dentists: create, edit, deactivate; dentists without an account (D13)
- Four separate layouts with the navigation from SRS 3. Items for unfinished modules are hidden
- Notification bell and audit log foundation

**Watch out**
- Role and status are never taken from anything the user can edit, including `user_metadata`
- Registration always creates a pending dentist, whatever the request contains
- Invitation tokens are single-use, expire, and are stored hashed

**Done when**
- [ ] All four roles log in and land on their own home screen
- [ ] A pending dentist reads nothing through the interface **or a direct API call**
- [ ] Nobody can change their own role, status or clinic
- [ ] A deactivated user with an open session loses access on the next request
- [ ] Permission tests cover every table for every role

---

### Phase 2: Templates and jobs

**SRS:** 4, 5, 6, 14

**Build**
- Template editor: add, rename, remove, reorder, duplicate, choose stage kind
- Work types
- Owner creates a job (Method B): clinic, dentist, work type, template, dates, priority, patient data
- Stages are **copied** to the job; pending stages stay editable on that job
- Job numbering (4.6)
- Job card: overview, stages, history. Empty future sections are not shown
- Basic job list with default sorting: priority, then nearest deadline

**Watch out**
- On creation the first stage becomes active immediately
- Jobs without a deadline sort last within their priority

**Done when**
- [ ] A job can be created in under a minute with only the required fields
- [ ] Changing a template does not change existing jobs, and the reverse
- [ ] 20 jobs created at once get 20 consecutive numbers
- [ ] An employee API request cannot return patient data

---

### Phase 3: Files

**SRS:** 11, 4.3

**Build**
- Drag-and-drop and phone upload, several files at once, with progress and retry
- STL versions with description, uploader, time and "Konačna verzija" mark
- Photo gallery and general attachments
- Sharing switch for owner uploads (D8)
- Storage policies and signed downloads (4.7)

**Watch out**
- Supabase Free limits a file to 50 MB. Confirm real scan sizes with the lab; the paid plan raises the limit
- Test photos taken on an iPhone (HEIC)

**Done when**
- [ ] A large STL uploads on a mobile connection and survives a brief interruption
- [ ] An employee cannot list, open or download a clinic file, even knowing its ID or path
- [ ] A dentist from clinic A gets nothing from clinic B
- [ ] Old versions remain downloadable, and only one version is marked final

---

### Phase 4: Dentist inquiry

**SRS:** 4.1 Method A, 8.3, 8.4. **Scenarios 1 and 5**

**Build**
- Dentist home: job list with clear status and what is expected of them
- New job form in short steps, usable on a phone; the draft is kept if the page closes
- Owner inquiry list: accept (template, expected date, priority, lab instruction), reject with reason, ask for information
- Dentist answers an information request and can edit the inquiry **until** it is accepted
- Notifications in both directions

**Watch out**
- The clinic comes from the dentist's account, never from the form
- Next to the job description show: "Ne upisujte ime pacijenta ovdje", because employees see that field

**Done when**
- [ ] Playwright passes scenarios 1 and 5
- [ ] Accepting twice (two tabs) creates one set of stages
- [ ] Employees never see inquiries

---

### Phase 5: Production by employees

**SRS:** 7, 15.1. **Scenario 2**

**Build**
- "Moji poslovi" as home screen, "Dostupni poslovi" as second tab, and a way to browse all active jobs
- Take, complete with note, hand over to queue or colleague, take over with reason
- Quick phrases for notes, set by the owner, to reduce typing
- Owner assigns and reassigns any stage
- Assignment history on the job card; "Moja aktivnost" (D7)
- Notifications for assignment, handover and reassignment

**Watch out**
- Follow 4.3 exactly. This is the part used most, often with wet hands and poor signal
- An unsent completion form must survive a page refresh
- Refresh lists when the app returns to the foreground

**Done when**
- [ ] Two simultaneous "Preuzmi" requests give exactly one winner (automated test)
- [ ] A double tap on "Završi fazu" completes once
- [ ] Taking a job is at most two taps from the home screen
- [ ] Nothing in the interface looks like a timer
- [ ] Reassignment history shows who, from whom, when and why

---

### Phase 6: Materials and LOTs

**SRS:** 12. **Scenario 7**

**Build**
- Material catalogue, LOTs, purchases with optional document
- Material step inside "Završi fazu": material, LOT, quantity; several rows; "Nije korišten materijal" as an explicit choice
- Recently used materials first; LOTs with nearest expiry first
- Employee adds a missing material or LOT; owner review list
- Owner stock view, history by job and stage, low-stock notification, adjustments with reason
- Material cost per job, owner only, with "Trošak nepotpun" (D24)

**Watch out**
- Always show the unit beside the quantity
- The owner corrects a wrong entry with a reversal, not an edit

**Done when**
- [ ] Playwright passes scenario 7
- [ ] Two simultaneous uses of the last quantity cannot make stock negative
- [ ] A failed row leaves stage, stock and history unchanged
- [ ] For every LOT, the sum of transactions equals the remaining quantity
- [ ] An employee API request cannot return cost or supplier

---

### Phase 7: Communication, prototypes and corrections

**SRS:** 9, 10, 15.2, 15.3. **Scenarios 3 and 4**

**Build**
- Two comment threads on the job card. For the owner they must look clearly different, with the audience named on the send button: "Pošalji doktoru" and "Pošalji zaposlenicima"
- Dentist "Poruke": all conversations with unread marks
- Owner marks a prototype ready; dentist approves or requests a correction
- Correction flow from 4.4, including declining and recording on the dentist's behalf (D15)
- Full approval and correction history

**Watch out**
- Sending an internal note to the dentist is the worst likely user mistake here. Never use one box with a switch
- Notification text contains no patient names

**Done when**
- [ ] Playwright passes scenarios 3 and 4
- [ ] Tests cover a correction during production, during prototype review, and after completion
- [ ] A second correction while one is open is not lost
- [ ] A dentist cannot read internal comments, nor an employee external ones, through the API

---

### Phase 8: Completion, delivery, overview

**SRS:** 13, 15.4, 16.1, 16.3, 17, 21. **Scenario 6**

**Build**
- Delivery method and status, "Označi kao isporučeno", archive and restore
- Owner dashboard as in SRS 16.1. Every number opens the matching filtered list
- Views: status Kanban, phase Kanban (D22), table with filters and sorting, calendar
- Search over all fields in SRS 21.1, ignoring diacritics (`Zivkovic` finds `Živković`)
- Daily deadline check: approaching (2 days by default, adjustable) and overdue

**Watch out**
- One deadline notification per job per event, not one every day
- If the owner changes the deadline, the check starts again
- Kanban drag and drop is not included, because each move has its own required data

**Done when**
- [ ] Playwright passes scenario 6
- [ ] A finished job disappears from employee lists immediately
- [ ] Lists and search stay fast with 5,000 generated jobs
- [ ] No amount of money appears on the dashboard

---

### Phase 9: Demo readiness

**SRS:** 24, 26. **Scenario 8**

**Build**
- Installable PWA with icon and update handling. Do not cache job data or files on the device
- Simple accountant access: owner uploads an invoice PDF with its data; accountant lists, filters and downloads (D27)
- Permission audit: a test calling every table, function and bucket as every role, compared with matrix 4.8
- Demo data: 1 owner, 5 employees, 3 clinics, 5 dentists, 1 accountant, 25 jobs in varied states, all invented
- One-command demo reset
- Test on real Android and iPhone devices

**Done when**
- [ ] All 8 scenarios pass automatically **and** by hand on a phone
- [ ] The permission audit has no differences from the matrix
- [ ] Someone who has never seen the app takes and completes a stage without help
- [ ] **DEMO: present to the owner and collect the answers from section 7**

---

### Phase 10: Ready for real data

**SRS:** 22, 23. **Must be finished before the first real patient**

**Build**
- Two-factor login for the owner, enforced on the server, with a recovery procedure
- Separate production project on a paid plan
- Daily database backup **and separate file backup** to another provider or account. Supabase database backups do not contain Storage files
- Backup log and an alert when a backup fails or is missing
- Export: Excel for records, ZIP for complete jobs, with filters from SRS 23.2
- Retention settings per category, notice before expiry, controlled deletion with confirmation. No default periods until confirmed
- Error monitoring without patient data; login rate limits; security headers

**Outside the code (owner with an adviser)**
- GDPR: processing records, contracts with hosting providers, privacy notice, impact assessment if needed
- Agreement on who maintains the system and responds to problems

**Done when**
- [ ] A complete restore, **database and files**, has been carried out and written down step by step
- [ ] A deliberately failed backup triggers the alert
- [ ] The owner cannot reach any data without the second factor
- [ ] Exports contain only what the user's role may see

---

### Phase 11: Prices, payments and balances

**SRS:** 18.1, 18.2, 18.4 to 18.8, 16.2, 20.3. **Needs answers Q9, Q10 and Q11**

**Build**
- Price list per clinic, suggested price on the job, manual override
- External costs per job
- Payments: partial, combined, split over several jobs or invoices; cancellation by reversal
- Clinic financial profile, designed for the phone
- Closed financial section on the dashboard, with automatic closing after inactivity

**Watch out**
- Changing a price list never changes existing jobs
- Payment status is calculated from payments, never set by hand
- Money received above the outstanding amount stays as the clinic's credit
- The phone view shown to a dentist must contain only that clinic's data and **no** cost or margin
- **Cash without an invoice in the app (SRS 18.5):** each such payment needs a field for the number of the invoice issued elsewhere, or the status "Račun još nije izdan", and appears on a list for the owner to resolve. The app must not become a record of sales without invoices. Confirm the procedure with the accountant before building it

**Done when**
- [ ] Tests cover partial, combined, excess and reversed payments
- [ ] Total owed always equals job values minus allocated payments
- [ ] The permission audit is extended and passes

---

### Phase 12: Invoices and accountant portal

**SRS:** 18.3, 18.9. **Blocked until Q8 and Q9 are answered**

**Background to verify with the accountant**
- Croatian VAT-registered businesses have had to issue and receive e-invoices for domestic business transactions since 1 January 2026. Businesses outside the VAT system must also issue them **from 1 January 2027**
- The lab's customers are clinics, meaning businesses. A PDF made by this app is therefore very likely **not** a valid invoice by itself
- Source: Porezna uprava, Vodič kroz Fiskalizaciju 2.0, https://porezna-uprava.gov.hr/hr/vodic-kroz-fiskalizaciju-2-0/8149

**Choose one**
- **A, recommended first:** the app prepares the data; the invoice is issued in the existing invoicing service or the Tax Administration's free MIKROeRAČUN (for businesses outside VAT); its number and PDF are stored in the app
- **B:** the app issues e-invoices through the API of an authorised intermediary. Choose the provider first, then plan this as its own project

**Build**
- Invoice from one or several jobs, according to A or B; archive; due dates; overdue warnings
- Accountant portal with the exports she needs; dentist access to invoices if enabled

**Watch out**
- Issued invoices are never edited or deleted, only corrected through the legally defined procedure
- The invoice stores a copy of customer data as it was on the day of issue
- Invoice text must not include the patient's name unless the accountant confirms it is needed

**Done when**
- [ ] The accountant has checked real examples and confirmed the procedure in writing
- [ ] She can find and download a full month without help

---

### Phase 13: Declarations

**SRS:** 19. **Blocked until Q6 and Q7 are answered**

**Background to verify with a regulatory adviser**
- Dental prosthetics made to order are normally "custom-made devices" under Regulation (EU) 2017/745 (MDR). The document in question is probably the statement under **Annex XIII**
- Annex XIII expects, among other things: manufacturer name and address, device identification, that it is intended for one particular patient identified by **name, acronym or numerical code**, the prescribing person, the specific characteristics from the prescription, and conformity with the Annex I requirements
- The statement must be kept for at least **10 years**, and at least **15 years** for implantable devices
- Text: https://eur-lex.europa.eu/eli/reg/2017/745/oj

**Build**
- Document template based on the lab's existing declaration and confirmed text
- Automatic data from the job, including materials and LOTs from consumption records
- A check before generation that lists what is missing, with a link to fix it
- Numbering, PDF, archive, sharing with the clinic

**Watch out**
- A generated declaration stores a full copy of its data and never changes
- After a correction a **new version** is issued; the old one stays, marked as replaced
- LOTs used in stages that were later repeated: the owner confirms which ones are in the final product

**Done when**
- [ ] A generated declaration matches an approved real example
- [ ] It cannot be generated without a patient identifier or with an unreviewed LOT
- [ ] From a LOT number the owner can find every job and declaration that used it

---

### Phase 14: Salaries and profitability

**SRS:** 20. **Needs answer Q12**

**Build**
- Monthly salary records, owner only
- Monthly result: revenue, materials, salaries, external costs, margin
- Clear switch between "Fakturirano" and "Naplaćeno"; Excel export

**Watch out**
- Zero revenue: show "–" for margin, not an error
- Show which month a cost belongs to, and mark months with incomplete material costs
- State on the screen that this is an internal estimate, not accounting
- No overhead categories and no work-time calculations (SRS 20)

**Done when**
- [ ] A month calculated by hand gives the same result
- [ ] No other role can reach any of this data through the API

---

### Phase 15: Automation

**SRS:** 12.6, 25 Phase 3

**Build, in this order, each separately**
1. Email notifications with user preferences and a sent history. No patient data in emails, only a link
2. Email templates
3. AI reading of supplier invoices: suggested values, owner compares them with the document and confirms, only then is stock changed
4. Further reports, only those the owner asks for

**Watch out**
- Only supplier documents go to the AI service, never patient files
- Uncertain values are highlighted; nothing is saved without confirmation

**Done when**
- [ ] A failed email does not block any work in the app
- [ ] On 20 real supplier documents, every wrong value could be corrected before saving

---

## 7. Questions for the laboratory

Ask at the demo at the latest. Development through Phase 9 continues with the defaults.

| # | Question | Default until answered | Affects |
|---|---|---|---|
| Q1 | May employees see the patient's name or code? What do they use now to tell cases apart? | No | D1, before real use |
| Q2 | Should a dentist see jobs of colleagues in the same clinic? | Yes | D4 |
| Q3 | Do two people ever work on different parts of one job at the same time? | No | D20, costly to change later |
| Q4 | Can everyone do every stage? What are the real templates? | Yes; SRS examples | D21, Phase 2 |
| Q5 | May an employee-entered LOT be used before review? Are expired LOTs blocked? | Yes; yes | D23, D25 |
| Q6 | Please provide a current declaration. Who confirms its text? | None | Phase 13 |
| Q7 | How long is each type of record kept? Which products count as implantable? | No automatic deletion | Phases 10, 13 |
| Q8 | Is the lab in the VAT system? What does it issue e-invoices with now? | None | Phase 12 |
| Q9 | What exactly does Svjetlana need, and in which format? | List and PDF | Phases 11, 12 |
| Q10 | How are cash payments documented today? | See Phase 11 | Phase 11 |
| Q11 | Payment terms, and which debt is settled first? | Owner chooses | Phase 11 |
| Q12 | Are salaries entered as gross or total employer cost? | None | Phase 14 |
| Q13 | How big are typical STL files, and how many jobs are there a month? | 100 MB limit | Phase 3, hosting cost |
| Q14 | Are corrections after delivery normal? Are they charged? | Allowed, not charged | D18, Phase 11 |
| Q15 | Is the Croatian interface right for everyone, including dentists? | Yes | D29 |

**Q1, Q3 and Q13 are worth a phone call before Phase 2.** They shape the database and are the most expensive to change later.

---

## 8. Coverage check

| SRS section | Phase |
|---|---|
| 2 Roles, 3 Navigation | 1, audited in 9 |
| 4 Jobs, 5 Statuses, 6 Templates | 2, 4 |
| 7 Employees | 5 |
| 8 Dentist portal | 1, 4, 7 |
| 9 Prototypes, 10 Communication | 7 |
| 11 Files | 3 |
| 12 Materials | 6; AI reading in 15 |
| 13 Delivery | 8 |
| 14 Priorities and deadlines | 2, 8 |
| 15 Notifications | 1, 4 to 8 |
| 16 Dashboard, 17 Views | 8; finance in 11, 14 |
| 18 Finance | 9 (invoice upload), 11, 12 |
| 19 Declarations | 13 |
| 20 Salaries and profitability | 6 (materials), 11 (external costs), 14 |
| 21 Search and archive | 8 |
| 22 Security, GDPR | 1 onward, 10 |
| 23 Backup and export | 10 |
| 24 Responsive, PWA | every phase, 9 |

| Demo scenario | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Phase | 4 | 5, 6 | 7 | 7 | 4 | 8 | 6 | 9 |
