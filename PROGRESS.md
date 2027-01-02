# PROGRESS

Current state of the build. Updated at the end of every phase (BUILD_PHASES 1.1 rule 6).

| Phase | Result                               | State                                                                                                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Project runs, deploys, and tests run | **Built. CI and the preview are still open**: the owner sets up GitHub, Supabase and Vercel after Phase 1.                                                                                                                                                                                                                                      |
| 1     | Login, roles, clinics, approval      | **Built and tested on this machine.** On the real Supabase project, creating the owner, invitations and signing in as every role worked (2026-12-27). Registration, e-mails and password reset have not run there.                                                                                                                              |
| 2     | Templates, jobs, job numbers         | **Built and tested on this machine.** Uses the defaults for Q1 and Q3. On the real project jobs were created and the job card was used as part of the file check; its other screens have not run there.                                                                                                                                         |
| 3     | Files: upload, versions, sharing     | **Built and tested, on this machine and against the real Supabase Storage** (2026-12-27). Not tried: a real phone, files near the size limit.                                                                                                                                                                                                   |
| 4     | Dentist inquiry                      | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**. Not tried: a real phone.                                                                                                                                                                                                  |
| 5     | Production by employees              | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**, nor is Phase 4's. Not tried: a real phone.                                                                                                                                                                                |
| 6     | Materials and LOTs                   | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**, nor are those of Phases 4 and 5. Not tried: a real phone, the real Storage for documents.                                                                                                                                 |
| 7     | Messages, prototypes, corrections    | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**, nor are those of Phases 4, 5 and 6. Not tried: a real phone.                                                                                                                                                              |
| 8     | Delivery, archive, overview          | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**, nor are those of Phases 4 to 7. Not tried: a real phone.                                                                                                                                                                  |
| 9     | Invoices, PWA, audit, demo           | **Built and tested on this machine** (2026-12-28). **Three of its "Done when" items are open** and need people: the scenarios by hand on a phone, a first-time user, the demo to the owner. Its migration is not applied either.                                                                                                                |
| 10    | 2FA, backups, export, retention      | **Built and tested on this machine** (2026-12-28). **Not finished:** the production project, the backup storage and its schedule, the restore on the real Supabase, a monitoring service and the paperwork are the owner's. **No real patient data until they are done.** Its five migrations are not applied either.                           |
| 11    | Prices, payments, balances           | **Built and tested on this machine** (2026-12-29). Uses the defaults for Q9, Q10, Q11 and Q14; the way cash is documented is still to be confirmed with the accountant. Its migration is not applied either.                                                                                                                                    |
| 12    | Invoices from jobs, accountant month | **Built and tested on this machine** (2026-12-29; since 2026-12-30 an invoice is made from an "obračun"), **without fiscalisation, as the owner said.** **Both "Done when" items are open** and need the accountant: the procedure confirmed in writing, and a month downloaded without help. Its migration is not applied either.              |
| 13    | Declarations                         | **Built as the owner described it on 2027-01-02, tested on this machine, pushed and its migration applied the same day** ("The declaration", below): "Preuzmi izjavu" beside an invoice, printed on the owner's form. Smaller than BUILD_PHASES' Phase 13: no stored copy, no versions, no sharing with the clinic, no check before it is made. |
| 14    | Salaries, monthly result             | **Built and tested on this machine** (2026-12-29), as the owner described it: "Zaposlenici" with salary, working time and amount paid out typed by hand each month. **Q12 is not answered**: the application does not say what "Plaća" is. Its migration is not applied either.                                                                 |
| 15    |                                      | Not started, not approved.                                                                                                                                                                                                                                                                                                                      |

## Instructions from the owner for the next phases (2026-12-28)

Given while Phase 10 was being built. They are the owner's words and they win over the
SRS and over BUILD_PHASES where the two differ.

- **Phases 11 and 12 are approved** ("go phase 11", "go phase 12"), after Phase 10, in order.
- **No fiscalization.** "Do not do fiscalization, accountant only needs to see the list of
  invoices (when job is done owner creates invoice and that invoice needs to be visible on
  the accountant side). Accountant have their own accounting software and they enter
  invoices manually." So: nothing is sent to the tax authority and no fiscal code is made;
  the owner creates the invoice when a job is done; the accountant reads the list of
  invoices and types them into their own software.
- **Phase 13 (declarations): wait for the template.** "For phase 13 i will send you
  template for declaration later on." The declaration is not designed before it arrives.
- **Phase 14 is approved** ("go phase 14"), with this shape: "owner needs to have Employees
  window and there he can configure salary, their working time and amount paid out, he
  will enter values manually each month." So: one screen of the owner's, per employee and
  month, three values typed by hand (salary, working time, amount paid out). Nothing is
  calculated from the production data, and employees see none of it (SRS 7.3, D2).

## Ordered by the owner on 2026-12-30

Two features, asked for while the obračun was being built, and then ordered ("continue
with stuff i told u to do previously"). The owner's words and answers are below.

**State (2026-12-30, evening): both are built, tested and LIVE on the demo.** On the
owner's yes for that run ("Push + migrations + new demo"): the four migrations
`20270116100000_statements.sql` to `20270119100000_invoice_emails.sql` were applied to
the hosted project `gkbahrrcbdfhziwlznpr`, the commits were pushed, and the demo there
was emptied and made again (34 jobs, the partner laboratory, the visitor
`gost@lab.test`, four open obračuni, one invoice shown as e-mailed). The types file was
generated again from the hosted project: the same content as the hand-extended one.
Checked on the real Data API: the visitor's session is read-only
(`request_is_read_only` true, the owner's false), it reads the 34 jobs and the
obračuni, and its calls of functions that write are refused with `25006`, so Supabase's
Data API does pick up `pgrst.db_pre_request`. **Still the owner's to do:** the Vercel
settings `DEMO_VIEWER=on` and `DEMO_URL=/demo` (without them the partner's "Demo" button
is not shown and `/demo` is not found), and Resend's `RESEND_API_KEY` and `EMAIL_FROM`
(without them "Pošalji e-poštom" is hidden). The demo reset was run step by step with
the guards of `scripts/demo/guard.mjs` (the linked project, demo logins only), because
`npm run demo:reset` itself wants a keyboard.

**1. A profile for partner laboratories.** "Add another profile (beside Dentist,
Accounting, Zaposlenik and Owner) that has generally everything same as dentist with
different names for buttons. That profile will be given to another laboratories so they
can order work from each other … (that one will have no patient mandatory) … They also
need to have Poslovi, Novi upit (without patient), Poruke, Ordinacija (just change name to
laboratory and there they should see all work amounts (money)), and Profile. They should
also have button called Demo, when they click demo they are forwarded to Owner page (with
dummy data, they cannot delete, edit or create anything) … so they see what this platform
could offer to them and they might convert to paying customer."

Answers to the questions asked:

- A partner laboratory is stored like a clinic that is marked as a laboratory, so
  inquiries, files, messages, prices, obračun and R1 work for it unchanged: **"ok"**.
- Names: "Ordinacija" becomes "Laboratorij", and "Doktor" becomes "Kontakt osoba":
  **"yes that one"**.
- The patient: **"optional but it will be extremely rare that they insert patient"**. So
  the field is shown as optional for a partner laboratory, and an obračun of a partner
  laboratory may hold any of its jobs (proposed with the question; not contradicted).
- What they see of money: **"same as dentist"** (the page with the debt per job, the
  obračuni and the invoices).
- They get an account by the owner's invitation, as dentists do: **"yes"**.
- The "Demo" button: **"your recommendation"**, which was: it opens the separate demo site
  signed in as a view-only owner, and the database refuses every change that account
  tries. The dummy data never share a database with a real laboratory's data.

What was built (decisions P359 to P366, in the table at the end of "Decisions made in
Phase 14"):

- **A partner laboratory is a clinic marked as one** (`clinics.kind`, the field "Vrsta"
  of the owner's form of a clinic). Its people are invited as dentists are and get the
  dentist's five pages with a laboratory's words: "Partnerski laboratorij" as the role,
  "Laboratorij" for "Ordinacija", "Kontakt osoba" for "Doktor", on the pages, in the
  history of a job, in the messages and on the invitation. The owner's side says the same
  about such a clinic (the list of clinics, its page, a job's card, "Novi posao", "Novi
  obračun", the list of obračuni).
- **The patient is optional for a laboratory**: the step of the inquiry can be passed
  empty, the owner's "Novi posao" and "Ispravi" do not ask for it, and the database
  agrees (`private.require_patient` lets a laboratory's job through; a clinic's job still
  needs one). Any jobs of one contact person go on one obračun.
- **Money as a dentist sees it**: "Laboratorij" shows what is owed per job, the obračuni
  (without a patient line) and the invoices, with the purchase order.
- **The button "Demo"** (the header of a partner laboratory's pages, when `DEMO_URL` is
  set) leads to the page `/demo` (it exists only where `DEMO_VIEWER` is `on`), whose
  button "Uđi u demo" signs the browser in as `gost@lab.test`: an owner that reads what
  an owner reads, with a notice on every page, and whose every change the database
  refuses ("Ovo je demo: ovdje se ništa ne može mijenjati."). How: the Data API calls
  `public.before_request()` at the start of every request, and for an account marked
  `profiles.view_only` that makes the request's transaction read-only. Nothing is decided
  per table or function, so a later migration cannot forget it. The page lets nobody in
  unless the database confirms that the session it just made is read-only.
- The demo has **34 jobs**: three of the partner laboratory "Laboratorij Partner Demo"
  (contact person `partner@lab.test`): a finished one and one in production, both without
  a patient and together on the obračun O-7, and an inquiry. The role menu has a fourth
  account for it. Every local stack also has the visitor `gost@lab.test`.

Tests: `npm run check` pass (675 unit tests); `npm run test:db:lite` 37 files (two new:
`340_partner_laboratory`, 31 tests, and `350_demo_viewer`, 27; the audit `900` knows the
new column, the new functions and that `before_request` is the one function a visitor's
request runs); browser tests, the whole suite on desktop and phone: **316 passed, 39
skipped** (new: `partner-laboratory.spec.ts`: the partner's inquiry without a patient,
"Laboratorij" with the debt and the obračun and no word of a clinic, the Demo from the
button to a refused change, a script with the visitor's own session). Run with
`PORT=3100 LITE_PORT=54521`, beside the owner's own `npm run local`. On the real Data API
of a second local stack, as the visitor: every read of the owner's answered, every write
refused with `25006`, the password change refused, the owner unaffected. All 38 pages of
the owner opened as the visitor: no error, the notice on each, nothing reported.
**Not verified:** anything on the hosted project (the migrations are not there; whether
Supabase's Data API there picks up `pgrst.db_pre_request` as its documentation says is
seen only then, and the page `/demo` refuses everybody until it does);
a real phone. (`npm run backup:rehearse` was run with the next feature and passed.)

**2. Sending invoices by e-mail from "Računi".** "In owner-finances-racuni you need to add
button that lets them select invoices and then pdf of those invoices is sent to email
address of their choosing."

- The e-mail service: **"we will connect resend later"**. Until its key exists the button
  is not shown (working rule 9).
- The PDFs go as attachments: **"pdf as attachments yes"**.
- **"only r1 invoices"**: never an obračun.
- The address: **"no suggestions (or add button that lets you add email so its quick
  autofil if its going to be used a lot similar to add brza napomena"**: saved addresses
  the owner manages, like the quick notes.
- A fixed Croatian text with the invoice numbers and an optional note of the owner's:
  **"yes"**.
- A record of who sent which invoice where: **"sure (would be useful to see which invoice
  was already sent so that owner doesnt select duplicates)"**: each invoice shows that it
  was sent, when and to which address.

What was built (decisions P367 to P373, in the same table):

- **On "Financije", "Računi"** every R1 invoice that stands and has its PDF has a box
  "Odaberi za slanje e-poštom". With something ticked, a bar that stays in view says
  "Pošalji N računa e-poštom" and "Poništi odabir". The form shows the chosen invoices,
  takes ONE address, offers the saved addresses for one press, has "Spremi adresu" for
  the typed one and "Ukloni" for a saved one, and an optional note. It warns when a
  chosen invoice has gone out before ("Već poslano: …").
- **The message**: the subject names the invoices, the text is fixed ("Poštovani, u
  privitku vam šaljemo račun …"), the owner's note under it, the laboratory's name as on
  its invoices, and each PDF attached as `Racun-12-2027.pdf`. No amount, job or patient
  is in the text.
- **The record**: beside each invoice "Poslano 30.12.2026. na ured@… i još 2 puta". Three
  new tables, the owner's alone and append-only; the accountant, dentists and employees
  read nothing of them.
- **Hidden until Resend is connected**: without `RESEND_API_KEY` and `EMAIL_FROM` no
  box, no bar and no read of the new tables (working rule 9). `npm run local` and the
  browser tests set them to the local stack's stand-in, which sends nothing.
- The demo has one saved address (`knjigovodstvo@lab.test`) and one invoice shown as
  sent to it; no e-mail left for it.

Tests: `npm run check` pass (692 unit tests: the sender against a stand-in `fetch`, the
text of the message, the form's rules); `npm run test:db:lite` **38 files, 3,083 tests**
(new: `360_invoice_emails`, 66; the audit `900` has the three tables and six functions);
browser tests, the whole suite on desktop and phone: **319 passed, 40 skipped** (new:
`invoice-email.spec.ts`: two invoices ticked and
sent, the stand-in holds ONE message with two PDFs and the right text, "Poslano" on both
rows, a refused message told inside the form and recorded as failed, the next press goes
through, saving and removing an address; the accountant sees nothing on screen or with
a script). The demo's list and the form were looked at on a desktop and at 375 px. `npm run backup:rehearse` after all four
migrations: 17 checks passed, 55 tables backed up and restored identical.
**Not verified:** a real e-mail through Resend (there is no key: the request's shape
follows Resend's documentation of `POST /emails` as read on 2026-12-30, and is tested
only against the stand-in); anything on the hosted project; a real phone.

**3. Logos (asked for in the evening of 2026-12-30).** "In owner-postavke-podaci za racun
add png so user can input Logo of their company do the same in settings for narudzbenice
(so dentist can create them from R1 invoice provided)." Built on the owner's standing
yes of that evening ("Yes, push and apply it too", asked for this feature by name).

- **The laboratory's logo**: on "Postavke", "Podaci za račun" a second card, "Logo na
  računima", with "Učitaj logo" / "Zamijeni logo" and "Ukloni logo". It is drawn at the
  top right of every invoice made in the application from then on; the name and address
  beside it break their lines to keep clear of it. Invoices that exist keep their PDF.
- **A clinic's logo**: on the dentist's "Ordinacija" (and a partner laboratory's
  "Laboratorij"), above the list of invoices, the card "Logo na narudžbenicama". It is
  drawn at the top right of the purchase orders the clinic makes with "Kreiraj
  narudžbenicu", and of the ones made before when they are downloaded again.
- A PNG up to 5 MB is taken; the browser makes it no larger than 600 × 240 pixels and
  stores that (1 MB at most, a fourth private bucket, `logos`).
- The demo has both: the application's own icon as the laboratory's logo (on its
  invoices) and as the logo of "Ordinacija Demo".

Decisions P374 to P378 are in the same table. Tests: `npm run check` pass (698 unit
tests: the limits against the migration, the logo on the PDF, a broken picture left
out); `npm run test:db:lite` **39 files, 3,135 tests** (new: `370_logos`, 52; the audit
`900` has the table, the four functions and the fourth bucket); browser tests, the whole
suite on desktop and phone: **323 passed, 40 skipped** (new: `logos.spec.ts`: the owner
puts a logo in place and the invoice made next has one picture on its page; a file that
is no PNG is refused; a dentist's logo is on the purchase order and gone from it after
"Ukloni logo"; other clinics and roles read none); `npm run backup:rehearse` 17 checks,
56 tables and 13 files (the two logos among them) restored identical.
Looked at: an invoice with a square logo, one with a wide logo and a very long name,
and the two cards on a desktop and at 375 px. **Not verified:** a real phone; a logo
with unusual PNG features is covered by the browser writing it out again, which was
tried with Chromium only.

**On the hosted demo project (2026-12-30, late evening):** `20270120100000_logos.sql`
applied to `gkbahrrcbdfhziwlznpr` on that yes (the dry run named this project and this
one file), and `npm run db:types:remote` gave the file that was already committed, to
the letter. The demo there was made before this feature and was not made again (a new
reset needs a new yes), so it has **no logo yet**: the owner's and the dentist's cards
there say "Logo još nije učitan." until somebody uploads one. Nothing of logos was tried
on the hosted project by hand or by a test.

**4. Before real users (2026-12-31).** "Okay now remove demo, bring back 2FA and tell me
how to setup resend. The app is heading for production and will be tested out by real
users tomorrow, (remove in navbar the account toggle)."

- **The "Uloga" menu is removed**: the folder `features/demo-switch`, its three uses (the
  header of every role, "Čeka odobrenje", "Dva koraka"), its texts, its lines in the
  guard test, `.env.example` and `npm run local`. `DEMO_SWITCHER` means nothing now.
- **The owner's second step is on again**: `OWNER_SECOND_STEP = true` and
  `20270121100000_second_step_on.sql`. Phase 10's "the owner cannot reach any data
  without the second factor" holds again.
- **"Remove demo"**, asked what it covers, the owner answered: "all this demo data can be
  linked to demo accounts you dont need to delete them. We will create production
  accounts later", and for the partner laboratories' "Demo" button: "Hide it, keep the
  code". So nothing of the demo was deleted, here or on the hosted project; the button
  stays hidden where `DEMO_URL` is not set (it is not set on Vercel). So that the button
  can work again one day beside the second step, its read-only visitor is not asked for
  one (P380).
- Resend: explained to the owner in the conversation; OWNER_TODO section 5 has the steps.

Tests with the second step on: `npm run check` pass (695 unit tests); `npm run
test:db:lite` **39 files, 3,141 tests**; browser tests, the whole suite: **330 passed, 33
skipped** (the tests of the second step run again).

**The owner then said the platform is to be a SaaS** ("I will have multiple dentists,
multiple laboratories this isnt one off project it will be SaaS") **and asked for a
public website, a system administrator and no self-registration.** Told that the
platform holds one laboratory per database, the owner chose **"Build multi-laboratory
first"** (no real users until it is built and tested; a plan first, for approval), with:
the administrator sees accounts only; accounts are created by invitation link; the
owner keeps inviting and deactivating the laboratory's own people.

**5. Website, closed registration, system administrator (2026-12-31).** The plan of five
steps (1 website and closed registration, 2 system administrator, 3 laboratories as
tenants, 4 proof of separation, 5 the demo becomes laboratory one) was put to the owner
with two questions. The answers: "1 clinic is usually connected to several laboratories
and 1 laboratory is connected to several clinics. Clinic should have 1 account and see
all jobs from all labs from 1 account." and "i approve everything, start (we will
connect resend later)". **Steps 1 and 2 are built; steps 3 to 5 are not started**: their
design is to be put to the owner first.

- **The public website is `/`** (`features/site`, `app/page.tsx`): one page in Croatian,
  prepared at build time, reading no session and nothing from the database. Its header
  holds "Prijava" (to `/prijava`) and "Registracija", which opens a message to
  `info@aidea-systems.com` (`lib/site.ts`): nobody registers by themselves. It says only
  what the application does today (the path of a job, who sees what, what is built in)
  and shows an example job with invented values. Headings in Newsreader, loaded by
  `next/font` and served from the application. It is the one page search engines may
  list (`app/robots.ts`, and `robots` in its metadata).
- **`/ulaz` sends a signed-in person on** (to the home of the role, the waiting page, the
  second step), as `/` did before. The proxy sends a signed-in visitor from `/` and from
  the sign-in pages to `/ulaz`; the installed application starts there too.
- **Self-registration is closed**: the page `/registracija`, its form, its action, its
  schema and its texts are removed, and the login page says whom to write to. The
  database still makes a waiting dentist of a login made at the Auth service directly,
  and the owner (and the administrator) still approves or rejects such an account. To
  close that door as well, sign-ups are switched off in Supabase (OWNER_TODO).
- **The system administrator** is the role `admin` (`20270122100000_admin_role.sql`,
  `20270122110000_system_admin.sql`): its own area `/admin` with "Korisnici" (every
  account and invitation, the owners' included), "Ordinacije" (the list, and "Nova
  ordinacija"), "Obavijesti" and "Profil" with the devices of the second step. It reads
  `profiles`, `clinics`, `dentists`, `invitations` and its own notifications, and nothing
  else: no job, patient, file, price or invoice. It shares the six account functions
  with the owner; only it invites an owner and deactivates one; nobody is invited as an
  administrator. One is made by `npm run setup:admin` alone, which asks for the password
  at the keyboard. It signs in in two steps, as the owner does.
- An owner no longer reads an administrator's account, nor an invitation that makes an
  owner.

- **The website was made again on 2026-12-31** (the owner: "i added taste skills,
  emilkowalski and impeccable use those skills to recreate front page, its ugly right
  now, user needs to see advantages of this platform within 5s of opening the page").
  The first screen is one wall of the brand's teal: the title, one sentence, "Zatražite
  pristup", the example job shown like a lit window, and beside it the four things a
  laboratory gets (where every job is; the doctor orders and follows by themselves;
  material and LOT with every job; invoices and debts per clinic). Below: one job as
  each of the four roles sees it (tabs that work), the path of a job with the entries
  of its history, "Završi fazu" on a phone, a job as a doctor sees it with the clinic's
  debt, amounts that stay closed until their button is pressed (it works), what is
  built in, and how to get an account. Figtree in place of Newsreader; no picture.

Tests: `npm run check` pass (**700 unit tests**); `npm run test:db:lite` **40 files,
3,215 tests** (new: `380_system_admin`, 72 tests; the audit `900` has the identities
`admin` and `admin_step1`); browser tests, the whole suite: **354 passed, 33 skipped**
(new files: `site.spec.ts`, `admin.spec.ts`); `npm run backup:rehearse`: 18 checks
passed. Not tried: the website and the administrator on the hosted site, a real phone,
a real mail program opening from "Registracija".

**Live since 2026-12-31** ("you can push and commit as well as apply the migrations"):
commit `26441e7` is on GitHub, and the two migrations are applied to
`gkbahrrcbdfhziwlznpr` (the dry run named that project and those two files only). The
types generated from the hosted project afterwards are identical to the committed file.
The administrator account itself is the owner's to make (`npm run setup:admin`).

**The owner's answers about step 3 (2026-12-31)**, to five questions:

1. Connecting by code: "ok" to the recommendation. Each laboratory and each clinic has a
   code on its profile; typing the other side's code connects the two at once; either
   side can disconnect; a code can be replaced.
2. Clinics without an account: "ok". A laboratory can still add a clinic by hand, for
   doctors who never sign in, and links that record with the code if the clinic gets an
   account later.
3. Who edits a clinic's details: "yes". The clinic itself once it has an account; before
   that, the laboratory that added it.
4. "yes as today i dont want shared login per clinic": several doctors per clinic, each
   with a login of their own; one sign-in shows the jobs at all the clinic's
   laboratories.
5. Partner laboratories: "yes", they stay a client account marked as a laboratory.

### Step 3, part 1: the structure and the wall (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).** Nothing on any screen changes: with one laboratory the application
behaves exactly as before (every test that passed before passes unchanged).

What the migration does:

- **`laboratories`**, with one row: the laboratory everything so far belongs to (its
  name is the one on its invoices, else "Laboratorij"). No function and no right adds a
  row to it; only a migration can.
- **`profiles.laboratory_id`**: an owner, an employee and an accountant belong to a
  laboratory; a dentist and the administrator to none (a check and a trigger keep it
  so; nobody moves from one laboratory to another).
- **`laboratory_clinics`**: which clinic works with which laboratory, one row per pair,
  kept after they part. Every clinic there is was connected to the one laboratory; a
  clinic an owner adds is connected to that owner's laboratory.
- **`laboratory_id` on the 44 tables of a laboratory's work**, never sent by anybody:
  the default is the writer's own laboratory, and a row that hangs on another (a stage
  on its job) always takes that row's. The rows that existed were filled without an
  UPDATE, so no trigger ran and nothing was written to the audit log.
- **The wall.** On each of the 44 tables: a trigger that refuses a write by one
  laboratory's person to another laboratory's row (`other_laboratory`, 42501; it runs
  inside the functions too, so every function that writes is behind it at once), a
  trigger that refuses a link between rows of two laboratories, and a restrictive
  policy that hides other laboratories' rows from every direct read. A job, a price, a
  payment, an obračun and an invoice can name only a clinic connected to the laboratory
  (a foreign key to `laboratory_clinics`).
- **Who reads the shared tables**: an owner reads the accounts of the own laboratory and
  of the dentists of its clinics, its clinics and their dentists, its own invitations,
  its own part of the audit log and its own logo, no longer "all". A dentist reads the
  work types of the laboratories the clinic works with. The administrator reads every
  laboratory and every connection.

**While there is exactly one laboratory, whatever names none belongs to it**
(`private.only_laboratory()`): an account that becomes an owner, a clinic the
administrator adds, a dentist's inquiry, an account that waits for approval. That is
what keeps today's behaviour. With a second laboratory nothing is guessed: such a write
is refused (`laboratory_required`) until the later parts say whose it is.

**Why nobody can make a second laboratory yet.** The wall covers every write and every
direct read. It does not cover the functions that READ on a caller's behalf, because
they read past Row Level Security. The new test file found the first examples by
itself, with a second laboratory made by hand:

- `take_stage` on a stage that is already taken answers with the name of whoever has
  it, also to an employee of another laboratory;
- `save_clinic_prices`, `record_payment` and the clinic's credit look at "the clinic's"
  rows, which with a clinic that works with two laboratories are both laboratories'
  (today the write is refused; it must work, per laboratory);
- every list and figure of the owner (`owner_jobs`, `owner_dashboard`,
  `finance_overview`, `monthly_results`, …) is over all rows;
- `notify_owners` tells every owner; `production_staff` lists every employee;
  `reassign_stage` accepts any employee;
- job numbers, invoice numbers, obračun numbers, the settings, the details for
  invoices, the retention periods and "the laboratory's logo" are one per database;
- an account accepted from an invitation takes "the one laboratory", not the
  invitation's.

**The parts that follow, in order:** 2. the reading functions and the central helpers,
with a leak audit (every function called as a second laboratory's people, before and
after the first laboratory has data: the answers must not differ): **built, see
below**; 3. numbers, settings
and uniqueness per laboratory: **built, see below**; 4. the administrator's "Laboratoriji" page and
invitations into a laboratory, which is the first moment a second laboratory can exist; 5. clinics connected by codes, "Novi upit" choosing the laboratory, a clinic editing its
own details. Then the demo and the browser tests with two laboratories.

Tests: `npm run check` pass (**700 unit tests**); `npm run test:db:lite` **41 files,
3,306 tests** (new: `390_laboratories`, 91 tests; five files that counted policies or
audit entries were updated; the audit `900` has lines for the two new tables); the
whole browser suite on the real Data API program: **360 passed, 33 skipped**, as before
the change; `npm run backup:rehearse`: 18 checks passed, with 58 tables. The migration
was also rehearsed on a database that already held rows in every table (the hosted one
does, the test database starts empty): it went through, changed no row count, wrote no
audit entry and touched no `updated_at`.

### Step 3, part 2: what a function reads is the caller's laboratory's (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).** Nothing on any screen changes.

Part 1 left one road open and said so: the functions, which read past Row Level
Security. Part 2 closes it in one way for all of them.

- **A view for every table of a laboratory's work**, of the same name, in the schema
  `private` (44 of them, made by `private.make_laboratory_view`). It holds: for a
  laboratory's person, that laboratory's rows; for a dentist, the rows of the
  laboratories the clinic works with or once did; for the server's own work, with
  nobody signed in, every row; for anybody else (the administrator, an account that
  waits), nothing. Five shared tables have a view too, each with its own rule: the
  clinics a laboratory works with, their dentists, the accounts of its own people and
  of those dentists, its invitations, its logo and its clinics' logos.
- **Every function that runs with its owner's rights reads, updates and deletes through
  the views**: 170 functions, 504 places, each the one word `public.jobs` changed to
  `private.jobs`. They were not retyped: the migration holds each definition as the
  database itself prints it, with that word changed (a script did it; the migration
  says so at its head). An INSERT still goes to the table, where the wall gives the row
  its laboratory. So another laboratory's job is "not found", in the function's own
  words, and every list and figure is the own laboratory's.
- **Changed by hand**, nine functions, each for a reason the migration states:
  - "The owners" who are told are the owners of one laboratory (`notify_owners`: of
    whoever acts; `notify_owners_about_job`: of the job). A backup that failed is the
    whole platform's and still tells every owner (`notify_every_owner`).
  - Whoever accepts an invitation joins the laboratory that invited
    (`redeem_invitation`), not "the one there is".
  - `cancel_internal_file` got a door of its own (owner and employees). It is the one
    change somebody could notice: a dentist or the accountant who calls it by hand is
    now refused, where it said "no such file" before. No page of theirs calls it.
  - Three functions hand a whole row to a helper (`row(j.*)::public.jobs`).
- **The proof: section E of the permission audit** (`900`). It makes a second
  laboratory by hand, with an owner, an employee, an accountant and a dentist of a
  clinic of its own, and one clinic that works with both laboratories. Then:
  - tables and buckets: the four read no row of the first laboratory's work and none of
    its stored files (of the logos, its owner reads the one of the shared clinic);
  - **functions: every one of the 134 is called as each of the four, up to seven times,
    with the ids of the first laboratory's real rows** (a job of every status, a stage,
    an invoice, an obračun, a payment, a file, an account, a request key that was used,
    names and addresses that are taken), in two worlds: as things are, and with the
    first laboratory's data taken away. The two answers must be the same, and so must
    whatever the call wrote into the shared tables. That is 528 calls, four people, two
    worlds, in about five seconds.
  - Run against part 1 alone it named **81 functions** whose answer depended on the
    other laboratory's data, and six kinds of stored files. With part 2: **two**, both
    of them things that part 3 makes each laboratory's own (the saved e-mail addresses
    and the setting of deadline warnings are one list for the whole platform, so a
    second laboratory is told "already there"). The audit names exactly those two and
    fails for a third.
- What the audit does not prove, so that nobody reads more into it: it calls with the
  FIRST laboratory's ids, so it shows that those are out of reach; that two laboratories
  each get their own numbers, settings and invoice details is part 3, and is tested
  there.

Found on the way, and written down for the parts that follow:

- An owner who invites an address that already has an account in ANOTHER laboratory is
  not told so any more (that would say who works elsewhere): the invitation is made, and
  accepting it fails when the login is created. Whether one person can belong to two
  laboratories is a question for part 4.
- With two laboratories a new login that waits for approval is nobody's, and no owner is
  told about it. Part 4 gives it to the administrator.
- The administrator belongs to no laboratory, so the one setting its invitations read
  ("valid for 7 days") is the default for them. The stored value is 7 as well and
  nothing changes it, so nothing differs today.
- `private.connected_clinic` and the foreign keys to `laboratory_clinics` do not look at
  whether a clinic and a laboratory have parted (what they did together stays). That a
  NEW job cannot be opened for a clinic that left is part 5.

Tests: `npm run check` pass (**700 unit tests**); `npm run test:db:lite` **41 files,
3,343 tests** (`390_laboratories` now 121: the views and their columns, no function
reading past them, the functions' answers to a second laboratory, the wall reached by
writing past the functions; `900` now 42, with section E; `130` and the audit's list of
doors follow `cancel_internal_file`); `170_scale` still passes, so the lists over 5,000
jobs stay under half a second through the views; the whole browser suite on the real
Data API program: **360 passed, 33 skipped**, as before; `npm run backup:rehearse`: 18
checks passed, 58 tables (a view is not a table: nothing of it is backed up, and the
restore into an empty project with the same migrations has them). Both migrations were
rehearsed on a database that already held rows in every table: they went through,
changed no row count and touched no `updated_at`, and the whole permission audit then
passed on that database. The generated TypeScript types are the same with and without
part 2 (nothing in the schema `public` changes shape), so
`lib/supabase/database.types.ts` is untouched.

### Step 3, part 3: each laboratory's own numbers, settings and names (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).**
Nothing on any screen changes, and for the laboratory there is nothing changes at all:
every rule below holds for its rows exactly when the old one did.

Parts 1 and 2 made every row and every answer one laboratory's. What was still one for
the whole platform is what a single laboratory never had to share:

- **The series of numbers.** A series is now a laboratory's
  (`counters.laboratory_id`), and the function that takes a number says whose: the
  owner's laboratory for a job, an obračun, an invoice and an old record of cash. A
  number is unique within its laboratory, so two laboratories both have a `JOB-0001`
  and an `O-1/2027`. A clinic's purchase orders stay numbered in the clinic's own
  series, whichever laboratory the invoice came from.
- **A dentist's inquiry goes to the laboratory whose work type it names**
  (`submit_inquiry`): the work type must be one of a laboratory the clinic works with
  today, the inquiry gets a number of that laboratory's series, and that laboratory's
  owners are told. Until now it went to "the one laboratory there is". The form is the
  same; that a clinic with two laboratories sees whose each work type is, is part 5.
- **Settings, the details for invoices and the retention periods** are a row per
  laboratory, and a setting is read for the caller's own laboratory.
- **Names that must not repeat** (a work type, a template, a material, a quick note, a
  saved e-mail address) must not repeat within a laboratory. Before, the second
  laboratory to want "Cirkonska krunica" would have been told that it exists.
- **Request keys** (the same key twice makes one payment, one obračun, one invoice, one
  e-mail, one completed stage) are one per laboratory. A function looks for its key
  among the own laboratory's rows, so a key another laboratory had used would have
  been "not there" and then impossible to write.
- **A laboratory that is added starts with rows of its own** (a trigger on
  `laboratories`): its series of job numbers, an empty row of details for invoices, a
  row for each retention category with no period. Nothing can add a laboratory yet;
  part 4 will rely on this.

**Section E of the permission audit now finds nothing.** Of the 134 functions, called
528 ways as the second laboratory's four people, none answers differently, or writes
anything different into the shared tables, when the first laboratory's data are taken
away. The two it named after part 2 (`save_invoice_email_address`,
`set_deadline_warning_days`) are gone, and the assertion now expects an empty list.

Found on the way:

- The audit's check "reads nothing of the other laboratory" compared counts, so a
  laboratory with rows of its own in a table (its settings) looked like one that reads
  everything. It now counts the rows that are another laboratory's, and a second
  assertion says what the second owner reads of its own.
- The two settings that somebody of no laboratory asks for (the largest file, for a
  dentist's upload; the days an invitation is valid, for the administrator's) have no
  screen, so "the value every laboratory starts with" is the stored value today. The
  moment one gets a screen, its function must say whose setting it reads.
- `390` now asks the catalogue for every rule of "only one" on a laboratory's table
  and fails for one that names neither the laboratory nor a row of it. Seven are named
  there with their reasons (paths of stored files, made of ids; a clinic's own series
  of purchase orders; one request per person and key; one salary record per employee
  and month; a job's id beside its clinic).

Still not separated, and why a second laboratory still cannot exist: nothing makes one
(part 4), an account that waits for approval and an audit entry about a shared thing
are nobody's with two laboratories (part 4), and a clinic cannot yet choose among its
laboratories on screen or be refused a new job after it parted (part 5).

Tests: `npm run check` pass (**700 unit tests**); `npm run test:db:lite` **41 files,
3,366 tests** (`390_laboratories` now 143: the rules of "only one", what a new
laboratory starts with, the same number, name, saved address and request key in two
laboratories, each one's settings and series untouched by the other's, an inquiry to
each of a clinic's two laboratories, none to a laboratory the clinic left; `900` now
43; `010` and `040` follow the series' new shape); the whole browser suite on the real
Data API program: **360 passed, 33 skipped**; `npm run backup:rehearse`: 18 checks passed, 58 tables. The
migration was rehearsed on a database that already held rows in every table: it went
through, changed no row count and touched no `updated_at`, and the whole permission
audit then passed on that database. The types gained the one new column
(`counters.laboratory_id`), generated before and after and the difference applied.

### Step 3, part 4: the administrator opens a laboratory (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).** For
the laboratory there is, one thing changes: an account that somebody made without an
invitation is now told to the administrator as well as to the owner.

Until here nothing could add a laboratory. Now one door does:

- **"Laboratoriji" in the administrator's menu** (`/admin/laboratoriji`,
  `features/laboratories`): the list of laboratories (name, owners, an owner who is
  invited and has not accepted yet, how many people and clinics, since when), "Novi
  laboratorij" and "Preimenuj". "Novi laboratorij" asks for the laboratory's name and
  its owner's name, e-mail address and phone, and gives the invitation link to copy,
  as every invitation does. `create_laboratory` makes the laboratory and the
  invitation in one step: a refused invitation (an address that has an account) leaves
  no laboratory behind. A name is taken once, whatever its capitals.
- **A new laboratory is empty**: its own series of job numbers, an empty row of details
  for invoices and the retention categories with no period (the trigger of part 3),
  and nothing else. Its owner accepts the invitation, sets up the second step, and
  finds no clinic, no job, no work type, no person but themselves; the first
  laboratory's owner reads nothing of it. The browser test goes that whole road.
- **The administrator's invitation says which laboratory**: its dialog has a list
  "Laboratorij" for an owner, an employee and an accountant (nothing chosen in advance
  when there are several). The database refuses such an invitation without one, and
  refuses a laboratory named by anybody else: an owner's invitation is for the owner's
  own laboratory, as before. The sentence "Laboratoriji još nisu odvojeni" is gone
  from the dialog: an invited owner is now the owner of the laboratory that was
  chosen. "Korisnici" shows each account's and invitation's laboratory.
- **A login nobody invited is the administrator's**: it belongs to no laboratory, so
  the administrators are told, and "Čekaju odobrenje" on the administrator's first
  page approves or rejects it. While there is one laboratory its owner still reads
  such an account, is told and can decide, exactly as before; with two, no owner
  does.
- **"Ordinacije" of the administrator says which laboratories a clinic works with**,
  and "Bez laboratorija" for one that works with none. With one laboratory a clinic
  the administrator adds is connected to it, as before. With several it is connected
  to none and cannot send an inquiry until clinics connect by code (part 5); the page
  says so. A clinic an owner adds is the owner's laboratory's at once.
- **The local stack starts with two laboratories** (`npm run local`, `npm run demo`,
  the browser tests): the demo laboratory and an empty "Laboratorij Drugi" with the
  owner `vlasnik2@lab.test`, made by the invented administrator through the same
  function. The window prints its login and the address of its code. A hosted demo
  is made without it and keeps one laboratory.

Found by the tests and fixed:

- **The trace of an export named no laboratory.** `record_export` writes the audit
  log itself and part 1 missed it. With one laboratory nothing showed; in the
  two-laboratory stack the owner read no trace of the own exports (8 browser tests).
  The function now writes the owner's laboratory, the entries written since part 1 get
  it too, and `390` asks the catalogue for every writer of the audit log.
- **110 browser tests failed at one place**: the helper that gives a test its own
  clinic had the owner approve a login that registered by itself, which an owner
  cannot do once there are two laboratories. It now adds the clinic and invites the
  dentist, the road a laboratory really takes. The two tests that are about a waiting
  login now have the administrator told and deciding, and check that the owner is not.
- The administrator's first page had no way to reject a waiting login; "Čekaju
  odobrenje" was added there.
- A guard that looked for a laboratory among every function's parameters also counted
  the columns a function returns; it reads the input parameters only.

What is deliberately not built here:

- **No switch with which the administrator connects a clinic to a laboratory.** The
  owner's answer 1 makes connecting the two sides' own act, by code (part 5); a
  second road would have to be taken away again.
- Nothing deletes or closes a laboratory. Its owner can be deactivated.

Still one laboratory's fallback, for part 5 (each is a use of
`private.only_laboratory()`): a clinic the administrator adds, a waiting login readable
by owners, an owner made by the server's commands (`setup:owner`, the demo's
visitor), `notify_owners` from somebody of no laboratory, an audit entry or an
invitation that names no laboratory.

Tests: `npm run check` pass (**702 unit tests**); `npm run test:db:lite` **41 files,
3,401 tests** (`380_system_admin` now 100: who makes and renames a laboratory, what a
new one holds, the invitation that is undone with it, its owner accepting and reading
only the own laboratory, a waiting login told to administrators only once there are
two; `390_laboratories` now 150: one function adds a laboratory and nobody writes the
table, two parameters name a laboratory, every writer of the audit log names it, an
export's trace in each of two laboratories; `900` 43, with both new functions behind
the administrator's door and the new parameter among the ids section E tries);
section E: 136 functions called 539 ways, none answers differently; the whole browser
suite in the two-laboratory stack: **364 passed, 33 skipped**;
`npm run backup:rehearse`: 18 checks passed (58 tables, 2,335 rows, with both
laboratories). The migration was rehearsed on a database that already held rows in
every table: it went through, changed no row count and touched no `updated_at`. The
types gained the two functions and the new parameter, generated before and after.

Not tried: anything of this on the hosted project; a real phone.

### Step 3, part 5: a clinic and a laboratory find each other by code (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).** This is the last of the five parts of step 3,
and it builds the owner's five answers above (and the wish of 2026-12-30: "Dentist can
have 6 digit invite code … that is how laboratory connects with him and vice versa").

For the laboratory there is, three things change on screen:

- "Ordinacije" shows **the laboratory's code** ("Vaš kod za povezivanje", "Kopiraj
  kod", "Zamijeni kod") and **"Poveži kodom"**, beside "Nova ordinacija".
- **A clinic whose doctor has an account changes its own details** (name, address, OIB,
  e-mail, phone): "Uredi podatke" on the doctor's page "Ordinacija". The laboratory
  that added the clinic no longer changes them; it still says the kind ("Promijeni
  vrstu"), switches the clinic off, and adds and invites its doctors. The sentence
  "Podatke o ordinaciji mijenja laboratorij" is gone.
- The doctor's page "Ordinacija" has **"Laboratoriji"**: the laboratories the clinic
  works with, "Poveži se s laboratorijem", "Prekini suradnju", and the clinic's own
  code. A doctor's job page names the laboratory ("Laboratorij: …").

What was built, answer by answer:

1. **Connecting by code.** Every laboratory and every clinic has a code of eight
   characters, shown as `ABCD-EFGH` (the migration gives one to each there is). Typing
   the other side's code connects the two at once: an owner types a clinic's, a doctor
   a laboratory's, however it is written (small letters, a dash, spaces). The other
   side is told by a notification and reads the new partner from then on. A code that
   does not exist is said in the dialog; after five wrong codes in an hour an account
   waits. "Zamijeni kod" makes a new one; the old stops working at once and whoever is
   connected stays connected. Either side ends the connection ("Prekini suradnju",
   which asks first and says what stays).
2. **A laboratory still adds a clinic by hand**, as before, with doctors who never sign
   in. Such a clinic is KEPT by that laboratory: it is that laboratory's alone, and the
   laboratory adds, invites and deactivates its doctors. When the laboratory invites
   one of them, the account belongs to that same record, so nothing needs linking. The
   clinic's code is on the doctor's page from then on.
3. **Who edits a clinic's details**: the clinic, once anybody of it has an account;
   before that the laboratory that added it.
4. **One sign-in, every laboratory.** A doctor reads the clinic's jobs at all its
   laboratories in one list. Each laboratory numbers its jobs by itself (two of a
   clinic's jobs can both be `JOB-0001`), so with more than one laboratory every job,
   debt, obračun and invoice says whose it is, and the debt is added up per laboratory
   under the total. "Novi upit" asks "Laboratorij" first and then offers only what that
   laboratory makes. Each doctor still has a login of their own.
5. **Partner laboratories** stay a clinic marked as a laboratory: they have a code and
   connect in the same way, with their own words on screen.

A clinic that a code connected **stands on its own** from then on (and so does one the
administrator adds while there are several laboratories): every laboratory it works
with reads it, opens jobs for it and invoices it, and none of them changes it, adds a
doctor to it or invites into it; the owner's page says so ("Ova ordinacija ima vlastiti
pristup platformi…") and the buttons are not there. Its accounts are the
administrator's to give and to close. The reason is answer 4: an account of a clinic
reads the clinic's jobs at EVERY laboratory, so one laboratory handing out such an
account would let somebody of its choosing read what the clinic does with the others.

**Parting ends what is new and keeps what is there**: no new job for the clinic, no new
inquiry to the laboratory, and the laboratory leaves the clinic's "Novi upit"; the jobs,
obračuni, invoices and payments the two have stay readable and can still be paid and
invoiced, and the clinic keeps reading that laboratory's name on them. They come back by
code, into the connection they had. A laboratory cannot part with a clinic nobody signs
in to: its code is read by its own people alone, so it could never come back. Such a
clinic is deactivated, as before.

**Whether a clinic sees a laboratory's invoices is now a switch of the pair**
("Dopusti ordinaciji da vidi račune" on the clinic's page): each laboratory decides
about its own invoices. The migration carries every clinic's switch over to its
connection.

Found by the tests and fixed:

- **The first design looked at other laboratories' connections** ("this clinic also
  works with somebody else, so you may not invite into it"). Section E calls every
  function as a second laboratory's people with and without the first laboratory's
  data, and such a rule answers differently in the two. The standing of a clinic is now
  a fact of its own row (`independent_since`), and the audit finds nothing.
- `replace_connection_code` returned the new code, which is random: the two worlds of
  section E got different answers. It returns nothing; the page reads the code again.
- A doctor of a clinic with two laboratories could ask `update_inquiry` to give an
  open inquiry a work type of the other laboratory; the function let it through and
  the wall under it refused, with its own error. The function now says "not found",
  as for any work type that is not there, and the form offers only the work types of
  the inquiry's laboratory.
- Restricting the owner's update of a clinic that has an account also refused changing
  its kind and switching it off (two older test files). The policy now asks whether the
  laboratory keeps the clinic, and a trigger refuses only a change of the details.
- The demo seed had the owner enter the first clinic's address after its doctor had an
  account; the doctor enters it now, as on "Ordinacija". The browser tests' helper for
  a partner laboratory renamed the clinic afterwards; it adds it with its name and
  kind.
- An older browser test said a doctor's page "Ordinacija" is read only. It now says
  what holds: the doctor changes the clinic's details and manages nobody in it.
- Two laboratories both start at `JOB-0001`, and the first laboratory's name
  ("Laboratorij") is the beginning of the test laboratory's: the browser test that
  looked for "the row with JOB-0001 and that name" found both, which is the very thing
  the laboratory's name on a row is for.

What is deliberately not built here (each was a question in `OWNER_TODO.md`; the first
two were answered on 2026-12-31, "how a dentist gets a profile" below):

- **Merging two records of one clinic** (answer 2, "links that record with the code if
  the clinic gets an account later"): when the account comes from the laboratory's own
  invitation there is one record and nothing to link, and that is built. A clinic that
  got its account elsewhere (from the administrator) while a laboratory also keeps a
  hand-made record of it is two records; typing its code connects the laboratory to
  the clinic's own record, and the hand-made one stays beside it with its old jobs.
- **A clinic's doctors inviting colleagues.** In a clinic that stands on its own only
  the administrator gives accounts.
- Nobody changes the kind (ordinacija or laboratorij) of a clinic that stands on its
  own.
- The administrator gets nothing new: no page of codes, no switch that connects.
- **The other fallbacks of "the one laboratory" listed under part 4 are as they were**
  (a login nobody invited that an owner reads while there is one laboratory, an owner
  made by the server's commands, `notify_owners` from somebody of no laboratory, an
  audit entry that names none, a logo and a profile kept in their laboratory, the
  wall's own). With two laboratories each of them already refuses or belongs to
  nobody. Part 5 gave a real answer to the one about a new clinic: it is now a single
  place, `private.new_clinic_laboratory()`. Six functions still mention
  `only_laboratory()`; step 4 is where each is looked at again.

Tests: `npm run check` pass (**716 unit tests**); `npm run test:db:lite` **42 files,
3,498 tests** (new: `400_connections`, 96 tests; `390_laboratories` now 151, with the
two new tables among the shared ones and the names a clinic still reads after parting;
`900` 43, with the five new functions behind their doors and the connection among the
ids section E tries; `180`, `270` and `280` follow the switch to the pair); section E:
141 functions called 551 ways, none answers differently; the whole browser suite in the
two-laboratory stack: **368 passed, 33 skipped, 2 failed**, the two being one older test on both screen sizes
that still expected the doctor's page "Ordinacija" to have no "Uredi" button; it was
rewritten for the page as it is now, and its file and the new one run again: 75 passed,
2 skipped (new file: `connections.spec.ts`, three
tests on both screen sizes, each with a laboratory of its own);
`npm run backup:rehearse`: 18 checks passed. The migration was rehearsed on a database
that already held rows in every table, with one clinic's invoice switch turned off
beforehand: it went through, changed no row count, touched no `updated_at`, wrote
nothing into the audit log, gave every clinic and laboratory a code, left no clinic
standing on its own, and the switch of every pair is what the clinic's was. The types
gained the two tables, the five functions, `clinics.independent_since` and
`laboratory_clinics.shares_invoices`, and lost `clinics.shares_invoices`, generated
before and after.

Not tried: anything of this on the hosted project; a real phone.

**Step 3 is complete on this machine.** Next in the SaaS plan: step 4 (the proof of
separation, below) and step 5 (the existing demo becomes laboratory one: on the hosted
project that happens when the migrations are applied; nothing is deleted).

### Step 4: the proof of separation (2026-12-31)

**Built and tested on this machine. Applied to the hosted project and pushed on 2026-12-31 ("Live", below).** The
plan's words were "proof of separation in the permission audit". Most of it was written
while step 3 was built, because no part was allowed to stand without it; this step
looked for what was still only believed, and proved or fixed it.

What the proof consists of now:

1. **Every table** (`390_laboratories`, section E of `900_permission_audit`): the four
   people of a second laboratory (owner, employee, accountant, a doctor of a clinic of
   its own) read no row of the first laboratory's work in any of the 44 tables, and
   write none, directly or under a function that forgot the views (the wall).
2. **Every function** (section E): each of the 141 functions is called as those four
   with the ids of the first laboratory's rows, 551 calls, once as things are and once
   with the first laboratory's data taken away. The answers, and what each call wrote
   into the shared tables, are the same in both worlds.
3. **Stored files, read** (section E, there since part 1): none of the four sees an
   object of the first laboratory in any of the four buckets; of the logos, the owner
   reads the one of the clinic that works with both.
4. **Stored files, written** (new, `tests.stored_writes`): the first laboratory is
   given a pending upload of each of the five kinds (a clinic file, an internal file, a
   purchase document, an invoice, the laboratory's logo) and two files past their
   retention period. Each upload names as its uploader the first laboratory's owner
   and then each of the second laboratory's four people. The owner sends all five and
   removes exactly the two; the others send nothing, replace nothing and remove
   nothing. Three new assertions (`900` is 46 now).
5. **Through the application** (new, `tests/e2e/separation.spec.ts`, three tests):
   - a script of another laboratory's owner that knows every id: 22 tables by id,
     twelve functions (each answers `job_not_found`, `file_not_found`,
     `stage_not_found`, `clinic_not_found`, or no row), the bytes and the links of a
     file and of an invoice, writing over a file, removing it, changing a job and a
     clinic directly; afterwards the first laboratory's job, patient, price and the
     file's bytes are what they were; and the first laboratory's owner and employee
     read nothing the other laboratory made;
   - on that owner's screen, on both screen sizes: the addresses of the first
     laboratory's job, clinic, price list, finances and material are "Stranica ne
     postoji", and its own lists are empty;
   - a clinic that works with both laboratories: its doctor reads both jobs in one
     session; each owner reads the clinic and, of its jobs, patients, prices, files,
     invoices, messages and open amounts, the own laboratory's alone.

**What the new proof found.** One thing, and nothing could be reached through it. The
bytes of an upload are accepted at the path of the caller's own pending upload. For four
of the five kinds the record is a row of a laboratory's work, which the views of part 2
show only to that laboratory's people. A logo is a shared table, and its view shows
every logo to somebody of no laboratory, which a doctor is; the door for a logo's bytes
asked only who started the upload, where the functions that read, finish and remove a
logo each ask whose it is. So a record of one laboratory's logo that named a doctor of
another laboratory's clinic would have let that doctor send its bytes. No function
writes such a record (`start_logo` takes the holder from the account), so this was a
door without a second lock, not an open one. `private.can_upload_logo` now asks both
questions (the laboratory's logo for its owner, the own clinic's for a doctor).

**The fallbacks of "the one laboratory" were read again**, each with two laboratories
in mind (`private.only_laboratory()` gives nothing then):

| Where                                  | With one laboratory                                  | With two or more                                                      |
| -------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------- |
| `new_clinic_laboratory`                | a clinic the administrator adds is its               | the clinic works with nobody until a code connects                    |
| `keep_profile_laboratory`              | an owner made by the server is its                   | refused: `laboratory_required`                                        |
| `keep_logo_laboratory`                 | a laboratory's logo with nobody signed in            | refused: a logo has a holder                                          |
| `laboratory_wall`                      | a row from somebody of no laboratory that names none | refused (`laboratory_required`) unless it hangs on a row that has one |
| `notify_owners`                        | told: the one laboratory's owners                    | from somebody of no laboratory: nobody is told                        |
| `dentist_account_of_my_clinics`        | an owner reads a login nobody invited                | only administrators read it                                           |
| the view and policy of `invitations`   | one without a laboratory is the owner's              | read by administrators alone                                          |
| the policy of `audit_log` for an owner | an entry of no laboratory is read                    | not read by any owner                                                 |

Who calls `notify_owners` was checked as well: low stock,
a new material and a new LOT (always somebody of a laboratory), and a login nobody
invited (the administrators are told instead since part 4). Nothing was changed here.

Also fixed on the way: the browser tests' `newLaboratory` said the laboratory's id was
what `create_laboratory` answers, which is the invitation's id; no test had used it
before. It now reads the id as the new owner does.

Tests: `npm run check` pass (**716 unit tests**); `npm run test:db:lite` **42 files,
3,501 tests**; the whole browser suite in the two-laboratory stack: **374 passed, 35 skipped**
(new: `separation.spec.ts`).

What this proof does not cover, said plainly:

- **The hosted project.** Everything ran on this machine: an embedded Postgres, the
  real PostgREST, and stand-ins for Auth and Storage that ask the database for every
  permission. The real Storage has its own code in front of the same policies; after
  the migrations are applied, the second test of `separation.spec.ts` is worth
  repeating there by hand with two invented laboratories (OWNER_TODO).
- **The server's own key** reads everything by design: backups (the whole platform in
  one file), `setup:owner`, `setup:admin`, the invitation page. Three files of the
  application may use it, as before, and a test names them.
- **People.** An administrator can deactivate anybody and invite an owner into any
  laboratory: the separation is between laboratories, not from the administrator's
  accounts page (which still shows no work).

### Step 5: the existing demo becomes laboratory one (2026-12-31)

**Rehearsed on this machine, and then done on the hosted project on 2026-12-31
("Live", below): what the rehearsal said is what was found there.** Nothing was built
for it but a name:
the work is what part 1's migration does to a database that already holds a
laboratory's data. It makes the one laboratory, calls it what its invoices call it,
and says of every row and every laboratory account that it is that laboratory's. This
step was to find out whether that is true of the demo as it stands on the hosted
project, before it is done there.

**The rehearsal.** The commit that is on GitHub (`517fcc1`) holds exactly the 32
migrations the hosted project has. Its tree was exported beside the project, its own
local stack started with its own demo (so: the database of before, filled by the seed of
before, through the functions of before), and then the six migrations of the current
tree were applied to that database, in order, as `db push` will. Compared before and
after, 23 checks, all passed:

- one laboratory, named "Zubotehnički laboratorij Demo", as on the demo's invoices;
- no table lost or gained a row (55 tables, 2,294 rows, 34 jobs); the four new tables
  hold the laboratory, its four connections and five codes;
- every row of the 45 tables that name a laboratory names that one; the owner, the
  five employees, the accountant and the demo's visitor belong to it; the seven
  doctors' accounts and the administrator belong to none;
- every clinic is connected to it once, is kept by it, has a code, and its switch
  about invoices is what it was;
- the migrations wrote nothing into the audit log and touched no `updated_at`;
- **each of eight people (owner, employee, accountant, doctor, the doctor who waits,
  the demo's visitor, the partner laboratory's contact, the administrator) reads of
  every one of the 55 tables exactly as many rows as before**, and the lists the owner
  and a doctor ask for (`owner_jobs`, `owner_statements`, `finance_clinics`,
  `clinic_invoices`, `clinic_statements`, `clinic_debt`) hold what they held;
- the demo read by the current code is the demo the old code read, and keeps the
  current seed's promise;
- and it goes on working: the owner and a doctor each read a code; a doctor's
  invoices name the laboratory; the next job is `JOB-0035` after `JOB-0034`; the
  administrator opens a second laboratory, whose owner reads no row of the demo's
  work, no clinic and no account but the own; the demo's doctor types that
  laboratory's code and reads both; the second laboratory still reads none of the
  demo's jobs.

The six migrations took a quarter of a second together on that database.

**What the rehearsal cannot know:** whatever was changed on the hosted project by hand
since its demo was made (a job opened on screen, an obračun, an account), and the real
Storage. The first is the same kinds of rows, which the migrations treat alike; the
rehearsals of each part on the audit's fixture cover every table. To repeat it:
`git archive <the commit on GitHub>` into a folder, link `node_modules` into it,
start its `startLiteStack({ demo: true })` on a port of its own, apply the newer
migration files to the `databaseUrl` it returns, and compare.

**The local demo is named like the hosted one.** A database made from nothing has no
invoices when part 1's migration runs, so that migration calls the laboratory
"Laboratorij", and a doctor's job page said "Laboratorij: Laboratorij". On the local
stack the invented administrator now renames it (`DEMO_LABORATORY` in
`scripts/lite/config.mjs`, through `rename_laboratory`, as the page "Laboratoriji"
does). A hosted demo has no invented administrator: there the name comes from the
invoices, as above.

**On the hosted project, in this order, once the owner says yes:**
`npx supabase db push --remote --dry-run` and read its "Target:" line; the push; then
`npm run db:types:remote`, which must leave `lib/supabase/database.types.ts` as it is;
then the pages: a doctor's job says "Laboratorij: Zubotehnički laboratorij Demo",
"Ordinacije" shows the laboratory's code. `npm run demo:reset` keeps working on that
project only until the real administrator's login is made there
(`npm run setup:admin`): from then on it holds an account that is not a demo's, and
the reset refuses, as it is meant to.

Tests after the rename: `npm run check` pass (716 unit tests); `npm run
backup:rehearse` 18 checks (it makes the whole demo twice); the whole browser suite:
**374 passed, 35 skipped**. (The run before it had one failure of 409:
`navigation.spec.ts` on the phone size, where the bar at the top was gone before the
test looked for it. It has nothing of this work in it, passed 16 times of 16 when run
alone and passed in the whole runs before and after; it is a test that depends on
timing, and is written down here so that the next failure of it is not a surprise.)

**The five steps of the SaaS plan are built, and live since 2026-12-31.** What is left
is the owner's: the administrator's account and the first real laboratory
(`OWNER_TODO.md`, "Going to production"), the questions listed there, and Resend.

### The owner's answers of 2026-12-31 (evening): how a dentist gets a profile

The owner's words: "okay remove merging dentists, dentists need to create their
profiles. If laboratory needs dentist and wants them to use the program they will give
them my website and then they can reach out and i can create profile for them and they
can connect via code. you can push and committ everything and tell me how to make
administrator account so i can make production lab and create account for owner".

Asked in a dialog, because pushing without the migrations would break the live site and
because the sentence about dentists could be read two ways, the owner chose:

- **"Push and apply"**: the eight commits to GitHub and the six migrations
  (`20270123100000` to `20270128100000`) to the hosted project.
- **"Only I create them"**: laboratories lose "Pozovi" for doctors. A clinic a laboratory
  adds by hand is its own record with no sign-ins; a doctor who wants an account writes
  to the address on the website, the administrator makes the profile, and the doctor
  connects by code. Built after the push, as a change of its own (below, when it is).

So two of the open questions are answered and closed: **nothing merges two records of
one clinic**, and **a clinic's doctors do not invite colleagues**: every account of a
doctor comes from the administrator.

### Live (2026-12-31, evening)

Nine commits were pushed (`517fcc1..75754b7`) and the six migrations
(`20270123100000_laboratories.sql` to `20270128100000_logo_upload_holder.sql`) applied
to the hosted project, in that order and minutes apart: the code needs the new database
and the old code needed the column the migrations drop. The dry run named the project
and exactly the six files before anything was written. Nothing was deleted.

Checked afterwards, reading only:

- **The migrations**: 38 here, 38 there, none missing on either side.
- **The types** generated from the hosted project (`npm run db:types:remote`) say what
  the committed ones said. One entry is wrapped over four lines where the committed file
  had it on one; the generated form is committed.
- **With the server's key**: 15 logins, every one a demo's (`@lab.test`), no
  administrator yet; 4 clinics, each kept by the laboratory; the owner, the visitor, the
  five employees and the accountant belong to the laboratory and the seven dentists to
  none. The key reads nothing of a laboratory's work (`laboratories` answers `42501`),
  as it should.
- **As the demo's view-only visitor, through the Data API**: one laboratory, called
  "Zubotehnički laboratorij Demo"; 34 jobs, 186 stages, 9 invoices, 7 obračuni, 9
  payments, 4 connections; `owner_jobs` gives 27 and `owner_statements` 4, the numbers
  of the rehearsal; the laboratory's code is readable; a write is refused (`25006`).
- **The live site** serves the new front page, and the visitor signs in on it: "Poslovi",
  "Ordinacije" (with the laboratory's code), "Računi" and "Korisnici" open without an
  error.

**Not checked there:** the separation of two laboratories. The hosted project holds one,
and the invented administrator who opens the second one in every test here is never made
on a hosted project. It is the owner's first step as administrator (`OWNER_TODO.md`).

### Every account of a doctor comes from the administrator (2026-12-31, evening)

**Built, tested, and live since 2026-12-31 (late evening): on the owner's yes ("yes push
it and apply the migration") commit `733842e` was pushed and
`20270129100000_dentist_accounts_by_admin.sql` applied to the hosted project.** It is
the second of the
owner's two answers above ("Only I create them"), built after the push as a change of
its own. It overrides BUILD_PHASES Phase 1 ("owner invites dentists by email or copied
link") and, for doctors, the answer "Owner keeps it, admin too".

What it changes:

- **The database** (`20270129100000`, two functions, no data): `create_invitation`
  makes a doctor's invitation for the administrator alone, and an owner's gets
  `dentist_account_by_admin`; `renew_invitation` gives an owner no new link for a
  doctor's invitation. The parameters are the same, so the rights and the audit's doors
  are as they were. The two checks an owner's invitation of a doctor used to pass
  (`clinic_not_connected`, `clinic_independent`) are gone from `create_invitation`:
  nobody reaches them.
- **The owner's screens**: the dialog "Pozovi korisnika" offers "Zaposlenik" and
  "Računovodstvo"; "Korisnici" says under its title that doctors' accounts come from
  the system administrator; the list of a clinic's doctors has no "Pozovi" and says
  where a doctor asks for an account (the website's "Registracija", the contact
  address) and that the two then connect by code; "Nova poveznica" is not shown for a
  doctor's invitation; the form of a doctor's record no longer says the e-mail address
  is for inviting. The clinic's page reads one thing less (the clinics for that
  dialog).
- **The administrator's screens** are as they were (the dialog has the four roles and,
  for a doctor, the clinic and "Doktor u evidenciji"). Two of its hints were wrong and
  are corrected: "Ordinacije" said that a clinic's details are edited by the owner of a
  laboratory (since part 5 they are the clinic's own once it has an account) and that
  connecting other clinics "stiže uskoro" (it is built: by code, and the hint now says
  how). **Both went live in that state today**; they are fixed with this change.
- **Texts**: `dentists.accountHint` and its `partner` twin, `users.dentistsHint`,
  `invitations.dentistByAdmin` (the sentence for the new code),
  `admin.clinicsEmptyHint`; `dentists.invite` and `dentists.emailForInvite` removed;
  the website's last section says "račun vašeg laboratorija ili vaše ordinacije",
  because doctors are now sent to it; a partner laboratory's contact without a clinic
  is no longer told to write to "the laboratory that invited you".
- **The demo and the tests**: a doctor gets the account through `giveDoctorAccount`
  (`scripts/lib/accounts.mjs`). On the local stack and in the tests the invented
  administrator invites into the clinic the owner added (`newClinicWithDentist`,
  `seedDemoAccounts`, the seed's `addDentist`). A hosted demo has one laboratory and no
  administrator: there the doctor is a login that waits, marked as the seed's own so
  that nobody is told, and the owner approves it into the clinic.

What it leaves alone, on purpose (the owner's words were about who creates a doctor's
profile): a laboratory still adds a clinic by hand and writes its doctors down as
records without a sign-in, still deactivates the people of a clinic it keeps and
revokes an invitation it reads; an owner still approves a login nobody invited while
there is one laboratory; an invitation of a doctor that an owner made before stays valid
until it expires or is revoked.

**Seen while testing, and left as it is:** once there are several laboratories, the
administrator's invitation of a doctor into a clinic that a laboratory keeps is not on
that laboratory's list of invitations (it names no laboratory, and such an invitation
is the administrator's to read). The owner sees the result on the clinic's page: the
doctor it wrote down now "Ima račun".

#### Test results (local, Windows, Node 24.19)

- `npm run check`: pass; **718 unit tests** in 72 files (new:
  `invitations-list.test.tsx`, the owner's list gives no new link for a doctor's
  invitation; the invitation rules of the two dialogs).
- `npm run test:db:lite`: **42 files, 3,503 tests pass** (`020_account_functions` 104:
  the administrator invites the doctors, an owner's attempt and an owner's new link are
  refused; `400_connections` 96: an invitation from the time when laboratories invited
  is written by hand, and is still revoked when the clinic comes to stand on its own;
  `900_permission_audit` 46, unchanged).
- The migration applied on a database that already holds rows (the audit's fixtures):
  no row count changed, the audit passes there.
- The demo without an administrator, on a stack of its own: 8 checks passed (34 jobs,
  six doctors each with one record and an account, no invitation of a doctor, nobody
  told that a doctor waits but for the demo's own waiting dentist, the doctor signs in
  and reads the clinic's jobs).
- `npm run backup:rehearse` (the demo with the administrator): 18 checks passed.
- The whole browser suite on ports 3100 and 54521: **374 passed, 35 skipped, 0
  failed** (`accounts.spec.ts`: the owner writes a doctor down, is offered no
  invitation and is refused from a script; the administrator invites that very record
  and the laboratory's list then shows one doctor with an account; `admin.spec.ts`: the
  owner's dialog has two roles; `connections.spec.ts`).

#### On the hosted project (2026-12-31, after the push and the migration)

The dry run named the project and the one migration before anything was written.
Checked afterwards, reading only:

- 39 migrations here, 39 there; the types generated from the hosted project are the
  committed ones.
- The demo's view-only visitor (an owner on paper, whose requests can write nothing)
  asked `create_invitation` for a doctor: `dentist_account_by_admin`, and the number
  of invitations is what it was (12).
- The live site serves the new build. Signed in there as that visitor: "Korisnici" says
  who gives doctors' accounts and its dialog offers "Zaposlenik" and "Računovodstvo";
  a clinic's page says where a doctor asks for an account and has no "Pozovi".

#### Not verified yet

- The administrator's side on the hosted project (adding a clinic, inviting its
  doctor, the doctor connecting by code): there is no administrator there until the
  owner makes one. It is what the browser tests do on this machine.
- The two new hints and the changed sentences were read in the tests and on the live
  site by a script, not looked at by a person on a phone.

### Uploads were refused on the live site (found by the owner, 2027-01-01)

The owner made invoice 1/2027 on the live site; its PDF did not arrive and "Dovrši" did
nothing. The browser's console named the cause: the Content Security Policy (Phase 10)
allowed the project's address and not the address a hosted project takes uploads at
(`<project>.storage.supabase.co`, used by `sendFile` since Phase 3). **Every upload from
a browser was refused on the live site since the policy went live**: a job's file, a
purchase document, an invoice's PDF, a logo. Nothing local could see it: the local stack
has one address for everything, and the demo's files are stored by the seed, not by a
browser.

- `lib/security/headers.ts` now adds to `connect-src` the origin of
  `resumableUploadEndpoint(project)`, the same function `sendFile` asks.
- `lib/security/headers.test.ts`: for a hosted project, the local stack and a server of
  one's own, the address an upload is sent to is one the policy allows.
- `npm run check` passes (719 unit tests); the upload tests in the browser (files, made
  invoices, logos; desktop) pass on a production build: 22 passed.
- The invoice stays on the list with its number; once the fix is live "Dovrši" draws and
  stores its PDF.

### How far each job of an obračun is (the owner, 2027-01-01)

"Next to JOB-0027 · Krunica, Doktor Demo there is another field with phase … so i can see
how many jobs in obracun are unfinished." Each job under "Poslovi na obračunu" and under
"Poslovi na računu" now carries a badge: "Završeno", "Korekcija", or "U izradi:
Modelacija" with the stage the job is at (it replaces the badge "U izradi" that only a
job in production had). No database change: the owner reads `jobs.current_stage_name`
beside the other reads of the row. The clinic's own list of obračuni keeps "U izradi".
`npm run check` passes (721 unit tests). The browser tests of invoices and obračuni:
22 passed, 2 failed in the run of both projects together and passed when run again (both
read the laboratory's shared details for invoices while other tests save them).

### An R1 for a job still in production (the owner, 2027-01-01)

The owner: "lets say i closed 1 job for 200€ and I still have 2 jobs that arent paid. I
still need the button Create R1 invoice (currently button dissapears after i pay 1 job)".
Read on the hosted demo (as the view-only visitor): on O-7/2026 the one job left was
still in production, on O-5/2026 one was in production and one paid in part. An invoice
was for a finished job only (P350, Claude's own half of that rule). Asked, the owner
said: "allow R1 for jobs in production".

- `20270130100000_invoice_jobs_in_production.sql`: `create_invoice` no longer raises
  `job_not_done`, and `owner_statements` counts a job in production as one an invoice
  can be made for. Both are the functions of `20270124100000` with one condition taken
  out; no right and nothing stored changes, and the types are the same.
- What stays: a job something was paid of gets no invoice (`job_already_paid`; the owner
  agreed to that on 2026-12-30), the day of delivery is not in the future, one obračun is
  one patient's with one dentist.
- The screen: "Izradi R1" offers every job with a price, nothing paid and no invoice; one
  still being made is marked "(u izradi)". The three sentences of the dialog say so.
- Tests: `330` (an obračun of one job in production gets an R1; the counts of the owner's
  story), `280` (an invoice of a finished and an unfinished job, tried and undone), and a
  browser test of the owner's own case: cash for the finished job, then an R1 for the
  one in production, which stays in production.
- `npm run check` passes (721 unit tests); `npm run test:db:lite`: 42 files, 3,503 tests.
- Rehearsed on a filled database: applied, no row count changed, the audit there passes
  (44 assertions).
- The browser tests of invoices and obračuni pass in both projects, the new one too. The
  whole suite, run while the computer was busy with other programs: 327 passed, 49
  failed, each at a page change that took longer than its five seconds (sign-ins that had
  not left `/ulaz` yet), none in these tests. Run again the 49 gave 44 passed; the last
  six passed with two workers. Nothing in them is about invoices.
- An open question for the owner is in `OWNER_TODO.md`: such an invoice still names a day
  of delivery, today unless another is typed, and never a later one.

### The administrator opens a clinic with its first person; invitations by e-mail (the owner, 2027-01-01)

The owner: "for laboratories you made it so that i enter information and owner gets
invitation, it needs to be the same for dentists and partner labs because they will also
get their own accounts and logins… partner labs also need invitation link to be sent to
their mail once i as admin input their information and contact".

- `20270131100000_clinic_with_first_person.sql`: `create_clinic` (the administrator's
  alone) adds the clinic, or the partner laboratory, and in the same step the invitation
  of its first person, through `create_invitation`. A refused invitation (an address
  that is taken) leaves no clinic. No table, column, policy or error code is new; whose
  the clinic is comes from the triggers of `clinics` as before (with several
  laboratories it stands on its own, "Bez laboratorija", until a code connects it).
- The administrator's "Ordinacije": "Nova ordinacija" is now one form (`OpenClinicButton`,
  `openClinicAction`): the kind, the clinic's details, then the person who signs in
  first (name, e-mail, phone). The words follow the kind ("Kontakt osoba" for a partner
  laboratory). `createClinicAction`, a clinic without a person, is the owner's alone
  now (a laboratory adds a clinic it keeps by hand, and gives nobody a sign-in).
- **Every invitation is e-mailed where e-mail is switched on** (`emailInvitation` in
  `invitationLink`): a laboratory's owner, a clinic's first person, an employee, an
  accountant, a renewed invitation. Fixed text, the link and its last day. The dialog
  says "Pozivnica je poslana na …" and still shows the link once; when the service
  refuses it says so and the link is handed over by hand, as before. Until Resend is
  connected (`RESEND_API_KEY`, `EMAIL_FROM`) nothing is sent and the dialog is as it
  was.
- The address in the message: `lib/site-origin.ts` (`SITE_URL`, then
  `VERCEL_PROJECT_PRODUCTION_URL`, then the request's `Origin`). Checked in Vercel's
  documentation: that variable is the production domain without the scheme, at build
  and at run time, when "Automatically expose System Environment Variables" is on.
- Tests: `380` (who may call it, nothing left behind by a refused call, the clinic
  stands alone among several laboratories, the invitation is a dentist's for that clinic
  and names no laboratory, the doctor accepts and is written down once; a partner
  laboratory the same way; plan 114), `900` (a door of the administrator's), unit tests
  of the form's rules and of the order of the three addresses, and two browser tests:
  the administrator opens a clinic, the message with the link is at the stand-in e-mail
  service, the doctor opens it, chooses a password and reads the clinic's code; the same
  for a partner laboratory, whose contact person reads "Laboratorij".
- `npm run check` passes (727 unit tests). `npm run test:db:lite`: 42 files, 3,517
  tests. Rehearsed on a filled database: applied, no row count changed, the audit there
  passes. Browser tests of the administrator and of accounts: pass in both projects.
- **Not verified:** a real message through Resend (not connected), and the address a
  link gets on Vercel (read from its documentation, not seen).

### The free tier: step 1 of 3 is built (2027-01-01; live since that evening, "Live" below)

The owner: "partner lab is essentialy free tier of this platform , that profile can
send/receive work from dentists/labs but they dont have phases or pricing or anything
they just have work, chat and inquires and thats it and if they enjoy the platform they
can unlock higher tier (regular laboratory with invoices and all that we built)". Asked,
the owner answered: it receives work too; "list of work types (everything same as
laboratory just without worker profiles, detailed stages etc.) they get to see STL,
patient name, clinic and have those 4 simple statuses, price (that needs to be filled
every time so no preset cjenik)"; "they can type price"; "jobs stay and person becomes
owner"; and it still orders from other laboratories with the same login. Then, about
the plan: "dont give them ability to upisi uplatu, we want to push them into becoming
paying customer, add same sidebar as paying laboratory but put a lock symbol on it so
they cannot press that button". That was taken as the go-ahead for step 1.

**The shape.** A partner laboratory that receives work is a row of `laboratories` with
`tier = 'free'`, and its person an owner. Unlocking is a change of that one value by
the administrator: the same laboratory, the same jobs, the same owner (the owner's
answer 4, with nothing moved).

**Step 1, built** (`20270201100000_laboratory_tiers.sql`, `lib/auth/tiers.ts`,
`features/tiers`):

- **The database.** `laboratories.tier` (`full` unless said otherwise).
  `create_laboratory` takes the tier; `unlock_laboratory` (administrator only) makes a
  free laboratory full, once, with an audit entry. The trigger `tier_wall` refuses a
  free laboratory's row on the table each paid part begins with (materials, price
  list, payments, external costs, obračuni, invoices, saved e-mail addresses, salaries,
  the details for invoices, templates and their stages); an employee and an accountant
  cannot be invited into it; a job of it cannot get a second stage. A free laboratory
  starts with one template of one step ("Izrada"), which nobody of it can change.
  `create_simple_job` and `accept_simple_inquiry` are the ordinary two with that
  template and a required price; `start_work` takes the one step for the owner;
  "finished" is the ordinary `complete_stage`. `clinic_job_price` tells a clinic the
  price of its job at a free laboratory, and `clinic_debt()` leaves such jobs out.
- **The four statuses are not stored**: accepted is the started job whose step waits,
  in work the step its owner took, finished the job that is done, delivered its
  delivery record. So history, delivery, the archive, corrections and what the clinic
  reads work as in every laboratory.
- **The owner's screens.** The menu of a full laboratory with a lock on what the free
  tier lacks (text with a lock, never a link or a button), also on "Više", "Postavke",
  the tab "Predlošci", the board "Faze" and the two money pages of a clinic; the first
  page without its cards "Poslovi po fazama" and "Zaposlenici"; a note "Besplatni paket"
  under the menu; the page "Puni paket" (`/vlasnik/paket`), where a typed address of a
  locked page leads. "Novi posao" and "Prihvati upit" ask for "Cijena (€)" in place of
  the template. The job's page has "Status rada" (the four statuses, "Započni rad",
  "Završi rad") in place of the stages, "Cijena posla" (the price and "Promijeni
  cijenu", nothing of payments) in place of "Financije posla", no materials, no
  assignments and no conversation with employees; "Vrati u izradu" on a correction asks
  for a note and no stage. The lists say the four statuses.
- **The clinic** reads "Cijena" on its job's page, and owes a free laboratory nothing
  on "Ordinacija".
- **The administrator**: "Paket" in "Novi laboratorij", the badge "Besplatni paket" on
  the list, "Otključaj puni paket" with a confirmation that says it cannot be undone.
- **The demo on this computer** (`npm run local`) has a free laboratory,
  "Laboratorij Besplatni" (`besplatni@lab.test`), with a clinic, a doctor
  (`uzorak@lab.test`) and three jobs. A hosted demo does not get it (no invented
  administrator there).

**Claude's choices in step 1** (say if any should be otherwise):

- The free laboratory's person signs in in two steps, like every owner.
- A clinic can ask a free laboratory for a correction; the job then returns to
  "Prihvaćeno".
- A free laboratory can add a clinic by hand as well as by code, and register a job
  for it itself ("everything same as laboratory").
- Unlocking has no way back: a full laboratory holds invoices and payments that a
  free one cannot.
- "Brze napomene" and "Korisnici" are locked too: the first are notes for "Završi
  fazu", the second lists employees and the accountant.
- The export, the retention periods and the second step's devices stay open.

**Tests.** `410_tiers` (82 assertions, the story above in the database);
`390_laboratories` names `unlock_laboratory` as the third function with a parameter
for a laboratory; `900_permission_audit` has the five new doors, and section E finds
nothing. `lib/auth/guards.test.ts` compares `FULL_TIER_AREAS` with the owner's pages.
`tiers.spec.ts`: four browser tests in both projects (locked menu and addresses; a job
with a price through the four statuses, no payment, what the clinic reads; an inquiry
accepted with a price and a correction; the administrator opening and unlocking).

**Test results (2027-01-01, this computer).** `npm run check` passes (740 unit
tests). `npm run test:db:lite`: 43 files, 3,599 tests. Rehearsed on a filled database
(every earlier migration and the audit's fixtures in place, then this one): applied,
no row count changed, the audit there passes (44 assertions). Browser tests, both
projects, on their own ports (3100 and 54521): the whole suite in two runs, 99 and 288
passed, 35 skipped as before, none failed; after the last edits (the board of stages
locked, the first page without its two cards of stages and employees, the demo's free
laboratory) the thirteen files they touch ran again: 130 passed, 11 skipped, none
failed. The demo, started on a spare port: the free laboratory has its three jobs, its
doctor reads the three prices and owes nothing.

**Not verified:** anything on the hosted project (the migration is not applied
there); a phone in the hand; "Zatraži puni paket" in a real mail program.

**Applied to the hosted project on 2027-01-01** (the owner: "apply all migrations"):
`20270130100000_invoice_jobs_in_production.sql`,
`20270131100000_clinic_with_first_person.sql` and
`20270201100000_laboratory_tiers.sql`. The dry run named the project "Dental
Laboratory Management System" and exactly these three; a second dry run says the remote
database is up to date. None of them drops or revokes anything the code that is live
uses (`create_laboratory` was made again with a defaulted `p_tier`). The code
followed the same evening ("Live (2027-01-01, evening)" below). Nothing of the three
was looked at on the live site.

**Not built:**

- **Step 2, ordering with the same login**, for every laboratory, free or full. The
  laboratory gets its ordering record (a clinic marked as a laboratory, as today), made
  with it, and its owner switches between "the laboratory" and "ordering". Read in the
  migrations: who a caller is comes from four helpers only (`private.active_role()`,
  `is_owner()`, `current_laboratory_id()`, `current_clinic_id()` /
  `current_dentist_id()`; 341, 53, 74 and 18 uses), so an account that is, at any one
  moment, wholly an owner or wholly the contact person of its ordering record needs no
  policy and no function rewritten, and the matrix, the wall and section E hold for
  each side as they are tested. An account that were both at once would need every
  policy looked at again: not proposed. This step changes those helpers, the core of
  the permissions, and gets the whole audit and a rehearsal on the hosted state. **It
  waits for the owner's yes.** Until then a laboratory that only ORDERS is still a
  clinic marked "Partnerski laboratorij", with a separate login.
- **Step 3, tidying.** The administrator's "Nova ordinacija" loses the kind
  "Partnerski laboratorij" (one is opened on "Laboratoriji"); the demo's partner
  laboratory stays as it is.
- Open with the owner (`OWNER_TODO.md`): limits of the free tier, whether the
  application knows who pays, whether a free laboratory may add a clinic by hand.

### The OIB field says what is wrong (found by the owner, 2027-01-01)

The owner: "oib field isnt working, i enter 11 digits and it says (lab-settings-info za
racun)." The field answered every wrong number with "OIB ima 11 znamenki", also one
that has eleven digits and a wrong check digit. `oibProblem` (`lib/validation/fields.ts`)
now says which of three things it is: something that is not a digit, the wrong number
of digits (with how many were typed), or eleven digits whose last one does not match
the others. The check of the last digit stays. Commit `e7cddf6`, local.

### Three things for clinic people (the owner, 2027-01-01; live since that evening)

The owner: "clinic people should also have authenticator, apply all migrations. create
invoice page on sidebar of dentist profile with list of all invoices (all invoices need
button kreiraj narudzbenicu or preuzmi narudzbenicu if they previously created it). on
dentist profile - jobs add laboratory name and patient name on job card , add it just
after the title separate it with | so it looks like JOB-0001 | Laboratorij xy | [a
name] and then status of job below. keep sent date and expected finish date".

**1. The authenticator** (`20270202100000_clinic_second_step.sql`; P457, P458).

- The database: `private.active_role()` gives a dentist no role before the second step,
  as it does an owner and an administrator, and `private.current_clinic_id()` and
  `private.current_dentist_id()`, the two helpers that recognise a dentist without
  asking for the role, answer nothing then. No policy and no other function changed:
  every one of them asks one of the three. The audit has a twelfth identity,
  `dentist_step1`, which reads its own account and nothing else and passes no
  function's door; `200_second_step` has the story of a dentist with the password
  alone.
- The application: `SECOND_STEP_ROLES` (owner, admin, dentist) beside the switch, used
  by `hasSecondStep`, by `requireOwnerBeforeSecondStep` and by the scripts; a unit test
  compares the list with the roles the last `private.active_role()` names. A doctor's
  first sign-in (after the invitation, or after being approved) is the set-up of a
  device; "Profil" has the card "Prijava u dva koraka" and
  `/doktor/profil/dva-koraka` lists the devices, with the same rules as the owner's
  (never the last one removed). The administrator's invitation dialog says under
  "Doktor" that an authenticator app is needed; the website's sentence about two steps
  names clinics too.
- A lost only device: the system administrator runs `npm run owner:reset-second-step`
  with the doctor's address (the script never looked at the role);
  `docs/second-step-recovery.md` says so. A laboratory's owner cannot.
- **What it means for the accounts that exist**: none of them has a device, so each is
  asked to set one up at its next sign-in and whoever signs in first holds it. On the
  hosted demo that is every doctor (`doktor@lab.test` and the rest), which testers may
  share (`OWNER_TODO.md`).
- **Going live has an order**: the code first, then this migration. With the migration
  and the old code a doctor signs in, is asked for nothing and reads nothing. With the
  new code and the old database a doctor is asked for the device and everything works.
- The demo and the tests: every doctor of the demo gets a device when the demo is made
  (`finishSignIn` in `scripts/lib/second-step.mjs`, which reads from the account's own
  row whether it signs in in two steps); `npm run local` prints where a doctor's code
  is shown, and `npm run demo:reset` prints each doctor's key. In the browser tests
  `apiSignIn` does the same for any account, `signInDentist` types the code, and
  `passSecondStepOnScreen` does the set-up or the code, whichever the screen asks.

**2. The doctor's page "Računi"** (`/doktor/racuni`; P459). The list of the clinic's
invoices moved there from "Ordinacija", with the logo for purchase orders; the debt and
the obračuni stayed. It is in the side menu under "Ordinacija" and, on a phone, a card
on "Profil" (the bar holds four items). Every invoice has "Preuzmi PDF"; one that can
have a purchase order has "Kreiraj narudžbenicu" or, once made, "Preuzmi
narudžbenicu". **Not every invoice can**: `create_clinic_order` makes an order from the
lines of an invoice made in the application, so an uploaded PDF, a cash record and a
cancelled invoice have no such button. That rule is unchanged and the owner is told
(`OWNER_TODO.md`). Where no laboratory shows the clinic its invoices the page says so.

**3. A doctor's row of a job** (P460): "JOB-0001 | laboratory | patient" on the first
line, the badges on the second, then the work type and the days (sent, expected). The
patient comes with the list in the same request (`job_patient_data`, which a clinic's
dentists read); a partner laboratory's job without a patient has two parts. The
laboratory is on every row now, not only when the clinic has several. The owner's
lists still name no patient.

**Test results (2027-01-01, this computer).** `npm run check` passes (741 unit
tests). `npm run test:db:lite`: 43 files, 3,606 tests. The new migration rehearsed on
a filled database (the 42 earlier ones and the audit's fixtures in place): applied, no
row count changed, the audit there passes (44 assertions). Browser tests, both
projects, on their own ports (3100 and 54521): the whole suite, 386 passed, 35 skipped
as before, 2 failed, which was one test in both projects (scenario 3 looked for no
patient anywhere in the document while on "Obavijesti", and found the hidden list of
jobs, which now names the clinic's own patient; it looks at what is shown now); that
file and the second step's ran again with the new test of a clinic's person: 15
passed, 2 skipped, none failed. The demo, started on a spare port and stopped: 34 jobs,
seven doctors with a device; the demo's doctor, the free laboratory's doctor and the
partner laboratory's contact person each read no job and no clinic with the password
alone, and their jobs after the code (15, 3 and 3); the employee and the accountant are
asked for nothing.

**Not verified:** anything on the hosted project (nothing of this is there); a real
authenticator app on a doctor's phone (the screens are the owner's, which were used
with one); a phone in the hand for "Računi" and the new row.

### Live (2027-01-01, evening)

The owner: "yes push it and apply the migration". In this order:

1. The six commits `aab1d3b` to `2cfe72f` pushed to GitHub (`81f47e7..2cfe72f`).
2. Waited for Vercel: the website served the new sentence about two steps, and
   `/doktor/racuni` answered as a page of the application (a redirect to the login).
3. The dry run named "Dental Laboratory Management System (gkbahrrcbdfhziwlznpr)" and
   exactly `20270202100000_clinic_second_step.sql`; applied; a second dry run says the
   remote database is up to date (43 migrations).
4. Checked on the real Data API, reading only and setting no device up: the demo's
   doctor with the password alone is at level `aal1`, has no device, and reads 0 jobs,
   0 clinics, 0 dentists, the own account row, and is refused by `clinic_invoices`
   (`not_allowed`).

**Not verified on the live site:** a doctor's set-up of a device on a phone (nobody of
the demo has one yet: the first to sign in sets it up and holds it), the page "Računi",
the new row of a job, the free tier's screens, "Nova ordinacija". No browser test runs
against the hosted project.

### Six things of 2027-01-01 (night): patients' names, the senior employee, the working owner

**Built and tested on this machine; live since 2027-01-02** ("Live (2027-01-02)"
below). The migrations went before the code: the new code reads
`profiles.can_create_jobs`, `owner_jobs.patient_name` and calls `job_patient_names`,
which the hosted database did not have, while the migrations were compatible with the
code that was live.

The owner's words, in the order they came:

1. "worker in laboratory needs to see patient name, in UI wherever its JOB-XXXX change
   it to patient name (in dentist, worker, owner and free tier lab", and "on owner
   poslovi in table 1st column is 'Broj Posla' change that to Patient Name".
2. "on invoice (pdf) in description only 'vrsta radova' should be listed".
3. "when owner goes to korisnici-pozovi korisnika when someone chooses zaposlenik in
   dropdown make checkbox appear on the bottom 'Moze kreirati poslove' ... copy screen
   that opens when owner goes to poslovi - novi posao ... so that senior worker can
   create jobs when owner is not around".
4. "add calendar to workers sidebar (all unfinished jobs)".
5. "add button on screen owner-poslovi-posao thats called 'posao skraceno' that exports
   pdf file from 'podaci' and 'pacijent' boxes".
6. "on owner make it so that owner can take posao himself and then finish phase and all
   that because in most laboratories owners work as well".

**What was built.**

- `20270203100000_patient_names.sql`: `job_patient_names(ids, numbers)` gives the
  patient's name of a job to whoever may know it (the owner: every job of the
  laboratory; a dentist: the clinic's own; an employee: a job in production, and a job
  a stage of which that employee completed; nobody else), and `owner_jobs` returns
  `patient_name` and sorts by it. Employees still have no policy on `job_patient_data`.
- `20270204100000_employee_creates_jobs.sql`: `profiles.can_create_jobs` and
  `invitations.can_create_jobs` (employees only, by a check), the ninth parameter of
  `create_invitation`, `redeem_invitation` copying it, `set_job_creation` (the owner's
  switch), `private.can_create_jobs()` in `create_job`, and `job_form_options()`.
- `20270205100000_owner_takes_stage.sql`: `take_stage` for the owner too, and
  `reassign_stage` accepting the owner's own id without a notification to oneself.
- Screens: `JobTitle` and the helpers `jobTitle`, `jobNamed`, `jobSpoken`
  (`features/jobs/labels.ts`) on every list, board, calendar, job page, dialog title,
  conversation list, notification, finance list and obračun of the owner, the
  employees and the clinic; the owner's first column "Pacijent"; the invoice PDF's line;
  the checkbox in the invitation and the switch on "Korisnici"; `/zaposlenik/novi-posao`;
  `/zaposlenik/kalendar` (the grid is now shared, `MonthCalendar`); "Posao skraćeno";
  "Preuzmi" and the owner's own name in "Dodijeli" on the owner's job page. The
  website's example of what an employee reads now shows the patient's name, and the
  forms' hints say that employees see the name.

**Decisions made while building (tell the owner).**

- **The job's number stays on screen, small, beside the name.** Two jobs of one patient
  would otherwise be the same line, a job without a name (a partner laboratory's; one
  whose patient data were deleted under retention) would have no name at all, and the
  number is what is said on the phone and typed in the search.
- **An employee reads the name alone**, also for a finished job that person worked on
  (so "Moja aktivnost" names patients). Never the reference or the case.
- **The accountant still reads no patient**; the invoice, its PDF, the purchase order
  and the e-mail never name one (the owner named the dentist, the worker, the owner and
  the free tier, and the invoice's rule is the owner's own of 2026-12-29).
- **The purchase order's line is unchanged** (work type, job number, doctor): the owner
  spoke of the invoice. One word changes it if wanted.
- **A switch on "Korisnici"** was added beside the checkbox of the invitation: an
  employee who already has an account cannot be invited again, so without it the right
  could never be given to, or taken from, somebody who is already there.
- **"Posao skraćeno" leaves out "Predložak" and "Trenutna faza"**, which are in the box
  "Pregled" on screen, because the owner said the phases are irrelevant on it.
- **The retention screen keeps the number**: it is what the owner types to delete.
- Notifications and history entries keep storing the number alone; the name is looked
  up when the page is shown, so nothing new holds a patient's name.

**Found by the tests and fixed.** The guard test refused a comment before the role
check of `takeStageAction`; `100_production_functions` still expected the owner to be
refused by `take_stage` (its story moved to `420`).

**Test results (this machine, 2027-01-02).**

- `npm run check`: lint, types and formatting clean; 76 unit test files, 744 tests pass
  (new: the summary PDF read back, `features/jobs/pdf/summary.test.ts`).
- `npm run test:db:lite`: 44 files, 3,663 assertions pass, among them the new
  `420_work_by_owner_and_senior` (58), `170_scale` (the list with the new column is
  still under 500 ms), `390_laboratories` and `900_permission_audit` (46).
- The three migrations rehearsed on a filled database (every earlier migration, the
  audit's fixtures as committed, then the three): they apply, no table's row count
  changes, `profiles.updated_at` is untouched. The committed audit then differs in one
  line, the intended one: the owner passes `take_stage`.
- Browser tests (`PORT=3100 LITE_PORT=54521`, desktop and phone): 398 pass, 35 skipped
  (the ones that need no second screen size). The first run had 64 failures, all of
  them expectations written for the number (a sentence, a dialog's title, a row that
  began with `JOB-`); they now name the patient. New: `work-by-owner-and-senior.spec.ts`.
- `node scripts/lite/stack.mjs --demo` on a spare port: the seed finishes and checks
  itself, with Ana's right to create jobs.

**Not verified:** a real phone; a screen reader on the new names of the buttons.

### Live (2027-01-02)

The owner: "yes push it and apply the migrations". In this order:

1. The dry run named "Dental Laboratory Management System (gkbahrrcbdfhziwlznpr)" and
   exactly the three migrations `20270203100000_patient_names.sql`,
   `20270204100000_employee_creates_jobs.sql` and `20270205100000_owner_takes_stage.sql`;
   applied; a second dry run says the remote database is up to date (46 migrations).
2. The two commits `66f663d` and `64449e7` pushed to GitHub (`2cfe72f..64449e7`).
3. Checked on the real Data API, reading only, as the demo's employee: 15 jobs in
   production, `job_patient_names` gives 14 names for them (the fifteenth is the
   partner laboratory's job without a patient) in the three columns it has,
   `job_patient_data` itself gives 0 rows, the account's `can_create_jobs` is false,
   and `job_form_options` and `owner_jobs` answer `not_allowed`.
4. Waited for Vercel: the scripts of the login page hold the commit `64449e7`, and
   `/zaposlenik/kalendar` and `/zaposlenik/novi-posao` answer as pages of the
   application (a redirect to the login).

**Not verified on the live site:** nothing was clicked there (no browser test runs
against the hosted project): the new names on the lists, the checkbox in the
invitation and the switch on "Korisnici", the employee's "Novi posao" and "Kalendar",
"Posao skraćeno", the owner's "Preuzmi". Nobody of the hosted demo has the right to
create jobs: the demo there was not made again, so Ana's right exists only on
`npm run local`.

### Two corrections of 2027-01-02 (built and tested; pushed with the declaration)

The owner, after looking at the live site:

1. "on worker profile calendar needs to be under All jobs not my jobs". The calendar
   is every job in production by its day, so it goes with "Svi poslovi": in the side
   menu "Kalendar" is now the second item, right under "Svi poslovi" (it was the
   fourth, after "Dostupni"); the link to it moved from the page "Moji poslovi" to the
   top of the page "Svi poslovi" (on a phone that link is the way to it); and on a
   phone the bar keeps "Svi poslovi" lit while the calendar is open. The card that
   links is now shared (`components/layout/page-link.tsx`). No change of the database.
2. "posao skraceno button is good but i dont want to see JOB-002 field on it". The
   sheet no longer says the job's number: under the patient's name is "Izrađeno" and
   the day. A job without a patient (a partner laboratory's) is headed by its kind of
   work. The number stays in the FILE's name ("Posao-JOB-0027.pdf"), so that two saved
   sheets of one patient do not get the same name; say so if it is to go from there
   too.

Checks: `npm run check` clean (76 files, 744 unit tests); the browser tests of the
menu, the calendar and the sheet (`accounts`, `work-by-owner-and-senior`) on both
screen sizes: 79 passed, 2 skipped. The whole browser suite and the database tests
were not run again: nothing of the database changed.

### The declaration (2027-01-02; built, tested, pushed; its migration applied)

The owner imported the form ("Pravilnik o medicinskim proizvodima - Izjava.pdf") and
said what goes where:

> "owner needs to have a button on financije-računi on r1 invoice next to preuzmi pdf
> (rename preuzmi pdf to preuzmi račun). that button should be called preuzmi izjavu.
> Use pravilnik o medicinskim proizvodima - izjava as template. Redni broj field needs
> to be +1 from last used number (owner should be able to edit that number somehow),
> ime doktora dentalne medicine needs to be Dentist (his company name - the one who
> ordered work), redni broj radnog naloga needs to be narudzbenica number (will explain
> in a bit) and if there is no narudzbenica then patient name is fine. Naziv dentalnog
> laboratorija needs to be the laboratory name, address is lab address. in podaci o
> proizvodu naziv proizvoda needs to be "Vrsta radova" (whatever dentist ordered can be
> multiple and then 1 per row). identifikacija materijala needs to be whatever materials
> worker put in while creating product (name of material and then lot number). checkbox
> always needs to be x marked on YES. on the bottom "proizvod izrađen po namjeni..."
> needs to be patient name and last name."

What was built:

- **`20270206100000_declarations.sql`** (the 47th migration): the table `declarations`
  (one row per invoice: the number), a table of a laboratory's work with its wall, its
  view and its tier wall (45 such tables now); `save_declaration(invoice, number)` and
  `declaration_document(invoice)`, both the owner's alone. The laboratory's "number
  used last" is a row of `counters` (key `declaration`).
- **The form is the owner's file**, copied to `public/templates/izjava.pdf`. It is a
  fillable PDF with 43 fields, so the code reads where each value goes from the form
  itself. The result is the form's page with the values on it and no fields.
- **"Preuzmi izjavu"** on the owner's "Računi", beside "Preuzmi račun" (renamed from
  "Preuzmi PDF"; an old record of cash keeps "Preuzmi PDF", and so does the doctor's
  page), for an R1 made from jobs that stands and has its PDF. It opens a dialog with
  the number (one more than the last, or the declaration's own), the owner confirms or
  changes it, and the sheet is saved as "Izjava-12.pdf".
- The sheet: the number; the clinic's name as on the invoice; "radni nalog" = the
  number of the clinic's purchase order, the patient's name while there is none; the
  laboratory's name and address as on the invoice; a row per job with its work type
  and "Material, LOT number" for each material used on it; X on "DA" in each row; the
  patient at the bottom.

**Choices I made where the owner's words left room** (all in OWNER_TODO):

1. **Nothing of the sheet is stored**, only its number. It is drawn again at every
   press from the data of that moment, so a purchase order made later appears on it,
   and a work type, a material or a patient changed later changes it too. BUILD_PHASES
   wanted a stored copy that never changes, with versions; the regulation asks the
   laboratory to keep the statement for 10 years (15 for implantable devices). **The
   owner keeps the downloaded PDF** until they say it should be stored here.
2. "(MJESTO, DATUM)" and "(IME I PREZIME I POTPIS)" are left empty, for the hand: the
   laboratory's address is one text, so there is no town to print, and the owner did
   not say which day.
3. A number can be used twice (the owner may start from 1 each year); nothing warns.
4. "will explain in a bit" about the purchase order was not explained yet: the number
   is the one of the clinic's "narudžbenica" that exists today (made by the doctor
   from the invoice, so usually AFTER the invoice).
5. The materials of a job are all that were used on it and not taken back, also those
   of a stage that was repeated after a correction. BUILD_PHASES wanted the owner to
   confirm which LOTs are in the final product; not built.
6. A job without a patient (a partner laboratory's) shows its number where the patient
   would be.
7. The accountant gets no declaration (it names the patient); the clinic gets none
   either (BUILD_PHASES: "sharing with the clinic"; the owner spoke of the owner's
   button only).
8. The column "ime proizvođača" of the form's heading is not filled: the owner asked
   for the material's name and its LOT.

**Not built of BUILD_PHASES' Phase 13:** the stored copy and its versions, the archive,
sharing with the clinic, the check before it is made, the owner's confirmation of LOTs
after a repeated stage, and the search "from a LOT to every declaration" (the history
of a LOT lists the jobs it was used on, as before).

**Found by the tests and fixed.** The whole browser run failed once, in the new test:
its invented patient's name is long, and in the short field "radni nalog" it was cut
with "…" whenever its random letters were wide ones. A real name can be as long, so a
value that does not fit a field on one line now takes two lines in smaller letters and
is cut only when two lines do not hold it (`line` in `pdf/layout.ts`; a unit test
draws such a name). The test now counts the name however it was drawn.

**Test results (2027-01-02, this computer).**

- `npm run check`: lint, types and formatting clean; 78 unit test files, 759 tests (the
  sheet is drawn and read back, each value inside the form's own field).
- `npm run test:db:lite`: 45 files, 3,702 tests (`430_declarations` 39, `390` 151,
  `410` 82, `900` 46: the audit, section E included).
- The migration rehearsed on a filled database (every earlier migration and the
  audit's fixtures in place, then this one): applied, no row count changed, the audit
  there passes (44 assertions).
- The demo made on a spare port with the changed seed: finished and checked itself.
- Browser tests, the whole suite, both projects: 401 passed, 35 skipped, 1 failed (the
  one above). After the fix `declarations.spec.ts` twice over on both projects: all
  pass.
- Nothing was tried on the hosted project or on the live site.

**Live (2027-01-02).** The owner: "yes push it and apply the migration". The dry run
named "Dental Laboratory Management System (gkbahrrcbdfhziwlznpr)" and exactly
`20270206100000_declarations.sql`; applied; a second dry run says the remote database
is up to date (47 migrations). The types were generated again from the hosted project:
the declaration's part is what was written by hand, and a few lines stand in the
generator's order now. Then the commits since `64449e7` were pushed to GitHub (the
calendar under "Svi poslovi", "Posao skraćeno" without the job's number, the
declaration). **Not verified on the live site:** nothing was clicked there; the hosted
demo was not made again, so no invoice there has a declaration's number yet (the first
press offers 1).

### Several kinds of work on one job (2027-01-02; live: pushed, its migration applied)

The owner:

> "you need to make a change on novi posao, person needs to be able to select several
> vrsta radova. 1 patient can need multiple vrsta radova for example [a patient] needs
> ALLON4, Keramička krunica, Proteza. both dentist, owner and worker (who is allowed to
> create jobs) need the ability to select multiple items. all that items should be on 1
> job. Owner can then choose phase accordingly (he will have template for all
> combinations). if you dont understand something then ask"

Asked and answered the same day:

| Question                                                 | The owner's answer                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How many of a kind (three crowns)?                       | "Quantity per kind"                                                                                                                                                                                                                                                                                                                                                                           |
| The job's price                                          | "Sum, one amount"                                                                                                                                                                                                                                                                                                                                                                             |
| The invoice                                              | "One line per kind"                                                                                                                                                                                                                                                                                                                                                                           |
| The declaration's rows, and which materials beside which | "worker when he takes a phase needs to be able to select vrsta rada hes working on for example phase 3 is for allon4 and has 1 set of materials and then those materials should be on izjava next to allon4 but phase 4 of that patient is regarding keramicka krunica and then worker selects keramicka krunica and enters materials that will be shown on izjava next to keramicka krunica" |

Then four things I proposed and the owner confirmed ("yes all four are right, start
building"): (1) "Promijeni cijenu" on a job with several kinds has a field per kind and
the job's price is their sum; (2) the kind of a stage is chosen on "Završi fazu", above
the materials, and "Preuzmi" stays one press; (3) a choice "Sve vrste radova" for a
stage of the whole job, whose materials are printed beside every kind; (4) a job with
one kind shows no such list anywhere.

**What was built** (`20270207100000_job_work_types.sql`, `features/work-types`).

- **The list.** `job_work_types`: a row per kind of a job, with its place in the list
  and a quantity (1 to 999); the 46th table of a laboratory's work, behind the wall,
  read by whoever reads the job (owner; an employee while the job is in production; the
  clinic's doctors), written by nobody directly. `jobs.work_type_id` stays and is the
  first kind; a trigger gives every new job its row, and the migration gives every
  existing job its one kind, once. `create_job`, `create_simple_job`, `update_job`,
  `submit_inquiry` and `update_inquiry` take `p_work_types` beside `p_work_type_id`; a
  caller that sends no list makes a job of that one kind. A kind new on a job must be
  one its laboratory offers today; a kind a stage was done for cannot be taken off.
- **The forms.** `WorkTypesField` (one component) on the owner's and the senior
  employee's "Novi posao", the owner's "Uredi posao", the doctor's "Novi upit" and
  "Uredi upit": a row per kind with "Količina", "Dodaj vrstu rada", "Ukloni". A kind
  another row has is not offered. Sent as JSON in one hidden field. A draft of an
  inquiry kept on a device from before is dropped (its version went from 1 to 2).
- **The name.** Every list, page, PDF and export that named a job's work type names all
  its kinds: "Implantat, Keramička krunica × 3, Proteza" (`private.job_work_label` in
  the functions, `workLabel` in the queries). The owner's filter and search find a job
  by any of its kinds.
- **The price.** From the clinic's list: each kind's price times its quantity, added
  up; one kind without a list price leaves the job without a price. The split is
  `job_financials.price_lines` (owner only). `job_price_lines` and
  `set_job_price_lines` are the owner's form; `set_job_price` with a new figure forgets
  the split. The split is trusted only while it names exactly the job's kinds and adds
  up to the price.
- **The stage.** `job_stages.work_type_id`, from `complete_stage(…, p_work_type_id)`.
  "Završi fazu" (the employee's page and the owner's dialog) asks on a job with several
  kinds and requires an answer; the choice is kept in the unsent form's draft. A
  finished stage shows "Vrsta rada: …" to the owner and the employees.
- **The invoice.** Still one stored row per job (`invoice_items`: the whole label, the
  job's price), with `lines`: what is printed. A line per kind while the price is known
  kind by kind; one line otherwise. `invoice_document` gives the printed lines; the PDF
  code did not change. On an invoice that stands the split cannot change either.
- **The declaration.** A row per kind, with the materials of the stages done for it and
  of the stages done for the whole job.
- **The demo.** Job 10 (the demo clinic's) is now a bridge and two crowns; its first
  stage was done for the bridge. Still 34 jobs.

**Decisions I made where the owner's words left room** (also in `OWNER_TODO.md`).

1. A kind is on a job once; "two of the same" is its quantity. Up to twenty kinds.
2. The quantity is not printed as a separate column: it is part of the name
   ("Keramička krunica × 3"), on screen, on the invoice and on the declaration. The
   amount of such a line is for all three.
3. When the list does not price one of the kinds, the job has no price at all.
4. Changing a job's kinds later does not change its price (nothing copied the list to
   a job later before, either). The amounts per kind are then unknown until typed, and
   an invoice made meanwhile prints one line for the job.
5. Either every kind has an amount or none has: "Promijeni cijenu" refuses some.
6. A job priced as ONE figure (typed that way, or a free laboratory's) is one line on
   the invoice, naming all its kinds; its declaration still has a row per kind.
7. A stage repeated after a correction says its kind again when it is finished.
8. **A purchase order (narudžbenica) has the invoice's printed lines** (the owner,
   after reading the first report, 2027-01-02: "narudzbenica needs to have line per
   item"; it had been left with one line per job because of "lets not touch
   narudzbenica"). `clinic_order_document` hands over what `invoice_document` does: a
   line per kind with its amount where the invoice prints one, each with the job's
   number and the doctor. Three crowns are one line ("Keramička krunica × 3"), as on
   the invoice. Nothing else of the order changed (its number, its day, one per
   invoice), and the code that draws it is untouched. The change is in the same
   migration, which was not applied yet.
9. The kind of a finished stage cannot be corrected afterwards. There is no screen for
   it; say if one is needed.
10. Jobs that exist keep their one kind with quantity 1, and their finished stages
    count as done for the whole job.

**Found and fixed while testing.**

- The generator of the migration wrote a column's name as a type in one function
  header (`price_source`); the migration did not apply. Fixed in the generator.
- `set_job_price_lines` counted rows, so the same kind twice could stand in for a
  missing one. It now counts distinct kinds (`440`: "every one of them, once").
- Two expectations of my own were wrong, not the code: an employee no longer reads a
  job that is finished (so the stage's kind is read before the last stage), and typing
  the same price again is no change, also on an invoiced job.
- The two-laboratory inquiry: choosing a laboratory that makes one kind no longer chose
  that kind by itself (the whole browser suite found it: `connections.spec.ts`, both
  projects). The list now starts again when nothing is chosen yet, too.
- **The backup rehearsal's own expectation was out of date** (not this work: since the
  demo on this computer has a free laboratory with three jobs of its own,
  2027-01-01): it expected the restored owner to read every job of the database (37)
  and the owner rightly reads the laboratory's 34. It now compares with what the same
  owner read before the backup.

**Test results (2027-01-02, this computer).**

- `npm run check`: lint, types and formatting clean; 80 unit test files, 779 tests (the
  list of kinds and its field are new; the forms' and drafts' tests follow the list).
- `npm run test:db:lite`: 46 files, 3,766 tests (`440_job_work_types` 64, the last
  three about the purchase order's lines; `390` and `900` with the new table, the two
  new functions and the two list parameters; section E included). Run again in full
  after the purchase order's function was added to the migration.
- The migration rehearsed on a filled database (the 47 applied migrations and the
  audit's fixtures in place, then this one): applied; no row count of an existing
  table changed; each of the 8 jobs there got exactly its one kind, once, in its own
  laboratory; nothing of the fill is in the audit log; no split of a price and no
  printed line was invented; the audit there passes (44 assertions). Rehearsed again
  after the purchase order's function was added: applied, no row count changed. (The
  rehearsal lists the tables and functions BEFORE it applies the migration, so with
  the audit as it is committed now it reports the new table and the two new functions
  as missing, eight assertions that name nothing else; the audit itself, in the whole
  suite above, passes.)
- `npm run backup:rehearse`: 18 of 18 checks (62 tables, 2,484 rows, 13 files restored
  identically). It makes the demo with the changed seed, which finished and checked
  itself.
- Browser tests, the whole suite, both projects: 406 passed, 35 skipped, 2 failed (the
  one test above, on both projects). After the fix: `connections`,
  `scenario-1-dentist-inquiry`, `partner-laboratory` and `job-work-types` on both
  projects, 33 passed, 4 skipped. `job-work-types.spec.ts` reads the invoice's PDF (a
  line per kind) and the declaration's PDF (a row per kind, the materials beside the
  right ones) back from the downloads. After the purchase order's lines:
  `job-work-types` (the doctor presses "Kreiraj narudžbenicu" and the order's PDF has
  the three lines, each with the job and the doctor), `job-invoices`, `logos` and
  `declarations` on both projects, 32 passed, 1 skipped. The whole suite was not run
  again after the two later changes.
- The types file was extended with the difference between the generator's output
  before and after the migration (a throwaway database). Generated again from the
  hosted project after the migration was applied there: identical, no change.

**Live (2027-01-02, the owner: "yes push it and apply the migration").** The dry run
named the project "Dental Laboratory Management System" and this one migration;
`20270207100000_job_work_types.sql` was then applied, the hosted project holds 48
migrations, the same as the repository, and the commits were pushed to GitHub, from
where Vercel builds.

**Not done, not verified.**

- Nothing was tried on the hosted application itself after the push (no browser test
  runs against the hosted project); the owner looks at it there.
- Not tried on a real phone. The hosted demo gets no job with several kinds unless it
  is made again (which deletes what is there, and needs the owner's yes for that run).
- `FUNCTIONAL_SPECIFICATION.md` and `CLAUDE.md` describe it; `OWNER_TODO.md` lists the
  choices for the owner to confirm.

### Money by kind of work, and the declaration's place and day (2027-01-02; live: pushed, its migration applied)

The owner, with a picture of obračun O-3/2027 (one job, three kinds, one line of
7.700,00 €):

> "everything is good (izjava and racun) but on owner-financije-racuni-obracun it
> shouldnt be one line it should list all jobs individually so obracun o-3 should have 3
> lines for vrste radova it shouldnt be 1 line saying allon4 allon5 allon6 it should
> have 3 lines. because he can talk to dentist and then dentist says okay create invoice
> for allon4 and allon5 but allon6 i will pay in cash. in that case owner goes to upisi
> uplatu , selects allon6 and enters amount. After doing that payment he should see that
> allon6 is paid he clicks on Izradi r1 and then r1 invoice is created with unpaid items
> (in this case allon4 and allon5). After that invoice is made he can click on preuzmi
> izjavu and that izjava will be filled only with items that are on the invoice, in this
> case allon4 and allon5 and their items. also on izjava for field mjesto,datum choose
> city from laboratory address and choose today date (owner should also be able to edit
> izjava after creating it (same as izjava number)."

Nothing was asked back: the words say what is wanted. The choices made where they leave
room are listed for the owner in `OWNER_TODO.md` and below.

**What was built** (`20270208100000_money_by_kind.sql`; `features/finance`,
`features/statements`, `features/invoices`, `features/declarations`).

- **A part of a job.** A job whose price is known kind by kind has a part per kind;
  every other job has one part. Nothing is stored about a part: `private.job_parts`
  works out each part's amount, what was paid of it and the invoice that covers it, and
  `private.statement_lines` gives an obračun its lines from it. Two facts are stored,
  where each already belonged: `payment_allocations.work_type_id` (the kind an amount
  pays), and the kinds an invoice's row of a job prints (`invoice_items.lines`, there
  since the invoice got a line per kind).
- **The obračun.** `statement_detail`, `clinic_statements` and `clinic_open_jobs` return
  a row per part (a new column `work_type_id`); the counts on the list of obračuni
  still count jobs. "Ukloni" takes a job off as a whole, and is on its first line.
- **The payment.** `record_payment` and `allocate_credit` take `"work_type_id"` in a
  row of the allocations; `reverse_payment` takes back what each kind got. A payment
  that names no kind, on a job with parts, counts towards its kinds in the order of the
  list. The form's ticks are the parts.
- **The invoice.** `create_invoice(…, p_parts)`: the lines that were ticked. A job can
  be on several invoices that stand, each with other kinds, so the unique index "one
  standing invoice per job" is gone and the function keeps "one per part". The row of
  `invoice_items` names the kinds this invoice covers and their sum. What an invoice
  has been paid (`invoice_payment_states`, `clinic_invoices`, `overdue_invoices`) is the
  payments of the kinds it covers. The purchase order and the declaration already read
  the invoice's printed lines, so they hold the invoiced kinds alone with no change of
  their own; the declaration's materials are those of the stages of those kinds.
- **The declaration's place and day.** `declarations.place` and `.issued_on`;
  `declaration_document` proposes the city of the issuer's address on the invoice
  (`private.city_of`) and today, or returns what was saved; `save_declaration(invoice,
number, place, day)`. The dialog has "Mjesto" and "Datum" beside the number, and the
  sheet writes "Split, 02.01.2027." into the form's field for "(Mjesto, datum)".
- New refusals, each with its Croatian sentence: `job_kinds_invoiced` (the kinds of a
  job on a standing invoice cannot change), `invoice_parts_changed`,
  `allocation_kind_unknown`, `declaration_place_invalid`, `declaration_date_invalid`.

**Decisions** (for the owner to confirm; `OWNER_TODO.md` has them in plain words).

1. A job is a line per kind only while its price is known kind by kind; a job with one
   figure typed for all its kinds stays one line.
2. A kind something was paid of gets no invoice (the rule a job had).
3. One job can be on several invoices, each with other kinds.
4. The kinds of a job on an invoice that stands cannot be changed.
5. Invoices made before keep all their kinds; no row of money was rewritten by the
   migration (it adds two columns, an index, and replaces functions).
6. In "Izradi R1" the lines of one job start ticked; with several jobs none does, as
   before.
7. "Edit the declaration" is the dialog of its number, with the place and the day.
8. The owner's page of a job still shows what was paid of the job as a whole.

**Found by the tests and fixed.**

- `create_invoice` answered "not on the obračun" for a call that named an invoiced job
  and a job of another obračun, where it always said "already invoiced": the order of
  the two checks was put back (`280`, assertion 41).
- With a job's kinds as separate lines, "Izradi R1" opened with nothing ticked, where
  the same job had started ticked as one line (`job-work-types.spec.ts`): the lines of
  one job start ticked.
- `owner_statements` would have counted lines where its texts say jobs ("još 1 posao za
  naplatu"): it counts distinct jobs.

**Test results (this computer).**

- `npm run check`: lint, types, formatting, 790 unit tests (11 new: a part's key, the
  shares of a payment by kind, the lines sent to "Izradi R1", which kinds an invoice's
  row covers, the declaration's place and day as typed and on the sheet, and the drawn
  PDF with "Zagreb, 02.01.2027." inside the form's field "(Mjesto, datum)").
- `npm run test:db:lite`: 47 files, 3,815 tests, none failed. New: `450_money_by_kind`
  (40 assertions, the owner's story step by step: three kinds, cash for the third, an
  invoice of the two others and of a second job, what that invoice is paid, the order's
  and the declaration's lines, parts named one by one, a job on two invoices, a payment
  that names no kind, reversals, a price below what a kind was paid, a price as one
  figure). `430_declarations` has 48 (9 new: the place and day proposed, saved, kept
  when the number alone changes, the audit entry, what is refused, how a city is read
  from an address). `900_permission_audit` (46) and `390_laboratories` (151) pass with
  the new column, functions and parameter.
- Browser tests, the whole suite, both projects: 410 passed, 35 skipped, none failed.
  New: `money-by-kind.spec.ts`, the story on screen: three lines on the obračun, "Upiši
  uplatu" with the third kind alone, "Izradi R1" offering the other two, the invoice's
  PDF, "Poslovi na računu", the invoice's own "Upiši uplatu", the declaration's dialog
  (place and day proposed, required, changed, saved, changed again) and its PDF, the
  closed obračun, the clinic's view and its purchase order's PDF. A first run of the
  related specs had three tests failing on both projects: two expectations of tests (a
  reworded sentence; an amount field has no thousands separator) and the ticks above.
- The migration rehearsed on a database that already holds rows (the audit's fixtures):
  applied, no row count changed, `profiles.updated_at` untouched, the audit afterwards
  44 assertions, none failed.
- `npm run backup:rehearse`: 18 of 18 checks (62 tables, 2,489 rows, 13 files restored
  identically), with the demo made by the changed seed: it now has an obračun of the
  job with two kinds ("Karlo Probni": a bridge and two crowns), untouched, to try the
  story on with `npm run local`.
- The types file was extended with the difference between the generator's output
  before and after the migration (a throwaway database). Generated again from the
  hosted project after the migration was applied there: the same, but for how one line
  is wrapped.

**Live (2027-01-02, the owner: "yes push it and apply the migration").** The dry run
named the project "Dental Laboratory Management System" and this one migration;
`20270208100000_money_by_kind.sql` was then applied (before the push: the new code asks
for columns the old database did not have, while the old code runs on the new
database), the hosted project holds 49 migrations, the same as the repository, and the
commits were pushed to GitHub, from where Vercel builds.

**Not done, not verified.**

- Nothing was tried on the hosted application itself after the push (no browser test
  runs against the hosted project); the owner looks at it there.
- Nothing was tried on a real phone. The hosted demo does not get the new obračun of
  the job with two kinds unless it is made again (which needs the owner's yes).
- The owner's page of a job does not show payments kind by kind (decision 8).

### The purchase order is made from the job; "Završeni poslovi"; the declaration's place is fixed (2027-01-02; live the same day)

The owner:

> "okay i found logic for narudzbenica, when dentist is logged in his account. He has
> Poslovi and računi (if im not mistaken when owner creates r1 invoice it shows on
> računi). Dentist should have "Kreiraj narudžbenicu" when he goes to Poslovi and
> presses on Posao. He should be able to select items that will be in narudzbenica
> (materials arent visible there). For example JOB-0003 he can select create
> narudzbenica for poslovi ALLON6 and ALLON5. That narudzbenica should be downloadable
> for Owner (laboratory) from his profile. He should see it under Poslovi-posao and then
> in files (where he can see STL files, pdfs and all that). add another column next to
> "svi poslovi ordinacije and samo moji" called "finished jobs" and all Poslovi that
> dentist marked as paid (Unesi uplatu (non R1)) and R1 invoiced Poslovi should go
> there. It will work like this: Dentist sends Upit, owner accepts it and starts working
> on it. Dentist creates narudžbenica (for his selection of items) and owner creates
> obračun. Then owner creates R1 for items matching narudžbenica and "unesi uplatu" for
> jobs that are not in narudzbenica when dentist pays him. After all that is done owner
> creates Izjava, izjava should check if there are any Narudžbenica created and take
> narudzbenica number and that should be in field "REDNI BROJ RADNOG NALOGA" , if there
> are no Narudžbenica then patient name is there. Under mjesto/datum , mjesto is always
> the same and always city lab is in (for example Osijek) but date should be modifiable
> (so just remove modify on place and keep modify on date and broj izjave)"

**Asked, and the owner's answers.**

| Question                                              | Answer                          |
| ----------------------------------------------------- | ------------------------------- |
| Prices on the new narudžbenica?                       | "Items only, no prices"         |
| The old "Kreiraj narudžbenicu" on "Računi" (from R1)? | "Remove it"                     |
| How many per job?                                     | "Several, and can be cancelled" |
| A finished job: moved to the new tab, or shown twice? | "Move it"                       |

**What was built** (`20270209100000_orders_from_jobs.sql`; `features/orders`, and changes
in `features/statements`, `features/invoices`, `features/declarations`,
`features/jobs`).

- **The table.** `purchase_orders` now holds two kinds of order: the ones made from an
  invoice before (they hang on `invoice_id`, untouched) and the new ones, which hang on
  `job_id` and hold `items` (what was ordered: the kind, its name that day, its
  quantity), `cancelled_at` and `cancelled_by`. Three checks say which columns go with
  which kind; the wall's links cover both parents; a row changes once, when a job's
  order is cancelled, and is never deleted. No second foreign key between two tables.
- **The doctor's functions.** `create_job_order(job, kinds)`: a job of the doctor's
  clinic that the laboratory accepted; kinds of that job; a kind is on one standing
  order; the same kinds twice answer with the order that is there; the number comes
  from the clinic's own series. `cancel_job_order(order)`: while no kind of it is on an
  invoice that stands. `create_clinic_order` is dropped.
- **The readers.** `job_orders(job)` and `job_order_document(order)`, for the dentists of
  the clinic and the owner of the job's laboratory. Neither returns an amount or
  anything of a patient. Dentists still have no policy on the table.
- **The screens.** The card "Narudžbenice" on the doctor's page of a job (make,
  download, cancel) and on the owner's, right under the files (download alone). The PDF
  is the invoice's layout without a total: the kind and its quantity, the job's number,
  the doctor.
- **The obračun.** `statement_detail` and `clinic_statements` return `order_numbers` for
  each line; the line shows "Narudžbenica N-1/2027". "Izradi R1" opens with the ordered
  lines ticked; "Upiši uplatu" with the others and their sum, when there are both.
- **The declaration.** `declaration_document` names as the work order every standing
  order that holds a kind the invoice covers (and an order made from the invoice
  itself); the patient while there is none. The place is the city of the laboratory's
  address, read and never typed: `declarations.place` is dropped,
  `save_declaration(invoice, number, day)`. Where the invoice's copy of the address
  names no city, the address of "Podaci za račun" as it is today.
- **"Završeni poslovi".** `clinic_settled_jobs()`: the clinic's jobs whose every part is
  on an invoice that stands or paid in full (parts as the money counts them). The
  doctor's list has three tabs; a settled job is on the third alone.
- **A kind on a standing order stays on its job** (`work_type_ordered`).
- `clinic_invoices` no longer says whether an order can be made; "Računi" only downloads
  an order that exists.
- New refusals, each with its Croatian sentence: `order_items_invalid`,
  `order_item_taken`, `order_job_not_accepted`, `order_item_invoiced`,
  `work_type_ordered`; `order_not_found` got the order's own words.
- The demo: the doctor orders the delivered job before its invoice, and the first kind
  of the job with two kinds, so `npm run local` shows both forms pre-ticked.

**Decisions** (for the owner to confirm; `OWNER_TODO.md` has them in plain words).

1. "Dentist marked as paid (Unesi uplatu)" is read as the owner's "Upiši uplatu": a
   doctor records no payment.
2. A free laboratory's job, which is never paid here, is finished once delivered.
3. A settled job that waits for the doctor also stays under "Čeka vaš odgovor".
4. The ticks of the two forms are a suggestion, not a rule of the database.
5. The declaration names every order that holds an invoiced kind.
6. A kind on a standing order cannot be taken off the job.
7. An order is made for any accepted job, also a finished one and a kind already paid.
8. The order names the job's number and the doctor, never the patient; its date is the
   day it was made.
9. The laboratory's copy of an order has no logo (whose logo a call is about comes
   from the account, and no function takes a parameter for it).
10. Only the owner reads an order in the laboratory.
11. No city in the address: the declaration has the day alone and the dialog says to
    enter the address.
12. A cancelled order is not downloaded by either side.

**Found by the tests and fixed.**

- The unit test that wants a Croatian sentence for every code a migration raises failed
  when the sentence of `declaration_place_invalid` was taken out with the field: the
  applied migration of 2027-01-02 still raises it, so the sentence stays.
- The type check found `create_job_order` missing from the hand-extended types file.
- "Upiši uplatu" on an obračun said two things at once where some lines were ordered
  and some not (the ordinary hint and the new one): the new sentence stands alone.
- `ClinicJobDetail` would have carried a made-up "not settled": whether a job is
  settled is read with the LIST alone (`ListedClinicJob`).
- The rehearsal on a filled database first failed in the audit, not in the migration:
  the audit lists the functions and counts the rows before its checks, and this
  migration drops a function and changes another's parameters. The rehearsal now makes
  the committed data, applies the migration and only then lets the audit read the
  catalogue.

**Test results (this computer).**

- `npm run check`: lint, types, formatting, 799 unit tests in 81 files (new:
  `features/orders/pdf/job-order.test.ts`: the order's document as read from the
  database, its PDF with the kinds and quantities and no amount, the partner
  laboratory's word for the doctor, the form's sentences; the declaration's tests now
  expect no typed place).
- `npm run test:db:lite`: 48 files, 3,870 tests, none failed. New:
  `460_orders_from_jobs` (53 assertions, the story step by step: three jobs and an
  inquiry, six orders, the doors, the lists and documents, a kind that cannot leave
  its job, the obračun's lines with their orders, cash and an invoice, the
  declaration's work order and place with the fallback to today's address, the
  finished jobs, a cancelled invoice freeing the order, the row that cannot be
  changed, the audit entries). `410_tiers` has 84 (a free laboratory's delivered job
  is finished; after the unlocking it is not). `270`, `430`, `440` and `450` make an
  order of the old kind by hand, since no function makes one any more.
  `900_permission_audit` (46) and `390_laboratories` pass with the new functions, the
  new fixture and the parameter `p_order_id`.
- Browser tests, the whole suite, both projects: 412 passed, 35 skipped, none failed.
  New: `orders-from-jobs.spec.ts`, the owner's story on screen: the doctor's box
  "Narudžbenice" (nothing ticked is refused, two kinds ordered, the PDF without a
  price or a patient, a second order made and cancelled), what another clinic's
  doctor, an employee and the accountant get with a script (nothing), the owner's
  page of the job (the list, the download, no button to make or cancel), the obračun's
  lines, both forms as they open, the cash and the R1, the declaration's dialog (the
  place as text, no field) and its PDF (the order's number; the patient once), the
  order that can no longer be cancelled, "Računi" without "Kreiraj narudžbenicu", and
  the three tabs of the doctor's list. `separation.spec.ts` has the order among what
  another laboratory's owner cannot reach. Five older specs were changed for the
  removed button and the fixed place.
- The migration rehearsed on a database that already holds rows (the committed audit's
  data, with an order made from an invoice): applied, no row count changed,
  `profiles.updated_at` untouched, the audit afterwards 46 assertions, none failed.
- `npm run backup:rehearse`: 18 of 18 checks (62 tables, 2,491 rows, 13 files restored
  identically), with the demo made by the changed seed (two orders made from jobs).
- The types file was extended with the difference between the generator's output
  before and after the migration (a throwaway database), and then generated from the
  hosted project after the migration was applied there: the same, but for how two
  entries are wrapped.

**Live (2027-01-02, the owner: "yes push it and apply the migration").** The dry run
named the project "Dental Laboratory Management System" and this one migration;
`20270209100000_orders_from_jobs.sql` was then applied (before the push: the new code
asks for functions the old database did not have), the hosted project holds 50
migrations, the same as the repository, and the commits were pushed to GitHub, from
where Vercel builds.

**Not done, not verified.**

- Nothing was tried on the hosted application itself after the push (no browser test
  runs against the hosted project); the owner looks at it there.
- Nothing was tried on a real phone.
- The hosted demo gets no order made from a job unless a doctor makes one there, or the
  demo is made again (which needs the owner's yes for that run).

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
- **After Phase 4:** the migration `20261228100000_dentist_inquiries.sql` is **not applied
  there yet** (it needs the owner's yes). `lib/supabase/database.types.ts` was extended by
  hand in the generator's own shape for what that migration adds; generate it again
  (`npm run db:types:remote`) once the migration is applied, and compare.
- **After Phase 5:** the migration `20261228200000_production.sql` is **not applied there
  either**. Two migrations are waiting for the owner's yes, and they must be applied in
  order. The types file was extended by hand again, in the generator's shape.
- **After Phase 6:** the migration `20261228300000_materials_and_lots.sql` is **not
  applied there either**: three migrations are waiting, to be applied in order. It also
  creates a second private bucket, `documents`. The types file was extended by hand again.
- **After Phase 7:** the migration `20261229100000_communication_prototypes_corrections.sql`
  is **not applied there either**: four migrations are waiting, to be applied in order. It
  also creates a third private bucket, `internal-files`. The types file was extended by
  hand again.
- **After Phase 8:** the migration `20261230100000_delivery_archive_overview.sql` is
  **not applied there either**: five migrations are waiting, to be applied in order. The
  types file was extended by hand again.
- **After Phase 9:** the migration `20261231100000_invoices.sql` is **not applied there
  either**: six migrations are waiting, to be applied in order. The types file was
  extended by hand again. The demo data have not been put there, and
  `npm run demo:reset` has not been run.
- **After Phase 10:** its five migrations (`20270101100000_owner_second_step.sql`,
  `20270102100000_backup_log.sql`, `20270103100000_export_log.sql`,
  `20270104100000_retention.sql`, `20270105100000_login_limits.sql`) are **not applied
  there either**: eleven migrations are waiting, to be applied in order. From the first of
  them on, the owner's account needs the second step, and the fourth adds the one policy
  that lets a stored file be deleted. The types file was extended by hand again. No
  backup has been made of that project, and nothing has been restored into one.
- **After Phase 11:** the migration `20270106100000_prices_and_payments.sql` is **not
  applied there either**: twelve migrations are waiting, to be applied in order. The types
  file was extended by hand again.
- **After Phase 12:** the migration `20270107100000_job_invoices.sql` is **not applied
  there either**: thirteen migrations are waiting, to be applied in order. The types file
  was extended by hand again.
- **After Phase 14:** the migration `20270108100000_salaries_and_results.sql` is **not
  applied there either**: fourteen migrations are waiting, to be applied in order. The
  types file was extended by hand again.
- **2026-12-29, one patient per document, the jobs of each document, purchase orders,
  the employees' menu** (four requests of the owner, **applied to the hosted
  project on 2026-12-29** with the owner's yes: migrations `20270114100000_invoice_one_patient.sql` and
  `20270115100000_purchase_orders.sql`; the types are generated from it).
  - "1 patient should have 1 invoice and on that job there can be 1..* jobs": a made
    document holds the jobs of one patient (P336). "Izradi račun" groups the clinic's
    jobs by patient and, once a job is ticked, the other patients' jobs wait; the
    database refuses a mixture whatever the screen does.
  - "add dropdown on each invoice with all jobs included … pricing per job and invoice
    total": every document made here has "Poslovi na računu" on the owner's list: the
    patient, each job (a link to it) with its amount, and the total; read when opened,
    dropped when closed (P337).
  - "add narudzbenice to stomatolog … button Kreiraj Narudzbenicu": on the dentist's
    page "Ordinacija" each R1 invoice made here has "Kreiraj narudžbenicu", which makes
    the clinic's purchase order and saves its PDF; afterwards "Preuzmi narudžbenicu"
    (P338, P339). The owner wrote that an invoice "needs to be (and it currently is)
    downloadable from Dentist profile"; it was so only for clinics switched on by
    hand, so showing a clinic its invoices is now on from the start (P340).
  - The employees' menu is "Svi poslovi", "Moji poslovi", "Dostupni" (the first page
    after signing in is still "Moji poslovi").
    Tests: `npm run check` pass (645), `npm run test:db:lite` 2,743 passed in 33 files;
    browser tests 306 passed, 37 skipped (two older tests were changed to the new default
    of P340); `npm run backup:rehearse` 17 checks (the demo makes one order). Looked at on a
    screenshot: the owner's list with "Poslovi na računu" open and the employees' menu on
    a phone; not looked at: the form grouped by patient and the dentist's button (the
    browser tests press both).
- **2026-12-30, speed** (the owner: "everything is slow … when i click on navigations
  everything is really slow … test everything and speed up, functionalities should be
  intact"). **Not pushed yet, so the live site is as slow as it was**; no change to the
  database.
  - What was measured on the live site, as the demo owner, clicking through the menu
    (reading only): after a click nothing changed on screen for 0.35 to 1.1 s (median
    0.69 s, 24 clicks), then the page appeared at once. Two causes. The server's code ran
    in Washington (Vercel's default; the answer's header said `iad1`) while the database
    is in Frankfurt, so each request to the database crossed the ocean and back, and a
    page makes two to seven of them one after another. And nothing on screen said that
    the click had worked.
  - `vercel.json` moves the server's code to Frankfurt (P341). This is the large part,
    and it **cannot be seen before it is deployed**.
  - A click is answered at once: a bar along the top, the old page faded, the pressed
    item of the menu drawn as current (P343).
  - A page asks for its data beside the role check, not after it (P342); the pages of a
    job ask for the whole card at once (P344); a clinic and its dentists, a file's
    uploaders and its picture links, a dentist's jobs and their approvals each travel
    together now.
  - Measured locally, with 100 ms added to every request to stand for distance (the
    stand-in Auth costs two steps per page that the real one does not, so these are
    upper bounds): the time until anything shows that a click worked went from the
    whole wait (owner: median 628 ms, slowest 1.5 s; every one of 43 clicks over 300 ms)
    to about 10 ms on every click. The page itself: owner, median 628 → 466 ms, slowest
    1784 → 882 ms (a job's page: 8 steps of requests → 4); employee 858 → 472 ms; dentist
    911 → 509 ms; accountant 816 → 565 ms.
    Tests: `npm run check` pass (649 unit tests; the guard of pages has two new rules:
    nothing is waited for before the check but the address, and no clock is read there
    without `await io()`), `npm run test:db:lite` 2,743 passed in 33 files (the database
    did not change), browser tests 306 passed and 37 skipped on the whole suite, then
    `navigation.spec.ts` (new: a held click shows the bar, the faded page and the
    highlighted item, and all three go away) and `overview.spec.ts` again after the last
    three edits: 17 passed; `npm run backup:rehearse` 17 checks. Looked at on
    screenshots, desktop and phone: a held click. **Not verified:** the speed of the
    live site after the move to Frankfurt, which exists only once this is deployed.
  - Found on the way: with the reads started before the check, a page that reads the
    clock above its check (the calendar) was refused by Next.js while it prepared the
    page ahead of a click, and a read with a clock in its default argument
    (`listInvitations`) stopped the build. Hence P345 and `await io()` in the calendar.
- **2026-12-30, the "obračun" before invoicing, and every job has a patient** (the
  owner: "he picks ordination … Now he needs extra field Patient … That part shouldnt be
  called invoice … Transaction … next to Dovrsi button there needs to be a button Record
  Payment and Create R1"; then eleven answers, of which: "Obracun is fine", "it doesnt
  need to be pdf, it can be a number but its screen only (it needs to be visible on
  dentist profile as well)", "jobs still in production can be selected as well", "job
  ALWAYS has a patient and make that field mandatory", "you can delete previous ones as
  they are all demo"). **Committed, not pushed. The migration
  `20270116100000_statements.sql` is NOT applied to the hosted project, and the demo
  there is the old one**: each needs the owner's yes. The types file was extended by
  hand in the generator's shape; generate it again once the migration is applied.
  - "Novi obračun" (`/vlasnik/racuni/izradi`, the old address of "Izradi račun"): the
    clinic, then the patient, then that patient's jobs, in production or finished
    (P346 to P349). The obračun gets a number (`O-1/2027`) and is shown on screen only.
  - "Računi" holds the obračuni above the invoices: open ones as the page loads, all of
    them with `?obracuni=svi`, narrowed by the clinic chosen for the invoices. A row has
    "Izradi R1" (an invoice for some of its jobs; several invoices can come from one
    obračun), "Upiši uplatu" (the payment form with the jobs that are on no invoice, their
    sum, the obračun's number and "Gotovina"), "Poslovi na obračunu" (each job with its
    money, "Dodaj posao", "Ukloni", "Poništi obračun"). It is "Zatvoren" once every job
    is on an invoice or paid (P350 to P353).
  - An R1 from jobs is made only from an obračun (`create_invoice(p_statement_id, …)`);
    the switch "R1 račun / Gotovina" and the record of cash (`G-…`) are gone from the
    screens, the kind `cash` stays readable for records made before (P354).
  - The clinic sees its obračuni on "Ordinacija" (patient, jobs, prices, paid, on which
    invoice); the accountant and the employees read nothing of them.
  - Every job and inquiry needs the patient's name: the forms, the wizard of an inquiry
    and the database (`patient_required`) (P355).
  - The demo has 31 jobs and six obračuni: three closed, and three to try the feature on
    (Ivan Primjer: three finished jobs, untouched; Marija Probna: an invoice for one job,
    cash for half of another, one still in production; Nora Uzorak: one job waiting for
    cash).
    Tests: `npm run check` pass (656 unit tests), `npm run test:db:lite` 2,958 passed
    in 35 files (two new: `320_statement_permissions`, `330_statement_functions`, the
    second being the owner's story of Ivan's three jobs step by step; nineteen older
    files were changed, because every job in them needed a patient and every made
    invoice an obračun), browser tests 308 passed and 37 skipped on the whole suite, desktop and phone (`job-invoices.spec.ts` rewritten: the owner's story on screen, an obračun with a job in production that is changed and cancelled, a cancelled invoice whose job goes back to its obračun, who may do none of it; one older test of scenario 1 clicked on the list it was leaving and now waits for the new one); `npm run backup:rehearse`
    17 checks (52 tables, 31 jobs). Looked at on screenshots, desktop and phone: "Novi obračun", the list with an obračun open, "Izradi R1", the payment form, the job's card and the dentist's "Ordinacija". **Not verified:** anything on the hosted project (the migration is not there); a real phone.

  for all roles … push and commit everything so i can see it live on vercel").** The
  fourteen waiting migrations were applied (`supabase db push --remote`). Making the demo
  then failed: Supabase runs API requests with **pg-safeupdate**, which refuses an UPDATE
  or DELETE without WHERE, also inside a function, and `set_invoice_settings` had one. The
  local stack has no such extension. Fixed in `20270109100000_invoice_settings_safe_update.sql`
  (`where s.singleton`); `lib/supabase/safe-update.test.ts` now fails on any such
  statement in a migration (P327). With the owner's yes for that run, the half-made demo
  was removed (its files, then `supabase db reset --remote`, which applied all eighteen
  migrations) and the demo was made again with `seedDemo`: 25 jobs, 7 invoices, every
  role, self-check passed. The types were generated from the project
  (`npm run db:types:remote`); `npm run check` and `npm run build` pass with them. **This
  project is now the demo project**: every login ends in `@lab.test`; the laboratory's
  real data belong in a separate project (OWNER_TODO, Phase 10 section).

- **2026-12-29, a TEMPORARY "Uloga" menu** (the owner asked for a profile dropdown to switch
  between the demo accounts without logging out, "that will be deleted when we finish
  everything in few weeks"): `features/demo-switch`, at the top right of every role's
  header and on the pages "Čeka odobrenje" and "Dva koraka". It is shown only when the
  server's variable `DEMO_SWITCHER` is `on` and the signed-in account is a demo account;
  it signs in only to three fixed `@lab.test` accounts (owner, employee, dentist, as the
  owner asked) with their public password,
  then loads the application from scratch. The owner still passes the second step (P328).
  **To be removed before real use**: the folder, its three uses, the `demoSwitch` texts, its
  lines in `lib/auth/guards.test.ts` and `.env.example`.
- **2026-12-29, the owner's second step SWITCHED OFF for the MVP** (the owner: "remove 2FA,
  its not needed for MVP. Keep the code just remove functionality for now"). One switch,
  kept in step on both sides: `OWNER_SECOND_STEP = false` (`lib/auth/second-step-switch.ts`)
  and `private.second_step_required()` returning false
  (`20270110100000_second_step_off.sql`), compared by a unit test. The owner's password is
  enough; `/dva-koraka` and the devices page lead home; no device can be set up (Supabase
  Auth would then ask for its code before a change of password); the demo makes no device.
  Every part of the second step stays: the database tests that cover it switch it on in
  their own transaction, `310_second_step_off` tests it off, and the browser tests of the
  second step are skipped while it is off (P329). This weakens Phase 10's "Done when"
  ("the owner cannot reach any data without the second factor"): the owner's choice for
  the MVP, to be revisited before real patient data go in.
- **2026-12-29, two kinds of a made invoice: R1 and cash** (the owner: "For Posao1 dentist
  asked for receipt so he generates it and then dentist pays it with his card and
  accountant can see that invoice. For Posao2 dentist told him he will pay in cash and
  doesn't need invoice, for purpose of analysis owner still needs to make (fake) invoice
  on which he can record payment … add Toggle button "R1" and "Cash""). "Izradi račun"
  has a switch "R1 račun" / "Gotovina (interno)". The second makes an **internal record**
  ("Interni obračun", numbers `G-1/2027`…) that only the owner reads: not the
  accountant, not the clinic, on screen, over the API or as a PDF. Its PDF says "Ovo nije
  račun". Both kinds have "Upiši uplatu" on the owner's list, which opens the form of a
  payment filled in from the document (P330 to P333). Migration
  `20270111100000_invoice_kind.sql`, **applied to the hosted project on 2026-12-29** with
  the owner's yes; the types generated from it are the same as the ones in the code. The
  demo there was not remade, so it holds no internal record until the owner makes one. Tests on this machine:
  `npm run check` pass (643 unit tests), `npm run test:db:lite` 2,692 passed in 33 files
  (18 new checks in `270_job_invoice_permissions`), browser tests 306 passed, 37 skipped (the second step, which is off), none failed, in 2.8 minutes: the first clean full run since `844cc31`,
  `npm run backup:rehearse` 17 checks passed (it also makes the demo, which now holds
  one internal record). The rehearsal's check of the restored owner still expected the
  second step and failed since `63a453a`; it now follows the switch. **Whether a job
  paid in cash may go without an invoice is a question for the accountant** (OWNER_TODO,
  section 6): the application only keeps the owner's own record of it.
- **2026-12-29, a clinic sees what it owes** (the owner: "dentists NEED to see amounts so
  they know how much they are due or how much they will pay. They need to see amounts and
  due dates … And also dentist can see how much they owe him in total / per job").
  Migration `20270113100000_clinic_debt.sql`: `clinic_invoices()` now gives what each
  document has been paid and what is left, and the new `clinic_debt()` lists the
  clinic's jobs that are not paid in full. The dentist's page "Ordinacija" has a section
  "Dugovanje prema laboratoriju" (the total, then each job with what is left and its day
  of payment) and shows each invoice and record with its amount and "Plaćeno … ·
  preostalo …" (P335). The owner collects the cash and presses "Upiši uplatu" on the
  document; the clinic's page then shows it paid. This reverses "dentists see nothing of
  payments" of Phases 11 and 12. Tests: `npm run check` pass (643),
  `npm run test:db:lite` 2,716 passed in 33 files, browser tests 306 passed, 37 skipped,
  none failed. The dentist's new section was not looked at on a screenshot.
  **Applied to the hosted project on 2026-12-29**, with the owner's yes; the types are generated from it.
- **2026-12-29, a record of cash is shown to its clinic** (the owner: "if its selected as
  Cash (gotovina) dentist always needs to be able to see it, accounting never sees Cash
  invoices"). Migration `20270112100000_cash_record_for_clinic.sql`: the clinic's
  dentists always reach the clinic's records (list and PDF), also while its invoices are
  not shown to it; the accountant still reads none. The record is therefore no longer
  called "interni": "Obračun G-1/2027", the switch says "Gotovina", the file is
  `Obracun-G-1-2027.pdf`, and the PDF says "Ovo nije račun. Obračun radova plaćenih u
  gotovini." (P334). This replaces "only the owner reads it" in the entry below and in
  P331. The owner also asked that a finished, invoiced job be gone from the employees'
  screens and that they see nothing of finances: that was already so (employees read a
  job only while it is in production, since Phase 2), and `270` now tests it beside the
  invoices. Tests: `npm run check` pass (643), `npm run test:db:lite` 2,703 passed in 33
  files, browser tests 305 of 306 in the full run; the one that failed had a wrong check
  of its own ("1/2026" is part of "G-1/2026") and passes once corrected.
  **Applied to the hosted project on 2026-12-29**, with the owner's yes; the types are generated from it.
- **2026-12-29, the owner's menu regrouped** (the owner: "combine predlošci and vrste
  radova as they correlate, put Računi page in Financije as they correlate"). The menu
  has one item "Vrste radova i predlošci" and no item "Računi": the invoices are a tab of
  "Financije" ("Pregled" / "Računi"), work types and templates are two tabs of the new
  item. No address changed, so every link and bookmark still works; "Više" on a phone
  lists the same groups. Tests: `npm run check` pass (643), browser tests 305 of 306
  passed in the full run, and the one that failed (it still looked for "Računi" in the
  menu) passes after its list was updated; the full suite was not run again after that.
- **Pushed** to GitHub on 2026-12-29, with the owner's yes: every commit up to and
  including the demo's fix.
- **Not done yet:** Vercel (whether it is connected and has its variables is not known
  here), Site URL and e-mail templates, the real owner account (in the real project, not
  the demo one).

---

## Phase 14: Salaries and the monthly result

Built on 2026-12-29. The owner approved the phase in advance and said what it is: **"For
phase 14 owner needs to have Employees window and there he can configure salary, their
working time and amount paid out, he will enter values manually each month."** A short
plan was stated and building went on without a separate approval (rule 2), so every
choice is listed under "Decisions made in Phase 14".

Phase 13 (declarations) was **not** built before it: the owner said "for phase 13 i will
send you template for declaration later on", and nothing of Phase 14 depends on it. The
order of the two is the owner's own.

BUILD_PHASES says the phase needs an answer to Q12 ("Are salaries entered as gross or
total employer cost?"). **None has come.** The field is called "Plaća" and the result
subtracts whatever the owner types into it (P302); the question is in `OWNER_TODO.md`.

### Done when

- [x] **A month calculated by hand gives the same result.** Three times over. In the
      database (`300_salary_functions`): two months are built step by step (invoices
      made and uploaded, one cancelled and one whose PDF never arrived; payments, one
      taken back; material used on jobs at three prices, one use taken back, one moved
      across the end of a month by the clock, one LOT without a price; external costs,
      one cancelled; salaries of three people) and after each step the function's row
      is compared with a sum written out by hand in the comment beside it. Next to the
      code (`schemas.test.ts`, `book.test.ts`): the same month's figures give the same
      result and margin by invoices and by payments, in cents. On screen
      (`salaries.spec.ts`): the owner opens a year in which the test made a May and a
      June, and reads the figures calculated by hand in the test's comment, with
      "Fakturirano" and with "Naplaćeno", on a desktop and on a phone of 375 px, and
      again in the Excel file.
- [x] **No other role can reach any of this data through the API.**
      `290_salary_permissions` (37 checks): the employee whose salary it is, another
      employee, a dentist, the accountant, the owner before the second step and a
      visitor read no row, write no row and are refused by each of the three functions;
      the audit entry about a salary is not theirs to read either.
      `900_permission_audit` has the new table and the three functions, with a record
      of the very employee who is asked. `salaries.spec.ts` tries it from outside: a
      script signed in as the employee whose salary it is, as a dentist and as the
      accountant, knowing every id, reads nothing and calls nothing, and the two pages
      send each of them home.

### What was built

**"Zaposlenici" (the owner's instruction, SRS 20.1).** A new item of the owner's menu
(on a phone under "Više"). The page shows a month, with "Prethodni mjesec", "Sljedeći
mjesec" and "Ovaj mjesec"; the month is in the address. The section "Plaće i radno
vrijeme" is closed: no name and no amount is on the page until the owner presses
"Prikaži plaće", and it closes again when the page is left or nobody touches it for
five minutes. Open, it lists every employee with an active account, each with four
fields: "Plaća (€)", "Radno vrijeme (sati)", "Isplaćeno (€)" and "Napomena". Every one
is optional; an empty field is "not entered", never zero. "Spremi" saves what was
changed. "Prepiši iz prošlog mjeseca" fills the empty salary and hours fields from the
month before (never the amount paid out) and saves nothing by itself. Under the form:
the month's totals of the three figures. An employee who has left stays on the list for
the months they have a record in and for the month after the last one.

**Nothing is calculated.** No figure on this page comes from stages, history or
anything an employee did: the owner types all of them (SRS 7.3, SRS 20, BUILD_PHASES
"no work-time calculations").

**"Mjesečni rezultat" (SRS 20.4).** Reached from "Financije" and from "Zaposlenici".
The page says in a box at its top: "Ovo je interna procjena poslovanja, a ne
računovodstveni izvještaj. Ne zamjenjuje knjigovodstvo." It shows a year (in the
address), and its section is closed until "Prikaži rezultat". Open: a row per month
that has begun (a card per month on a phone) with revenue, materials, salaries,
external costs, the result and the margin, and the year as the last row. A clear
switch above the table, "Fakturirano" / "Naplaćeno", chooses what counts as revenue;
the two are never added. A month without revenue shows "–" for its margin. A month in
which a used LOT has no price, or which has revenue or costs and no salaries entered,
is marked "Nepotpuno" with the reason in words; its result is shown from what is
known. Under the section the page says which month each figure belongs to and that
overheads are not included.

**What belongs to which month.** Invoiced: invoices by their date of issue, cancelled
ones left out. Collected: payments by their date, a payment that was taken back left
out. Materials: what was used on jobs, by the day the use was entered, at the LOT's
purchase cost. Salaries: what is entered for that month, whenever it was paid out.
External costs: by the date of the cost, cancelled ones left out.

**Excel.** "Preuzmi Excel" in the open section saves one file for the year: a sheet
with the months and both kinds of revenue, result and margin side by side, and a sheet
with what was entered for each employee. The export leaves a trace in the audit log
(the year and a count of rows, no figure), like every other export.

**In the database.** One table, `salary_records` (one row per employee and month),
which only the owner reads and nobody writes directly; three functions, each of which
refuses whoever is not the owner: `save_salary_month`, `salary_month`,
`monthly_results`. Every change of a record is in the audit log, named
(`salary.saved`, `salary.removed`). No notification and no entry of a job's history
mentions a salary.

**Demo.** The demo laboratory has two months of invented salaries for its five
employees: last month paid out in full, this month with two advances.

### Found by the tests and fixed

- **The first version of the form sent every employee's fields.** Two windows (or two
  tests) open on the same month would have written over each other with what each read
  when it opened. The form now sends only the employees whose fields were touched, and
  the database leaves everybody else alone.
- **What was typed just after "Spremi" could be lost.** The first full run of the
  browser tests failed once on the phone: the form was built again when the saved data
  came back, and fields emptied in that moment were filled again. The form is no
  longer rebuilt while it is open; it remembers what was sent as saved and keeps
  whatever is typed.
- **Every empty month was marked "Nepotpuno".** Seen on the first screenshot: a year
  with two busy months showed ten warnings. A month in which nothing happened is no
  longer marked.
- **A cancelled invoice in the database test** could not be cancelled, because an
  invoice made from jobs must have its PDF before it can be. The test now stores one.
  It also showed that an invoice whose PDF is not stored yet already counts as
  invoiced, which is intended: it has its number.
- **An employee who has left** was listed only in months that already had a record, so
  the month they left in could not be entered after the account was closed. They now
  stay listed for one month after their last record.
- **A locator in the browser test** matched "Isplaćeno" when it looked for "Plaće".
  The screen was right.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                                                     |
| `npm run typecheck`          | pass                                                                                                     |
| `npm run format:check`       | pass                                                                                                     |
| `npm run test` (Vitest)      | 634 passed (61 files)                                                                                    |
| `npm run test:db:lite`       | 2660 passed (32 files; 37 and 63 in the two new ones)                                                    |
| `npm run test:e2e`           | 311 passed, 28 skipped (see below)                                                                       |
| `npm run build`              | pass (74 routes)                                                                                         |
| `npm run backup:rehearse`    | 18 of 18 checks passed (49 tables, 1,671 rows, 9 files)                                                  |
| `npm run demo`               | pass, started from a script with the same code: 25 jobs, 7 invoices, 10 salary records; it checks itself |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                                                  |
| Real Supabase project        | **not run**: none of the fourteen waiting migrations is applied there                                    |
| A real phone                 | **not run**                                                                                              |

The 28 skipped browser tests are 25 API-only tests skipped in the phone project and 3
phone-only tests skipped on desktop. The full suite was run twice. The first run had one
failure, in the new file on the phone, which was a defect of the new form (see above);
after the fix the new file passed alone twice and the full suite passed with nothing
failing. Running the new file with `--repeat-each` fails by design: the copies of one
test share a month.

Both new screens were photographed open, on a wide screen and at 375 px, and looked at.

### Not verified yet

Everything listed under Phases 1 to 12 still applies, and Phase 14 adds to it:

1. **Whether "Plaća" means what the owner needs** (Q12), and whether "radno vrijeme"
   is hours in a month. Both are guesses from one sentence; see "Known issues".
2. **A real year.** The result was compared with hand calculations of two months. A
   year of real invoices, payments and purchases has not been through it.
3. **The Excel file in Excel.** It was read back by the test as XML. It was not opened
   in Excel or in LibreOffice in this phase (the same writer makes the other exports,
   which were).
4. **Many employees.** The form is one long page; tried with five to ten.

### Needed from the project owner

Answer the questions of `OWNER_TODO.md` section 6 under "New in Phase 14", above all
what you type into "Plaća" (Q12) and whether hours are the "working time" you meant.
Send the template of the declaration, so that Phase 13 can be built. And still the two
earlier questions: may the commits be pushed to GitHub, and may the waiting migrations
be applied to the Supabase project.

---

## Phase 12: Invoices made from jobs, the accountant's month

Built on 2026-12-29. The owner approved the phase in advance ("go phase 12") and changed
what it is: **"Do not do fiscalization, accountant only needs to see the list of invoices
(when job is done owner creates invoice and that invoice needs to be visible on the
accountant side). Accountant have their own accounting software and they enter invoices
manually."** A short plan was stated and building went on without a separate approval
(rule 2), so every choice is listed under "Decisions made in Phase 12".

BUILD_PHASES says the phase is blocked until Q8 and Q9 are answered, and asks to choose
between "the application prepares the data and the invoice is issued elsewhere" (A) and
"an intermediary's API" (B). The owner's words settle it differently: the application
makes the invoice itself, as a PDF, sends it nowhere, and the accountant types it into a
program of their own. **BUILD_PHASES warns that such a PDF is "very likely not a valid
invoice by itself" under the Croatian rules on fiscalisation and e-invoices. That warning
stands; nothing in this phase answers it** (see "Known issues").

### Done when

- [ ] **The accountant has checked real examples and confirmed the procedure in
      writing.** Open, and only people can close it: nobody outside this computer has
      seen an invoice made here. `OWNER_TODO.md` has what to show the accountant and
      what to ask.
- [ ] **She can find and download a full month without help.** Built and tested, **not
      tried by the accountant.** On the accountant's page: "Mjesec izdavanja" narrows the
      list to a month with one choice, and "Preuzmi sve s popisa" saves one ZIP file with
      the PDF of every invoice on the list and a list of them for Excel. A browser test
      does exactly that as the accountant, on a desktop and on a phone of 375 px, and
      opens the file. Whether a person finds the two controls without being shown is the
      accountant's to say.

### What was built

**"Izradi račun" (SRS 18.3).** On the owner's list of invoices, beside "Učitaj račun".
The owner chooses a clinic and presses "Prikaži poslove za račun": the clinic's finished
jobs that have a price and are on no invoice, each with its price (nothing of this is on
the page before the button, and it is forgotten when the page is left or nobody touches
it for five minutes). The owner ticks jobs, sees the total, may change the day of payment
(suggested from the settings) and the day of delivery (today), may add a note, and
presses "Izradi račun". The database gives the invoice the next number and today's date
and keeps what it says: the laboratory's details and the clinic's name, address and OIB
as of that day, and one line per job (work type, job number, dentist). **No patient is on
an invoice, and none can be:** the data an invoice is drawn from hold none. A job's card
offers the same from its financial section, with the clinic chosen and the job ticked.

**The PDF.** Drawn in the owner's browser from what the database kept (A4, Croatian
letters, further pages with their numbers when the lines do not fit), then stored the way
every file is: straight to Storage, never through the server. If it does not arrive (no
connection), the invoice keeps its number, the owner's list shows it as "PDF nije
spremljen" with a button "Dovrši" that draws the same PDF again, and the accountant does
not see it until then. Such an invoice is never tidied away.

**Never changed, only cancelled.** An invoice made here cannot be corrected or deleted,
by anybody, the database's own rules included. "Storniraj" asks for a reason: the invoice
stays on every list, marked "Stornirano" with the day and the reason, its number is never
used again, and its jobs can go on a new invoice. A cancellation cannot be undone. The
same button cancels an uploaded invoice (which, until then, can still be corrected as in
Phase 9). While a job is on an invoice that stands, its price cannot be changed.

**Paid, and overdue (SRS 18.8).** A payment is assigned to jobs (Phase 11), so an invoice
is paid as far as its jobs are. The owner sees it on the list after "Prikaži iznose":
"Plaćeno … · preostalo …" and the status. An invoice past its day of payment with
something owed is "Dospjelo": the owner's first page says how many there are (never how
much) and opens a list of exactly those. The invoice's day of payment becomes the day of
payment of its jobs. Nothing is sent to anybody as a reminder.

**The accountant (SRS 18.9).** The same list as before, now with the invoices made here,
read only: number, clinic, dates, amount, kind, the PDF, and "Stornirano" with its reason
where that applies. Nothing of payments, jobs, prices or patients. New: the month and the
download described above. The owner's list has the same two.

**A clinic's own invoices (BUILD_PHASES: "dentist access to invoices if enabled").** Off
for every clinic. On a clinic's page the owner presses "Dopusti ordinaciji da vidi
račune"; the clinic's dentists then find "Računi" on "Moja ordinacija": the number, the
dates, "Stornirano", and the PDF to download. No amount is on the page, and nothing of
payments or of the owner's notes. Switched off, it is gone again.

**"Podaci za račun".** A page of its own under the owner's settings: the laboratory's
name, address, OIB, IBAN, contact, a sentence printed at the bottom of every invoice (for
the note about VAT, whose wording is the accountant's), how many days an invoice has to be
paid in, and the shape of the number, chosen from five examples (`12/2027`, `12-2027`,
`2027-12`, `12/1/1`, `12`). Without name, address and OIB no invoice can be made, and
"Izradi račun" says so and links there.

**Database** (`20270107100000_job_invoices.sql`): two tables that only the owner reads
(`invoice_settings`, `invoice_items`), new columns on `invoices` and `clinics`, eleven
new functions, and the rules that keep an issued invoice as it is. The clean-up of unfinished
uploads was replaced as a whole and repeats every earlier kind.

### Found by the tests and fixed

- **A plain text was taken for an unfinished plural.** One of the new texts had the key
  `other`, which is the name of a plural's third form; the test that checks plurals
  failed. The key was renamed, and the rule is now in `CLAUDE.md`.
- **The filters' own tests** did not know the new filter "dospjeli" and were extended.
- **The test setup assumed a page.** The test that reads a PDF back runs without one;
  the setup now checks before it tidies the page.
- **The first version of the browser test** asked for a column under a wrong name. The
  screens were right: five of its eight tests passed on the first run, the other three
  on the second.
- **The first version of `create_invoice`** switched a rule off for a moment to write
  the total. It was rewritten to check every job and add up first, so nothing is ever
  switched off.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                                                     |
| `npm run typecheck`          | pass                                                                                                     |
| `npm run format:check`       | pass                                                                                                     |
| `npm run test` (Vitest)      | 602 passed (58 files)                                                                                    |
| `npm run test:db:lite`       | 2560 passed (30 files; 72 and 112 in the two new ones)                                                   |
| `npm run test:e2e`           | 300 passed, 27 skipped (see below)                                                                       |
| `npm run build`              | pass (72 routes)                                                                                         |
| `npm run backup:rehearse`    | 18 of 18 checks passed (48 tables, 1,651 rows, 9 files)                                                  |
| `npm run demo`               | pass, started from a script with the same code: 25 jobs, 7 invoices (3 made from jobs); it checks itself |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                                                  |
| Real Supabase project        | **not run**: none of the thirteen waiting migrations is applied there                                    |
| A real phone                 | **not run**                                                                                              |

The 27 skipped browser tests are 24 API-only tests skipped in the phone project and 3
phone-only tests skipped on desktop. The full suite was run once with 3 workers, after
the new file had passed alone on both projects, and nothing failed.

A PDF drawn by the real browser was also rendered to a picture and looked at, as was one
drawn by the demo's script: both read correctly, with č, ć, š, ž and đ.

### Not verified yet

Everything listed under Phases 1 to 11 still applies, and Phase 12 adds to it:

1. **Whether such an invoice is a valid invoice.** Not a question a test can answer; see
   "Known issues" and `OWNER_TODO.md`.
2. **The PDF on paper and in other readers.** It was read back by a PDF library and
   rendered to a picture. It was not printed, and not opened in Adobe Reader, in a
   phone's reader or in the accountant's program.
3. **The real Storage.** The PDF is sent as every other file is, and those were checked
   against the real Storage in Phase 3; this kind was sent to the stand-in only.
4. **A long month.** One download takes at most 300 invoices and holds them in the
   browser's memory until the file is saved. Tried with a handful.
5. **Drawing the PDF on a phone.** Tried at 375 px in a desktop browser; an old phone
   may take longer than the second it takes here.

### Needed from the project owner

Show the accountant two or three invoices made in the demo and ask what `OWNER_TODO.md`
section 6 lists under "New in Phase 12", above all whether the laboratory may issue
invoices this way at all. And still the two earlier questions: may the commits be pushed
to GitHub, and may the waiting migrations be applied to the Supabase project.

---

## Phase 11: Prices, payments and balances

Built on 2026-12-29. The owner approved the phase in advance ("go phase 11"); a short plan
was stated and building went on without a separate approval (rule 2), so every choice is
listed under "Decisions made in Phase 11". BUILD_PHASES says the phase needs answers to Q9,
Q10 and Q11; none has come, so it is built with the defaults of BUILD_PHASES section 7
(Q9 "list and PDF", Q10 "see Phase 11", Q11 "owner chooses", Q14 "allowed, not charged").
**The way cash without an invoice is documented (Q10) was to be confirmed with the
accountant before building; it was not, and is built as BUILD_PHASES describes it** (P261).

### Done when

- [x] **Tests cover partial, combined, excess and reversed payments.** In the database
      (`260_finance_functions`, 111 checks): a part of a job's price; one payment over
      three jobs with the last paid in part; a job paid by two payments in two ways; more
      money than is owed, which stays as the clinic's credit and later pays another job;
      a reversal, which makes the jobs unpaid again and leaves both rows in the history;
      and what is refused (more than a job owes, a job of another clinic, a job without a
      price, a credit that is too small, a second reversal). On screen
      (`finance.spec.ts`): the same four, entered by the owner on the clinic's page, on
      a desktop and on a phone of 375 px.
- [x] **Total owed always equals job values minus allocated payments.** A job's debt is
      not stored anywhere: every figure is calculated from the prices and the rows of
      `payment_allocations` (P254). The database test compares, after every step, what
      the owner's functions say (per job, per clinic, for the laboratory) with a sum
      written out separately over the tables, and the money received with what was
      allocated plus the credits. The browser test reads the tables with a script after
      every payment and compares them with the figures on the screen.
- [x] **The permission audit is extended and passes.** `900_permission_audit` has the
      five new tables (owner reads, nobody writes directly; employee, dentist and
      accountant read nothing, also with rows present) and the 17 new functions (owner
      only). `250_finance_permissions` (86 checks) says the same table by table and
      function by function, with a dentist of the very clinic whose money it is.
      `finance.spec.ts` tries it from outside: a script signed in as a dentist, an
      employee and the accountant, knowing every id, reads no row and calls no function,
      and the three pages of money send each of them home.

### What was built

**Price list per clinic (SRS 18.2).** On a clinic's page, "Cjenik": one field per work
type, empty where there is no price. Saved as a whole. A new price holds for jobs made
from then on; the page says so.

**The price of a job (SRS 18.1).** When a job becomes a job (the owner enters it, or
accepts an inquiry), it takes the price of its clinic's list for its work type, as of that
day. It never follows the list afterwards. On the job's card, in the closed section
"Financije posla", the owner sees the price and where it came from ("Iz cjenika",
"Upisana ručno"), can type another, and can set a date by which it should be paid. A job
with no price says "Cijena nije upisana"; it is never shown as zero and is not counted
as owed. The jobs that existed before this phase have no price.

**External costs (SRS 20.3).** In the same section: a service paid outside the
laboratory for this job (description, amount, date). A wrong one is cancelled with a
reason and stays in the list, crossed out of the total.

**Payments (SRS 18.4, 18.5, 18.7).** On the clinic's financial page, "Zabilježi uplatu":
the amount, the date, cash or bank transfer, and the jobs it pays, ticked from the list of
what the clinic owes. The form spreads the amount over the ticked jobs in order and shows
what each gets; what is left over stays as the clinic's credit ("Pretplata"), which
"Rasporedi pretplatu" can later put on other jobs. A payment is never edited or deleted:
"Storniraj" asks for a reason and writes a second row that takes it back. Cash needs
either the number of the invoice issued for it or "Račun još nije izdan"; the second kind
stays on the list "Gotovina bez računa" until the number is typed.

**The clinic's financial page (SRS 18.6).** Made for the phone, to be opened beside the
dentist: what is owed, how much of it is past its date, the credit, the value of all
jobs, what was invoiced and paid, the unpaid jobs one under another, and the history of
payments. It holds that clinic only, and no cost of the laboratory.

**The owner's overview (SRS 16.2).** "Financije" in the menu, and a closed section of
the same name on the first page: the total to collect, the part that is overdue, the
credits, each clinic that owes or has a credit, cash without an invoice, and the jobs
without a price.

**Closed every time (BUILD_PHASES 3.4).** No page holds a figure when it loads. Each
section has a button; the figures are asked for when it is pressed and are gone when the
section is closed, when the page is left, and by themselves after a minute without a
touch or a key on the first page (five minutes elsewhere). No list, board, notification
or history entry holds an amount.

**In the database.** Five tables (`clinic_prices`, `job_financials`, `external_costs`,
`payments`, `payment_allocations`), read by the owner only and written by nobody
directly: eight functions change them and nine read them, every one refusing whoever is
not the owner. Payments and allocations are append-only.

**New in the repository:** one migration (`20270106100000_prices_and_payments`), two
database test files (250, 260), one browser test file (`finance.spec.ts`), the feature
`features/finance`, three pages of the owner's.

### Found by the tests and fixed

- **A database test of Phase 10 failed about one run in three**
  (`210_backup_log`, "the last backup failed: the state is the alarm"). The file is
  one transaction, so its three backups finished at the same instant, and "the last"
  was then chosen by a random id. In real use every backup has its own time and the
  function is right; the test now makes the earlier backup an hour older. The full run
  of Phase 10 had passed by chance.
- **A browser test of Phase 10 failed now and then** ("an error in the browser is
  reported without anything of the data"). The test looks for its report by a random
  word; a report has every run of three digits taken out of it, and the word sometimes
  held one. The application was right; the word is now letters only.
- **Two older browser tests said what Phase 11 changed**: the owner's menu has
  "Financije", and a job's card has its financial section. The second now checks that
  the section is there, closed, and that the card holds no amount as it loads.
- **The sentence for "a date in the future"** already belonged to purchases of material
  and spoke of a purchase; payments and costs raise a code of their own.
- **Three first versions of the browser test** found two things on the page where they
  meant one (the price appears in the figure and in the list). The test was made
  precise; the screens were right.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                                                             |
| `npm run typecheck`          | pass                                                                                                             |
| `npm run format:check`       | pass                                                                                                             |
| `npm run test` (Vitest)      | 582 passed (56 files)                                                                                            |
| `npm run test:db:lite`       | 2376 passed (28 files; 86 and 111 in the two new ones)                                                           |
| `npm run test:e2e`           | 287 passed, 26 skipped (see below)                                                                               |
| `npm run build`              | pass (70 routes)                                                                                                 |
| `npm run backup:rehearse`    | 18 of 18 checks passed (46 tables, 1,619 rows, 6 files)                                                          |
| `npm run demo`               | pass, started from a script with the same code: 25 jobs, 4 invoices, and the money it promises; it checks itself |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                                                          |
| Real Supabase project        | **not run**: none of the twelve waiting migrations is applied there                                              |
| A real phone                 | **not run**                                                                                                      |

The 26 skipped browser tests are 23 API-only tests skipped in the phone project and 3
phone-only tests skipped on desktop. The full suite was run with 3 workers, three times:
the first run had the two outdated expectations (3 failures), the second the Phase 10
test with the unlucky random word (1 failure), the last none.

### Not verified yet

Everything listed under Phases 1 to 10 still applies, and Phase 11 adds to it:

1. **The clinic's financial page on a real phone, beside a real dentist.** It was
   tried at 375 px in a desktop browser. Whether the figures can be read at arm's
   length, and whether the form of a payment is quick enough to fill in while standing,
   only the owner can say.
2. **Real prices and real volumes.** The tests use a handful of jobs per clinic. The
   functions that add up the whole laboratory read every job with a price; that was not
   measured with thousands of jobs (`170_scale` covers the lists of jobs, which hold no
   money).
3. **The automatic closing on a phone that goes to sleep.** The section closes when the
   page is hidden and after a time without a touch; tried with a simulated clock in the
   browser test and in a unit test, not on a device.

### Needed from the project owner

The answers to Q9, Q10, Q11 and Q14 and to the new questions of this phase
(`OWNER_TODO.md` section 6), above all how cash is documented, to be confirmed with
the accountant. And still the two earlier questions: may the commits be pushed to
GitHub, and may the waiting migrations be applied to the Supabase project.

---

## Phase 10: Safe for real patient data

Built on 2026-12-28 and 29. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 10".
One thing was asked and answered during the phase: the owner agreed that the server's
secret key is used in one more file, for the limit on sign-in attempts.

**This phase is built, and it is not finished.** Everything a program can do is done and
tested on this computer. What is left needs accounts and people that only the owner has:
a production project on a paid plan, a place for the backups at another provider, the
restore tried against the real Supabase, a monitoring service, the retention periods, and
the paperwork. **Until those are done the rule stands: no real patient data.** They are
listed in `OWNER_TODO.md` section 8.

### Done when

- [ ] **A complete restore (database and files) has been carried out and written down
      step by step.**
  - [x] _On this computer:_ `npm run backup:rehearse` makes the demo laboratory (41
        tables, 1,517 rows, 6 stored files), backs it up, restores it into a second,
        empty stack and compares: every table by count and checksum, every file by
        SHA-256, and then an employee and the owner sign in on the restored copy. 18 of
        18 checks. The steps are written down in `docs/backup-and-restore.md`.
  - [ ] _Against the real Supabase:_ **not done.** It needs a second project to restore
        into, the storage account for the backups and the owner's yes. The document
        marks the points that only the real service can show (the size and speed of a
        real backup, the roles and extensions of a hosted database, the Storage API at
        volume).
- [x] **A deliberately failed backup triggers the alert.** A run that reports a failure
      puts the red notice on the owner's first page and sends the owner a notification; a
      backup that is older than 26 hours, or was never made, shows the notice as well; a
      good run clears it (`210_backup_log`, 31 checks; `backups.spec.ts`; the rehearsal).
- [x] **The owner cannot reach any data without the second factor.** The rule is in the
      database, not in the pages: an owner whose session has not passed the second step
      has no role there, and reads one row, their own profile. Checked three ways:
      `200_second_step` (30 checks); the permission audit, which has that owner as a ninth
      identity and tries every table, function and bucket as it; and `second-step.spec.ts`,
      where a script with the owner's password and every id reads nothing, and no page
      of the owner opens. _Open on the real project:_ the owner sets a device up on the
      first sign-in; until then the password alone reaches the set-up page (P223).
- [x] **Exports contain only what the user's role may see.** Only the owner has an
      export. It reads with the owner's own session, so Row Level Security decides what it
      can hold; patient data and prices are in a file only when the owner ticks them;
      another role is sent away from the page and reads nothing with a script
      (`export.spec.ts`, `220_export_log`, and the audit for what each role reads).

The other lines of the phase:

- [x] Two-factor login for the owner, enforced on the server, with a recovery procedure
      (`docs/second-step-recovery.md`).
- [ ] Separate production project on a paid plan: **the owner's** (`OWNER_TODO.md` 8).
- [ ] Daily database backup and separate file backup to another provider or account:
      **the script and the schedule are written and switched off.** They need the storage
      account, the passphrase and the repository's secrets (`OWNER_TODO.md` 8).
- [x] Backup log, and an alert when a backup fails or is missing.
- [x] Export: Excel for records, ZIP for complete jobs.
- [x] Retention settings per category, notice before expiry, controlled deletion with
      confirmation, no default periods.
- [x] Error monitoring without patient data. _Open:_ no monitoring service is chosen, so
      the reports are in the server's log only.
- [x] Login rate limits.
- [x] Security headers.
- [ ] Outside the code (GDPR records, contracts, privacy notice, maintenance agreement):
      **the owner's.**

### What was built

**The owner's second step.** Supabase Auth's own two-factor sign-in with an authenticator
application (a six-digit code). After the password the owner is taken to "Potvrda u dva
koraka": the first time to set a device up (a QR picture and the key as text), afterwards
to type a code. "Profil" has a page for the devices: add a second one, remove one, never
the last. A link in a password-reset e-mail is one step too, so the code is asked before
a new password can be set. `npm run owner:reset-second-step` removes the devices of an
owner who has lost them all; the procedure is in `docs/second-step-recovery.md`.

**Backups.** `npm run backup` (outside the application) reads the whole database in one
consistent snapshot and every stored file, encrypts everything with a passphrase
(AES-256-GCM) and writes one folder; a command of the owner's choice then copies it away.
`npm run backup:restore` puts a backup into an empty project that has the same migrations
and checks every table and file afterwards. Each run reports to the database; "Postavke",
"Sigurnosne kopije" shows the log and the state, and the owner's first page shows the
alarm. `.github/workflows/backup.yml` runs it daily once it is switched on.

**Export.** "Postavke", "Izvoz podataka": jobs (by clinic, period, archived or all, with
or without the patient), materials and LOTs with every change of stock (with or without
prices and suppliers), clinics and dentists, the financial report (invoices and what was
bought), each as an Excel file; and the documentation of up to 25 jobs as a ZIP, each job
with its own workbook and all of its files. The files are made in the browser by code of
our own; nothing is sent to another service. Every export is in the audit log: who, when,
which filters, how many rows.

**Retention.** "Postavke", "Čuvanje podataka": a period in years for the patient's data
and one for the files of a job, both empty until the owner enters them. A job whose
period has passed, or passes within 30 days, is listed there and announced on the owner's
first page. Deleting is one job at a time and asks for the job's number to be typed. It
removes the patient's name, reference and case description, or all files of the job
(records and bytes), and takes the same values out of the audit log's old entries. The
job, its stages, materials, history, messages and invoices stay.

**Security headers.** Every answer carries a Content Security Policy (the application and
its Supabase project, nothing else), and the headers against framing, type sniffing,
referrers to other sites and plain HTTP (`lib/security/headers.ts`).

**Error monitoring.** `instrumentation.ts` reports every error the server catches, and
the pages report errors of the browser through `/api/greska`. A report says which page
(as a pattern), what kind of code, the class and the message of the error with every
value taken out, the frames of the stack, the build, and the role of who saw it. It goes
into the server's log and, when `ERROR_REPORT_URL` is set, to that address.

**Login limits.** Five wrong passwords for one account from one address, 20 from one
address or 50 for one account, and sign-in waits up to 15 minutes; the same for codes of
the second step and for requests that send an e-mail (password reset, registration). The
counter is a table that only the server reaches, and it holds hashes, for one day.

**New in the repository:** five migrations (`20270101100000_owner_second_step` to
`20270105100000_login_limits`), five database test files (200 to 240), six browser test
files (`second-step`, `backups`, `export`, `retention`, `security`, `login-limit`), the
scripts under `scripts/backup/`, two documents under `docs/`.

### Found by the tests and fixed

- **The validation library tried `eval` on every page.** zod tests once whether it may
  build a faster parser; under the new policy the browser reports each try as a
  violation. zod is now imported from one file that tells it not to try
  (`lib/validation/zod.ts`), and ESLint refuses a direct import.
- **Log-out stopped working under the policy** when the server knew itself by another
  name than the page (`localhost` and `127.0.0.1`): the form's answer led to another
  site, which `form-action 'self'` refuses. The answer is now a relative address.
- **A browser test of Phase 3 failed about every second time** ("an upload can be given
  up, and leaves nothing behind"). The test holds the upload's request back; once the
  service worker of Phase 9 controls the page, the browser no longer shows that request
  to the test, so the "held" upload went through. The application was right both times.
  The tests of `files.spec.ts` that hold a request now run without the service worker,
  as the one in `pwa.spec.ts` already did. The full run of Phase 9 had passed by chance.
- **The stand-in for Auth had no list of accounts**, which the recovery script needs.
- **Stopping the local stack printed a database error** from a connection that was idle
  at that moment; the stack now ignores an error of a connection it is closing anyway.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                              |
| ---------------------------- | ------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                |
| `npm run typecheck`          | pass                                                                |
| `npm run format:check`       | pass                                                                |
| `npm run test` (Vitest)      | 556 passed (53 files)                                               |
| `npm run test:db:lite`       | 2179 passed (26 files; 30, 31, 9, 64 and 27 in the five new ones)   |
| `npm run test:e2e`           | 272 passed, 25 skipped (see below)                                  |
| `npm run build`              | pass (67 routes)                                                    |
| `npm run backup:rehearse`    | 18 of 18 checks passed (41 tables, 1,517 rows, 6 files)             |
| `npm run demo`               | pass: 25 jobs, 2 late, 1 urgent, 4 invoices; it checks itself       |
| `npm run backup` on a host   | **not run**: there is no storage account and no production project  |
| The GitHub workflow          | **not run**: switched off until the owner sets it up                |
| `npm run demo:reset`         | **not run**: it changes a hosted project                            |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                             |
| Real Supabase project        | **not run**: none of the eleven waiting migrations is applied there |
| A real phone                 | **not run**: also not an authenticator application on one           |

The 25 skipped browser tests are 22 API-only tests skipped in the phone project and 3 phone-only tests skipped on desktop. The full suite was run with 3 workers; its last run, after the fix of the upload test described above, had no failure.

### Not verified yet

Everything listed under Phases 1 to 9 still applies, and Phase 10 adds to it:

1. **The second step against the real Supabase Auth.** The local stand-in follows the
   documented behaviour (enrol, challenge, verify, the `aal` claim, what needs `aal2`).
   Nobody has scanned the QR picture with a real authenticator application, and the
   project's setting "Multi-factor, TOTP" has not been looked at (enabled by default
   according to the documentation).
2. **A backup and a restore of the real project.** See "Done when". In particular: how
   long a real backup takes, whether the database role of the connection string may read
   `auth` and `storage` as the script expects, and whether the restore's
   `session_replication_role` is allowed on a hosted database.
3. **The scheduled backup.** The workflow has never run. Its first runs must be watched.
4. **Deleting stored files on the real Storage.** The documentation says that removing
   needs the rights to read and to delete, which is what the one new policy gives the
   owner for a file marked as deleted. Tried on the stand-in only. Also not known: how
   long the CDN keeps answering for a deleted file to somebody who downloaded it before.
5. **Error reports to a real monitoring service.** The format is a plain JSON POST; a
   service that wants its own format (Sentry does) needs a small adapter.
6. **The login limit on Vercel.** It counts by the visitor's address as the platform
   reports it (`x-vercel-forwarded-for`, `x-forwarded-for`). Read from the documentation,
   not measured.
7. **The security policy in browsers other than Chromium**, and on a real phone.
8. **An export at the size of years of work.** Tried with the tests' own few rows and with
   the demo; the limits (20,000 rows, 25 jobs or 1 GiB in one ZIP) are guesses until the
   laboratory has real volumes.

### Needed from the project owner

Everything in `OWNER_TODO.md` section 8, "Before any real patient data": the production
project, the eleven migrations, the owner's two devices, the backup storage with its
passphrase and schedule, the restore drill, the monitoring service, the retention
periods from the adviser, and the documents outside the code. And still the two earlier
questions: may the commits be pushed to GitHub, and may the waiting migrations be applied
to the Supabase project.

---

---

## Phase 9: Polish and demo

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 9".
The owner's "go phase 9" and "go phase 10" came while Phase 7 was being built. Neither
answered the question about pushing to GitHub and applying the waiting migrations, so
neither was done.

**This phase is built, and it is not finished.** Two and a half of its four "Done when"
items need people and phones, and nobody but the owner can arrange those. They are open
below, not claimed.

### Done when

- [ ] **All 8 scenarios pass automatically and by hand on a phone.**
  - [x] _Automatically:_ the eight files `tests/e2e/scenario-1-…` to `scenario-8-…` pass
        on a desktop and at 375 px, in the full run of 234 browser tests. Scenario 8 is
        new (`scenario-8-permissions.spec.ts`), step by step as the specification lists
        it: an employee logs in and sees the jobs in production; that employee's pages
        hold no file, no patient, no price, and the addresses of the owner, the dentist
        and the accountant send the employee back; a dentist sees the own clinic's job
        with its patient and shared file and gets "Stranica ne postoji" for another
        clinic's job; the accountant sees invoices and two menu items; the owner opens
        the patient, the files, the cost of the material and the invoice. A second test
        does the same with a script that knows every id and goes around the application.
  - [ ] _By hand on a phone:_ **not done.** It needs the app on a public address (Vercel,
        `OWNER_TODO.md` section 4), an Android phone, an iPhone and a person. The steps
        are written out in `OWNER_TODO.md` section 9.
- [x] **The permission audit has no differences from the matrix.**
      `supabase/tests/900_permission_audit.test.sql`, 32 checks. It does not rely on a
      list somebody keeps: it asks the database for every table, every function and every
      bucket, and tries each as the owner, an employee, a dentist, the accountant, as
      accounts that are pending, rejected and deactivated, and as a visitor: reading,
      inserting, changing every column that is granted, deleting, calling every function
      (with made-up arguments and then with real ids), listing, downloading, writing and
      deleting in every bucket. The answers are compared with a table that has one row per
      table and the matrix 4.8 row it belongs to. A new table or function that is not in
      that list fails the audit. Proved able to fail: with a leaking policy on `lot_costs`,
      an unlisted function, an unlisted table and a delete policy on stored files put in
      on purpose, 20 of the 32 checks failed. **Four places where the database gives less
      than the matrix allows, or where the matrix is silent**, are written down as
      expected (P212): none gives more.
- [ ] **Someone who has never seen the app takes and completes a stage without help.**
      **Not done:** it needs a person who has never seen it. What was done instead does
      not replace it: the employee's screens were looked at with the demo data at 375 px.
- [ ] **DEMO: present to the owner and collect the answers from section 7.** **Not
      done.** The demo itself is ready (`npm run demo`); the questions are collected in
      `OWNER_TODO.md` section 6.

**Watch out** (BUILD_PHASES Phase 9): _"Do not cache job data or files on the device."_
The service worker stores two things, the page shown without a connection and one icon.
A browser test uses the application as the owner (lists, a board, the materials), then
reads the device's cache and its databases: the two addresses, and nothing else. A unit
test reads the service worker's code and fails if it ever stores an answer of the server.

### What was built

- [x] **Invoices for the accountant** (D27, SRS 2.4). The owner uploads the PDF of an
      invoice that already exists, with its number, clinic, dates and total ("Računi",
      "Učitaj račun"), and can correct the data later. The accountant's application is
      now the list of invoices: search by number, filter by clinic and by date of issue,
      "Preuzmi PDF". Nothing else opens for the accountant. This is not invoicing: no
      invoice is made, numbered or sent by the application (Phase 12).
- [x] **Installable application** (SRS 24): a manifest, icons (also for an iPhone and a
      maskable one for Android), a page for when there is no connection, a notice when a
      newer version is running ("Dostupna je nova verzija aplikacije.", "Osvježi"), and a
      card on every profile page that installs the application or explains how.
- [x] **Permission audit**: described above.
- [x] **Demo data** (`scripts/demo/seed.mjs`): 1 owner, 5 employees, 3 clinics, 5
      dentists, 1 accountant and 25 jobs, all invented: 3 inquiries that wait and 1 that
      was refused; 10 jobs in production (6 with a stage in somebody's hands; among the
      ten are 2 late ones, 1 urgent one, 1 whose prototype was approved and 1 that a
      correction returned to an earlier stage); 2 prototypes that wait (one for the
      owner, one for the dentist); 1 correction that waits for the owner; 3 finished and
      not delivered, 3 delivered, 2 archived; 4 materials with 5 LOTs (two
      under their minimum, one close to its date, one without a price), messages in both
      conversations, 2 files, 4 invoices, and a sixth dentist who waits for approval.
      Made through the application's own functions, each step as the person who would do
      it, so the history, the notifications and the stock are true. The script counts
      what it made and refuses to report success if the numbers differ.
- [x] **One-command demo reset.** On this computer `npm run demo` starts the local stack
      with the demo; it forgets everything when stopped, so every start is the reset
      (under a minute). For a hosted demo project `npm run demo:reset` empties the
      project and makes the demo again; **it has not been run** (see "Not verified yet").
- [x] **Database**: one migration, `20261231100000_invoices.sql`: table `invoices` with
      Row Level Security; `start_invoice`, `finish_invoice`, `cancel_invoice`,
      `update_invoice`, `invoice_clinics`; the rules of the `documents` bucket extended to
      invoices; the clean-up of abandoned uploads extended to invoices.

### Found by the tests and fixed

- **The invoices migration had quietly switched off a clean-up from Phase 7.** The
  function that tidies abandoned uploads is replaced as a whole by each phase that adds a
  kind of upload, and the new version left out the laboratory's internal files. Nothing
  in Phase 9's own tests could see it; the full run of the database tests did (the Phase 7
  test of that clean-up failed). The migration was corrected before it was applied
  anywhere, and the rule is now written above the function and in `CLAUDE.md`.
- **The new table and its functions were open to the server's key.** The audit prints
  what every role is granted; the first version of the migration had left the defaults
  for `service_role` on `invoices` and for everybody on three helper functions. Nothing
  could be reached through the API because of it, but it was not the project's rule. The
  migration now revokes them, and the audit requires it.
- **At 1280 px the table of jobs printed a status over the name of the stage.** Seen on
  the first screenshot of the demo data: nine columns beside the menu leave about 65 px
  each, and the tests of Phase 8 had only short invented names. The table with headings
  now starts at 1536 px; below that each job is a card. Two earlier tests assumed the
  table at 1280 px and were changed to make the window wider first.
- **The demo's waiting dentist would have sent an e-mail from a hosted project** to an
  address that does not exist: the shared account script registered that account the way
  a visitor does. With `sendNoEmail` it is made through the admin API instead. The local
  stack and the tests keep the visitor's way.
- **Several expectations in the new tests were wrong, not the application**, and were
  corrected after reading what the screen really showed: a label and its value have no
  space between them in a page's text; errors of a form come one group at a time; the
  cost of a job's material answers anybody but the owner with no rows, not with a
  refusal; "Stranica ne postoji" is not a heading; the owner's menu has twelve items.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                             |
| ---------------------------- | ------------------------------------------------------------------ |
| `npm run lint`               | pass                                                               |
| `npm run typecheck`          | pass                                                               |
| `npm run format:check`       | pass                                                               |
| `npm run test` (Vitest)      | 505 passed (45 files)                                              |
| `npm run test:db:lite`       | 2018 passed (21 files; 48, 40 and 32 in the three new ones)        |
| `npm run test:e2e`           | 234 passed, 23 skipped (see below)                                 |
| `npm run build`              | pass, 61 routes                                                    |
| `npm run demo`               | ran on this computer: 25 jobs, the counts above                    |
| `npm run demo:reset`         | **not run**: it changes a hosted project. Its guard is unit-tested |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                            |
| Real Supabase project        | **not run**: none of the six waiting migrations is applied there   |
| A real phone                 | **not run**                                                        |

The 23 skipped browser tests are 20 API-only tests skipped in the phone project and 3
phone-only tests skipped on desktop. The full suite was run twice at the end of the
phase: the first run had 1 failure (the earlier test that expected the table at 1280 px),
the second passed whole.

### Not verified yet

Everything listed under Phases 1 to 8 still applies, and Phase 9 adds to it:

1. **Installing the application on a real phone.** The manifest, the icons, the service
   worker, the offline page and the update notice were tested in desktop Chrome and in
   Chrome at 375 px. Not tried: "Add to Home Screen" on an iPhone (Safari has no install
   button, the card explains the steps), the install prompt on Android, how the icon
   looks on either, what an installed app does when a new version is deployed.
2. **The update notice on Vercel.** It compares the commit of the running page with the
   commit the server answers with. That the server's answer really changes at the moment
   of a deployment, and is not served from a cache, was tested only with a made-up answer.
3. **`npm run demo:reset` has never run.** It deletes everything in a hosted project, so
   it was not tried on the only one there is. What is tested: the rules that decide
   whether it may run (unit tests), and the making of the demo (on the local stack, which
   uses the same calls). What is not: emptying the three buckets through the real
   Storage, `supabase db reset --remote`, removing the logins. Try it first on a project
   made for the demo.
4. **The demo has no past.** Every entry carries the time at which the demo was made:
   the history of a job delivered "last week" shows today. Deadlines are real dates
   around today; invoices have dates of issue in the past.
5. **The audit covers what exists today.** It finds a new table or function that nobody
   listed; it cannot tell whether a new row of the list was given the right answer. And
   it runs against this computer's Postgres with a stand-in for Supabase's own schemas:
   what Supabase adds to a real project (its own roles' defaults) is not in it.
6. **Invoices against the real Storage.** The bucket `documents` and its rules exist
   since Phase 6 and have never run on the real project either.
7. **A wrong PDF.** An invoice cannot be deleted and its PDF cannot be replaced (P201).
   If the wrong file is uploaded today, the only remedy is to correct the number so that
   it says so, and upload the right one. A question for the owner.
8. **`lib/supabase/database.types.ts` was extended by hand** for this migration too.

### Needed from the project owner

1. **A yes to pushing the six commits to GitHub and to applying the six migrations** to
   the Supabase project (`OWNER_TODO.md` sections 2 and 3).
2. **The three open "Done when" items**: the scenarios by hand on an Android phone and
   an iPhone, a first-time user completing a stage, and the demo itself
   (`OWNER_TODO.md` section 9).
3. **Six questions** in `OWNER_TODO.md` section 6, marked "New in Phase 9".

---

## Phase 8: Delivery, archive and overview

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 8".
The owner's "go phase 8" came while Phase 7 was being built, together with "go phase 9"
and "go phase 10"; none of them answered the question about pushing to GitHub and applying
the waiting migrations, so neither was done.

### Done when

- [x] **Playwright passes scenario 6.**
      `tests/e2e/scenario-6-completion-delivery.spec.ts`, on a desktop and at 375 px, step
      by step as the specification lists them: an employee completes the stages, the last
      one on screen ("Ovo je zadnja faza. Nakon nje posao je gotov."); the job is GOTOVO;
      it is gone from the employee's lists; the owner chooses the method and moves the
      delivery to "Spremno za preuzimanje", which the dentist sees and is told; the owner
      presses "Označi kao isporučeno", is asked once, and the moment, the owner's name and
      the method are recorded; the owner moves the job to the archive, finds it there by
      its number, opens it with everything that was written, and takes it back out. Two
      more tests: work that is sent ("Na dostavi") and a delivery marked by mistake and
      taken back; a correction after delivery, which starts a new delivery record and
      keeps the old one (BUILD_PHASES 4.4, point 4).
- [x] **A finished job disappears from employee lists immediately.** In the same test:
      the page the "Završi fazu" form returns to no longer has the job, nor have
      "Dostupni" and "Svi poslovi"; the job's own address says "Ovaj posao više nije među
      poslovima u izradi."; and a direct read of the job and of its delivery through the
      API, as that employee, gives nothing. The rule is in the database (an employee reads
      a job only while it is ZAPOČETO or KOREKCIJA), so there is nothing to wait for;
      `150_delivery_permissions` checks it for every role.
- [x] **Lists and search stay fast with 5,000 generated jobs.**
      `supabase/tests/170_scale.test.sql` generates 5,000 jobs (4,000 archived, 600
      finished, 400 in production; 15,000 stages, 4,600 deliveries, 2,000 uses of a LOT)
      and requires each call to answer in under 500 ms. Measured here, fastest of three:

      | Call                                              | Time    |
      | ------------------------------------------------- | ------- |
      | Search by LOT, by patient, by reference, no match | 85 ms   |
      | Everything, sorted by clinic                      | 32 ms   |
      | Dashboard                                         | 15 ms   |
      | Archive, last page                                | 10 ms   |
      | List, first page and page 9                       | 7 ms    |
      | Both boards                                       | 6 ms    |
      | Calendar month, search by date                    | 3 ms    |
      | An employee's lists                               | 2 ms    |
      | A dentist's list, the deadline check              | under 1 |

      A page never draws more than 50 rows (boards and calendar 500 at most), so what
      grows with the number of jobs is the query. **The search reads every job**: its time
      grows in step with their number (about 85 ms at 5,000, so about a second at 60,000).
      The next step then is a stored search text with a trigram index; it is not built.
      **Not measured:** the real Supabase project, and a browser drawing a list on a phone.

- [x] **No amount of money appears on the dashboard.** `tests/e2e/overview.spec.ts`
      looks through the whole dashboard for a currency sign or name, with jobs, a finished
      job and an overdue job of its own on it. `owner_dashboard()` returns counts and
      names only (`160_delivery_functions` fails if what it returns names a price, a
      cost, an amount or a currency), and the page reads nothing from the tables that
      hold prices.

**Watch out** (BUILD_PHASES Phase 8):

- _One deadline notification per job per event, not one every day._ The database keeps
  what it announced (`deadline_notices`, one row per job and kind). The check can run any
  number of times: a database test runs it again and finds nothing new, and a browser
  test opens the application twice and runs the check by hand, and the owner has one
  notification.
- _If the owner changes the deadline, the check starts again._ A trigger on the job
  forgets its notices when the deadline changes, whichever function changed it. Tested
  in the database: a job announced as overdue, moved to a later day, is announced again
  when that day comes near and again when it passes.
- _Kanban drag and drop is not included._ Both boards are read-only; a browser test
  checks that nothing on them can be dragged. A card opens the job, where each change is
  made with its own data.

### What was built

- [x] **Delivery on the owner's job card** (SRS 13): the method (doctor collects, owner
      delivers, courier), where the delivery stands, "Spremno za preuzimanje" or "Poslano
      na dostavu", "Označi kao isporučeno" with a question first, "Poništi isporuku", and
      earlier deliveries of a job that came back for a correction.
- [x] **Archive** (SRS 13.3, 21.2): "Premjesti u arhivu" on a delivered job and on a
      rejected or cancelled one, the tab "Arhiva" with its own search, and "Vrati iz
      arhive". An archived job opens with everything and can be changed by nobody.
- [x] **Dashboard** (SRS 16): eight numbers that each open their list, jobs by stage,
      what each employee holds, the inquiries and accounts that wait, recent activity. No
      charts, no money, no patient.
- [x] **Four views of the jobs** (SRS 17): the table ("Popis") with search, eight
      filters, sorting by every column and pages; the status board; the phase board
      (D22); the calendar by deadline.
- [x] **Search** (SRS 21.1) over the job number, clinic, dentist, patient name, patient
      reference, description, type of work, LOT number, date received and date of
      completion (and the deadline), without regard to capitals or diacritics.
- [x] **Deadline check** (SRS 15.4): approaching and overdue, once per job and event; the
      warning period on the new page "Postavke".
- [x] **For the dentist** (SRS 15.3): "Rad je gotov", "Spremno za preuzimanje", "Na
      dostavi", "Isporučeno" on the list and on the job, the day of delivery and the
      method, and a notification for the first three.
- [x] **"Poruke" for the owner**: the conversations with clinics, newest first, with what
      is unread.
- [x] **Database**: one migration, `20261230100000_delivery_archive_overview.sql`: tables
      `deliveries` and `deadline_notices` with Row Level Security; `set_delivery_status`,
      `mark_delivered`, `archive_job`, `restore_job`, `set_deadline_warning_days`,
      `run_deadline_check`, `owner_jobs`, `owner_dashboard`; a trigger that keeps the
      delivery record and the deadline notices in step with the job.

### Found by the tests and fixed

- **The list was slow before it was measured.** With 5,000 jobs the first version of the
  search took about 180 ms and every list about 100 ms: a helper function was called for
  every row, and the LOT search ran once per job. Folding and the stage key are now
  written into the query, and matching LOTs are looked up once. Lists take 7 ms.
- **A sentence was missing for one refusal** (`delivery_nothing_given`); the test that
  compares the error codes of the migrations with the sentences found it.
- **Nine columns did not fit the page.** Every page is laid out in a column of 56rem,
  right for text and forms. The table, the boards and the calendar now grow sideways on
  a wide screen (`components/layout/wide.tsx`), and the table with headings starts at
  1280 px; below that each job is a card.
- **On a phone the bar at the bottom could not be pressed while an inquiry waited.** The
  row of tabs above the lists scrolls sideways since it has six tabs. The count on the
  "Upiti" tab has a label for screen readers, which is a positioned element; inside a
  scrolling row that was not itself a positioned container it counted as part of the page
  and made every page with the tabs 22 px wider than the screen. A browser then no longer
  lets the fixed bar be pressed. It showed only while an inquiry waited, so three attempts
  to reproduce it with jobs but without a waiting inquiry found nothing; an earlier test
  of the navigation failed in two of the first four full runs. The row is now a positioned container, and a test
  measures every page of the owner's views with an inquiry waiting.
- **A search finds an inquiry**, marked UPIT. The first version of the test expected the
  opposite; the behaviour was kept and the test and P190 were corrected.
- **Earlier tests that changed:** the tab "Poslovi u radu" is "Popis" (scenario 1); the
  owner's list comes in pages, so a test finds its job by searching or narrows the list
  to its own type of work (`jobs.spec.ts`, scenario 1); the owner's navigation has
  "Poruke" and "Postavke" (`accounts.spec.ts`).

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                            |
| ---------------------------- | ----------------------------------------------------------------- |
| `npm run lint`               | pass                                                              |
| `npm run typecheck`          | pass                                                              |
| `npm run format:check`       | pass                                                              |
| `npm run test` (Vitest)      | 467 passed (40 files)                                             |
| `npm run test:db:lite`       | 1898 passed (18 files; 39, 121 and 19 in the three new ones)      |
| `npm run test:e2e`           | 214 passed, 19 skipped (see below)                                |
| `npm run build`              | pass, 56 routes                                                   |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                           |
| Real Supabase project        | **not run**: none of the five waiting migrations is applied there |

The 19 skipped browser tests are, as before, 16 API-only tests skipped in the phone
project and the 3 phone-only tests skipped on desktop. The suite was run five times in
this phase. The first full run had 7 failures: 6 in earlier tests that expected the old
list (see above) and the navigation test described above; the fourth and the fifth run
passed whole, the fifth after the fix for the tabs and with its new test.

### Not verified yet

Everything listed under Phases 1 to 7 still applies, and Phase 8 adds to it:

1. **Nothing of this phase has run on the real Supabase project.** Five migrations are
   waiting. The timings above are from this computer's Postgres.
2. **A real phone.** Everything was tried at 375 px in a desktop browser. The six tabs
   above the lists scroll sideways on a phone; the boards and the calendar become one
   column. Not tried on a device.
3. **A screen full of jobs.** The dashboard, the boards and the calendar were looked at
   with the jobs the tests make, not with a laboratory's real load. The status board
   shows 30 cards a column; the phase board and a calendar month stop at 500 jobs and
   say so.
4. **The deadline check when nobody opens the application.** It runs when the owner
   opens it (P183). If the owner does not open it for a week, the notices of that week
   come at once on the next visit; the dashboard and the lists are right at any time,
   because they count from the dates themselves.
5. **Midnight.** "Today" is the day in Zagreb, in the database and in the app. The tests
   ran in the daytime; the minutes around midnight and the two nights a year when the
   clock changes were covered only by the unit tests of the date helpers.
6. **Search in other alphabets.** Folding knows the Croatian letters and the common
   Western European ones. A name in another script is found only as it is written.
7. **Two owners at once.** Marking a delivery locks the job, and marking it twice is
   refused (tested one after the other, not at the same instant).
8. **`lib/supabase/database.types.ts` was extended by hand** for this migration too.

### Needed from the project owner

1. **A yes to pushing the five commits to GitHub and to applying the five migrations** to
   the Supabase project (`OWNER_TODO.md` sections 2 and 3).
2. **Five questions** in `OWNER_TODO.md` section 6, marked "New in Phase 8": whether the
   deadline check should also run on a schedule, whether a delivery may be taken back,
   whether a clinic should still list archived jobs, whether the dentist should be told
   on delivery, and whether the owner wants a notification when a job is finished.

---

## Phase 7: Communication, prototypes and corrections

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 7".
The owner's "go phase 7" (followed by "go phase 8", "9" and "10") did not answer the
question asked at the end of Phase 6 (push to GitHub, apply the three waiting migrations),
so neither was done.

### Done when

- [x] **Playwright passes scenarios 3 and 4.**
      `tests/e2e/scenario-3-prototype-approval.spec.ts`, on a desktop and at 375 px, step
      by step as the specification lists them: the owner marks the prototype ready on the
      job card, with a message for the dentist; the dentist has a notification that names
      the job and nothing of the patient, and the job is at the top of the list under
      "Čeka vaš odgovor"; the dentist opens the job from the notification; approves, after
      being asked once; the approval is recorded (whose, when, from the application); the
      next stage is free and an employee takes it.
      `tests/e2e/scenario-4-correction.spec.ts`: the dentist opens a job; asks for a
      correction; writes what must change and adds a photograph; the job is KOREKCIJA; the
      owner has a notification with the job, the clinic and the dentist; the owner returns
      the job to its stage with an instruction for the employees.
- [x] **Tests cover a correction during production, during prototype review, and after
      completion.** Three browser tests and the database tests of
      `140_correction_functions`. _During production:_ the employee's stage is paused
      ("Čeka odluku vlasnika"), cannot be completed on screen or over the API, and goes on
      in the same hands after the owner returns the job to it. _During prototype review:_
      the review is closed as "Zatražena korekcija"; the owner sends the job back to the
      stage that makes the prototype; the finished stage stays as it was, the unfinished
      ones are marked "Zamijenjena", and new stages are made in "Krug 2"; the prototype is
      made again, sent again, and approved in a second approval round. _After completion:_
      a finished job becomes KOREKCIJA without any stage being touched; declined, it is
      GOTOVO again with the same moment of completion; accepted, the work goes on from a
      new stage in a new round and the job is done again when that is completed.
- [x] **A second correction while one is open is not lost.** Two requests on one job, the
      second sent while the first waits; the same request arriving twice (same key) is
      one. The owner sees both and answers each on its own. After the first is answered
      the job is still KOREKCIJA, the stage still paused and the employee still cannot
      complete it; only after the second does the work go on. Checked on screen, over the
      API and in the database tests (also: one returned and one declined in either order).
- [x] **A dentist cannot read internal comments, nor an employee external ones, through
      the API.** `tests/e2e/communication.spec.ts`: signed in over the API, a dentist
      gets no row of `internal_comments`, `internal_files` or `correction_instructions`,
      cannot send an internal note, and cannot get a link to an internal file or download
      it; an employee gets no row of `external_comments`, `correction_requests` or
      `prototype_reviews`, cannot send a message to the clinic, and gets no conversation.
      `130_communication_permissions` checks every one of the seven new tables, every
      new function and the new bucket for every role, a signed-out visitor included.

**Watch out** (BUILD_PHASES Phase 7):

- _Sending an internal note to the dentist is the worst likely mistake. Never one box with
  a switch._ The owner's card has two cards over two tables: "Poruke s ordinacijom" (blue,
  the badge "Vidi doktor", the sentence "Sve što ovdje napišete vide doktori ordinacije …")
  with the button **"Pošalji doktoru"**, and "Interne napomene" (amber, a lock, the badge
  "Samo laboratorij") with the button **"Pošalji zaposlenicima"**. Each form is tied to its
  own action and its own database function; nothing takes a value that chooses the
  conversation. A browser test checks that the page has exactly one of each button and no
  switch or radio button, and that each text lands in its own table only.
- _Notification text contains no patient names._ A notification holds the number of the
  job and, where it matters, the clinic, the dentist, the stage or the colleague. It never
  holds the text of a message, of a correction, of an explanation or of an instruction;
  a database test looks through every notification and history entry the file made for
  the invented patient and the invented texts.

### What was built

- [x] **Two conversations on the job card** (SRS 10): with the clinic, and inside the
      laboratory. New messages since the reader's last visit are marked "Novo". A message
      cannot be changed or deleted.
- [x] **"Poruke" for the dentist** (SRS 3.3): every conversation of the clinic, the one
      with the newest message first, with how many messages are unread; it opens the job
      at its conversation. In the navigation on every screen size; on a phone "Ordinacija"
      moved behind "Profil".
- [x] **"Interne datoteke"** (SRS 10.2): the laboratory's own files of a job, for the owner
      and for employees while the job is in production, in a bucket of their own.
- [x] **"Prototip je spreman"** on the stage of the owner's job card, with an optional
      message for the dentist; the "Uskoro" note of Phase 5 is gone.
- [x] **The dentist's approval card**: "Prototip čeka vaše odobrenje", the laboratory's
      message, "Odobri prototip" (asks once: it cannot be taken back) and "Zatraži
      korekciju".
- [x] **"Zatraži korekciju"** for the dentist on any job that is in production, in
      correction or done, until it is archived (D18). While the request is open the clinic
      can add files in "Datoteke".
- [x] **"Korekcija čeka vašu odluku"** at the top of the owner's card: every open request
      with "Vrati u proizvodnju" (stage, required instruction for the employees, optional
      employee) and "Odbij korekciju" (required explanation for the clinic).
- [x] **On the dentist's behalf (D15)**: "Upiši odobrenje doktora" and "Upiši korekciju u
      ime doktora", each asking how the dentist said it (telefonom, e-poštom, osobno).
- [x] **"Odobrenja i korekcije"**: the full history for the owner and the clinic. The
      owner's names who entered a decision and what the employees were told; the clinic's
      says "upisao laboratorij" and has no instruction.
- [x] **For the employee**: the paused stage with "Čeka odluku vlasnika" on the list and
      on the job; "Upute za korekciju" with the owner's words; the internal notes and
      files. Nothing the dentist wrote.
- [x] **Eleven new notifications** and nine new history sentences.
- [x] One migration (`20261229100000_communication_prototypes_corrections.sql`): seven
      tables (`external_comments`, `internal_comments`, `comment_reads`,
      `prototype_reviews`, `correction_requests`, `correction_instructions`,
      `internal_files`), the bucket `internal-files`, twelve new functions,
      `start_file_upload` and the clean-up of unfinished uploads replaced. With permission
      tests (`130`) and function tests (`140`).

**Not in this phase** (rule 3): the delivery record that a correction of a finished or
delivered job must start (BUILD_PHASES 4.4, point 4): deliveries are Phase 8, and the
note is carried there; a list of unread conversations for the owner (the dashboard is
Phase 8; until then the owner is notified of every message from a clinic); e-mail for any
of these notifications; attachments inside a message; live updates (a new message appears
when the page is opened or read again).

### Found by the tests and fixed

1. **A table that is audited must have a column `id`.** `correction_instructions` had
   the id of its request as its key, and the audit trigger failed on the first insert.
   It has its own `id` now. Found by the first run of the permission tests.
2. **The dentist's files section said "until the laboratory accepts the inquiry"** also
   while a correction was open. It now says until when files can be added in each case.
   Found while writing the browser test.
3. **Nothing else in the product.** Where a test failed at first, the test was wrong: a
   helper that calls every function "to see it refused" really ran them for the roles
   that are allowed; an invariant was written per review instead of per stage; a browser
   test took the dialog's hint for the error under the field (they begin with the same
   words) and typed before the answer had arrived. As after Phase 6, what the tests do
   not reach is listed under "Not verified yet".

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `npm run lint`               | pass                                                                           |
| `npm run typecheck`          | pass                                                                           |
| `npm run format:check`       | pass                                                                           |
| `npm run test` (Vitest)      | 393 passed (35 files)                                                          |
| `npm run test:db:lite`       | 1719 passed (15 files; 93 communication permissions, 147 correction functions) |
| `npm run test:e2e`           | 194 passed, 19 skipped (see below)                                             |
| `npm run build`              | pass, 50 routes                                                                |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                        |
| Real Supabase project        | **not run**: none of the four waiting migrations is applied there              |

The 19 skipped browser tests are 16 API-only tests skipped in the phone project (two of
them new) and the 3 phone-only tests skipped on desktop; every screen test of scenarios 3
and 4 and of the two conversations runs at both sizes. The first full run had 19
failures, all in three earlier tests that looked for a heading loosely and now met a new
section ("Datoteke" also matched "Interne datoteke"; the owner's job card was expected
to have no "Poruke"; the employee's job page was expected to have no "Datoteke"). Those
tests were made exact, and the second full run is the result above. Other earlier tests
that changed: the dentist's navigation in `accounts.spec.ts` ("Poruke"; on a phone
without "Ordinacija").

### Not verified yet

Everything listed under Phases 1 to 6 still applies, and Phase 7 adds to it:

1. **Nothing of this phase has run on the real Supabase project.** Four migrations are
   waiting. The new bucket `internal-files` has only been used on the local stand-in for
   Storage.
2. **A real phone.** Everything was tried at 375 px in a desktop browser. Writing a long
   message with a phone's keyboard, and the two conversations one under the other on a
   small screen, were not tried on a device.
3. **Long conversations.** A conversation is shown whole, without pages; "Poruke" lists
   the 200 conversations with the newest messages. Tried with a handful of messages.
4. **No live updates.** A new message is seen when the page is opened or read again. Two
   people writing at the same moment each see the other's message only then.
5. **"Uredi faze" on a job that has been through a correction.** The stage editor of
   Phase 2 works on the stages of the newest round that have not started. It was not
   tried on a job with a second round.
6. **Two owners.** A request is locked while it is answered, and answering it twice is
   refused (tested); two owner accounts answering different requests of one job at the
   same instant were not tried.
7. **Text typed while an answer is arriving.** When a form in a dialog is refused (a
   required field left empty), the form is drawn again with what was sent; anything typed
   in the fraction of a second between the press and the answer is lost. This is how every
   dialog form of the app behaves since Phase 1; a browser test met it here for the first
   time. Listed under "Known issues and risks".
8. **`lib/supabase/database.types.ts` was extended by hand** for this migration too.

### Needed from the project owner

1. **A yes to pushing the four commits to GitHub and to applying the four migrations** to
   the Supabase project (`OWNER_TODO.md` sections 2 and 3).
2. **Eight questions** in `OWNER_TODO.md` section 6, marked "New in Phase 7": who is told
   about a message and about an internal note, whether a message may be deleted, whether
   a colleague may approve, whether an approval may be withdrawn, who may add internal
   files, whether a message should carry attachments, and what the dentist sees of a
   returned job.

---

## Phase 6: Materials and LOTs

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 6".
The owner's "go phase 6" did not answer the question asked at the end of Phase 5 (push to
GitHub, apply the two waiting migrations), so neither was done. The defaults for Q5 are
used: a LOT an employee enters can be used before the owner reviews it, and an expired LOT
is blocked.

### Done when

- [x] **Playwright passes scenario 7.** `tests/e2e/scenario-7-material-traceability.spec.ts`,
      on a desktop and at 375 px, step by step as the specification lists them: the owner
      creates a material on screen; registers a LOT with supplier, price, expiry date and
      an invoice (which is then downloaded and compared byte for byte); an employee opens
      "Završi fazu", chooses the material, chooses the LOT (offered with what is left and
      its unit), types the quantity; the LOT's quantity falls from 50 g to 47,5 g; the owner
      sees the consumption in the material's history with the job and the stage, follows
      the link to the job, and reads there what the stage used and what it cost.
- [x] **Two simultaneous uses of the last quantity cannot make stock negative.** Two
      employees, two jobs, one LOT with 1 g, each asking for 0,6 g at the same moment, five
      rounds over the API: every time exactly one request succeeds, the other is refused
      with the name of the LOT and "0,4 left", the LOT holds 0,4 g, and its history has one
      consumption. The database test also asks for one thousandth more than is left
      (refused), then for exactly what is left, and tries a negative quantity directly on
      the table (refused by a check).
      Consumption is one conditional update, as BUILD_PHASES 4.5 says.
- [x] **A failed row leaves stage, stock and history unchanged.** On screen: 60 g asked of
      a LOT with 50 g; the message names the LOT and what is left, and afterwards the stage
      is still in progress, the LOT still holds 50 g and its history has no new entry.
      Over the API and in the database test with two rows, the first of which would have
      succeeded: neither LOT changes, the stage stays open, the next stage does not open,
      the job's history gets nothing. The same request, corrected, then goes through, and
      sending it twice takes the material once.
- [x] **For every LOT, the sum of transactions equals the remaining quantity.** The last
      test of `120_material_functions` checks it over every LOT the file made, after
      receipts, consumption, adjustments, reversals (of a consumption, an adjustment and
      two receipts) and a LOT taken below zero and back. The browser tests check it on
      their own LOTs after each flow.
- [x] **An employee API request cannot return cost or supplier.** An employee signed in
      over the API, with a job that used a priced LOT: `lot_costs`,
      `material_purchases` and `purchase_documents` return nothing; `job_material_costs`
      returns nothing; the tables the employee does read hold no such column; joining the
      cost or the purchases into a LOT returns nothing; no receipt is listed; the document
      cannot be downloaded, linked or listed; nothing answered contains the price or the
      supplier's name. The same for a dentist and the accountant, who read no material at
      all. `110_materials_permissions` checks every table and function for every role.

**Watch out** (BUILD_PHASES Phase 6):

- _Always show the unit beside the quantity._ Every quantity on screen is written with its
  unit, and every field for a quantity has the unit in its label ("Količina (g)",
  "Zaprimljena količina (ml)", "Stvarno stanje (g)"). The unit of a material cannot
  change once a quantity was recorded in it.
- _The owner corrects a wrong entry with a reversal, not an edit._ "Storniraj" adds an
  opposite entry and leaves the wrong one in place, marked "Stornirano". No entry of the
  stock history can be changed or deleted, by anybody; tested for the owner over the API.

### What was built

- [x] **"Materijali"** (owner; under "Više" on a phone): every material with what is on the
      shelf, in its unit, and in words what needs attention: below the minimum, a LOT past
      its date with something left, an entry of an employee waiting for review. No price
      on the list.
- [x] **One material**: its data; its LOTs with what is left of what was received, the
      expiry date, the price per unit and the supplier; its purchases with their
      documents; and the history of every change of a quantity, each consumption linked to
      its job and stage.
- [x] **"Zaprimi materijal"**: supplier, LOT number, quantity, price per unit, date,
      expiry date, and optionally the invoice or delivery note (PDF or a photograph, up to
      20 MB). The same LOT bought again is added to, and its cost becomes the weighted
      average (D26).
- [x] **The material step of "Završi fazu"**: rows of material, LOT and quantity, or the
      explicit "Nije korišten materijal"; one of the two is required. The materials the
      person used last come first, and of a material the LOT that expires first. An
      expired or empty LOT is not offered. The same step is in the owner's dialog.
- [x] **"Materijal nije na popisu" and "LOT nije na popisu"** (D23): an employee adds what
      is in their hand, and it is chosen in the row at once. No price and no supplier is
      asked for. The owner is notified.
- [x] **"Unosi za pregled"**: what employees added, with who and when; "Pregledano", or
      open the material and enter the price of the LOT, which is its review.
- [x] **"Ispravi stanje"** with a reason; **"Storniraj"** for any entry, once; **"Dodaj
      utrošak"** on a completed stage, for the right entry after a wrong one.
- [x] **D25**: the owner can allow one expired LOT to be used ("Dopusti upotrebu nakon
      isteka roka"); the exception is in the audit log.
- [x] **Low stock**: a minimum per material; when a use takes the material below it the
      owner gets a notification, once.
- [x] **Material cost of a job**, on the owner's job card: closed every time, read only
      when the owner opens it; "Trošak nepotpun" with the LOTs whose price is missing
      (D24).
- [x] **What the employee sees afterwards**: the materials of each stage on the job, and
      their own in "Moja aktivnost". Never a price.
- [x] One migration (`20261228300000_materials_and_lots.sql`): six tables
      (`materials`, `material_lots`, `lot_costs`, `inventory_transactions`,
      `material_purchases`, `purchase_documents`), the bucket `documents`, twelve new
      functions, `complete_stage` and `my_activity` replaced. With permission tests
      (`110`) and function tests (`120`).

**Not in this phase** (rule 3): work type prices and the profit of a job (Phase 14, where
material cost is one of its parts); a stock report or export (Phases 8 and 14); expiry
reminders by date (nothing runs on a schedule yet: a LOT past its date is marked on the
owner's lists when they are opened); a barcode or QR reader for LOT numbers; ordering.

### Found by the tests and fixed

1. **A tick box was announced with its hint as part of its name.** A screen reader read
   "Dopusti stanje ispod nule Označite samo ako…" as the name of the box. The label is now
   the name and the hint its description (`components/ui/checkbox.tsx`). Found while
   writing the browser tests.
2. **Starting a document upload did not tidy abandoned ones.** A job's file does that
   whenever a new upload starts (P66); the document of a purchase did not, so an abandoned
   one would have waited for the next job file. Found while writing these notes, not by a
   test; the test now goes through the real path.
3. **Nothing else in the product.** The 286 new database tests and the browser tests found
   no fault in the functions or on the screens. Where a test failed at first, the test was
   wrong: it expected an error where Row Level Security changes no row and says nothing,
   or it read the owner's notifications while signed in as an employee. A first run this
   clean deserves suspicion, so what the tests do not reach is listed under "Not verified
   yet".

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                   |
| ---------------------------- | ------------------------------------------------------------------------ |
| `npm run lint`               | pass                                                                     |
| `npm run typecheck`          | pass                                                                     |
| `npm run format:check`       | pass                                                                     |
| `npm run test` (Vitest)      | 373 passed (32 files)                                                    |
| `npm run test:db:lite`       | 1479 passed (13 files; 89 materials permissions, 197 material functions) |
| `npm run test:e2e`           | 178 passed, 17 skipped (see below)                                       |
| `npm run build`              | pass, 49 routes                                                          |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                  |
| Real Supabase project        | **not run**: none of the three waiting migrations is applied there       |

The 17 skipped browser tests are 14 API-only tests skipped in the phone project (three of
them new) and the 3 phone-only tests skipped on desktop; every screen test of scenario 7
runs at both sizes. After that full run one more check was added to the first test of
scenario 7 (the order in which materials and LOTs are offered); scenario 7 was then run
again on its own and passed, and once more after the change described under "Found by the
tests and fixed", point 2. Earlier tests that changed: scenario 2 now records a material
as its step 7, and its other completions say "Nije korišten materijal"; the owner's
navigation ("Materijali") in `accounts.spec.ts`; the database tests of Phase 5 pass an
empty list of materials to `complete_stage`.

### Not verified yet

Everything listed under Phases 1 to 5 still applies, and Phase 6 adds to it:

1. **Nothing of this phase has run on the real Supabase project.** Three migrations are
   waiting. The new bucket `documents` has only been used on the local stand-in for
   Storage, which applies the bucket's real rules but is not the real service.
2. **A real phone.** The material step was tried at 375 px in a desktop browser. Choosing
   from a long list of materials with a thumb, and typing a decimal comma on a phone's
   number keyboard, were not tried on a device.
3. **Many materials and LOTs.** The lists were tried with what the tests make. The step
   offers every active material in one list, without search; the stock history of a
   material shows its last 300 entries.
4. **More than two requests at once.** The race for the last quantity was tried with two
   callers at a time, five times. The rule is one SQL statement.
5. **`lib/supabase/database.types.ts` was extended by hand** for this migration too.
6. **Tidying of unfinished document uploads** happens when the next upload starts, of a
   document or of a job's file (as P66), not by the clock: nothing runs on a schedule yet.

### Needed from the project owner

1. **A yes to pushing the three commits to GitHub and to applying the three migrations**
   to the Supabase project (`OWNER_TODO.md` sections 2 and 3).
2. **Seven questions** in `OWNER_TODO.md` section 6, marked "New in Phase 6": prices with
   or without VAT, the units, whether an employee may add to a LOT you registered, what
   counts towards the minimum, whether past costs should follow a corrected price, who
   may see stock, and whether an invoice may be removed.
3. **The laboratory's real materials**: names, units and the minimum of each. Nothing is
   created by the migration.

---

## Phase 5: Production by employees

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 5".
The owner's "go phase 5" did not answer the question asked at the end of Phase 4 (push to
GitHub, apply the Phase 4 migration), so neither was done. The defaults for Q3 (one active
stage per job) and D21 (every employee can take every production stage) are used.

### Done when

- [x] **Two simultaneous "Preuzmi" requests give exactly one winner (automated test).**
      Three ways: on screen, two employees in two windows press "Preuzmi" on the same job
      at the same moment; one is told "Posao je vaš.", the other "Ovaj posao je upravo
      preuzeo/la {ime}." with the winner's name, and the assignment history has one entry.
      Over the API, five more jobs, both employees at once: every time exactly one
      `taken = true`, and the other is given the winner's name. In the database tests the
      second caller, the same caller again and a stage that is not free are each checked
      (`100_production_functions`). `take_stage` is one conditional update, as BUILD_PHASES
      4.3 says.
- [x] **A double tap on "Završi fazu" completes once.** On screen a double click on the
      button: one history entry, and the next stage is free (a second completion would
      have moved on to it). Over the API the same request sent twice at once: both are
      answered without an error, one entry. A different request for the same stage is
      refused. The form sends a key with every attempt; the database remembers it.
- [x] **Taking a job is at most two taps from the home screen.** "Dostupni" in the
      navigation, then "Preuzmi" on the job's card. The test does exactly these two.
- [x] **Nothing in the interface looks like a timer.** Tested on five employee screens: no
      element a screen reader calls a timer or a progress bar, no button and no word for
      starting, stopping or a duration, no time of day on the lists and on the completion
      form, and the text of each screen is the same after 2.5 seconds. The screens show no
      start of a stage and no duration at all; a completed stage shows a date.
- [x] **Reassignment history shows who, from whom, when and why.** On the owner's job card
      and on the employee's: every change of hands with "Tko", "Od koga", "Kome", "Kada"
      and "Razlog". Tested through all six kinds: taken, assigned by the owner, handed to
      a colleague, taken over from a colleague, moved by the owner, put back among the
      free ones. Entries cannot be changed or deleted, not even by the owner.

**Watch out** (BUILD_PHASES Phase 5):

- _Follow 4.3 exactly._ Take: one conditional update; the loser gets the name. Complete:
  only the employee who has the stage, or the owner; one transaction; an idempotency
  key. Take over: a reason is required, offered as quick choices plus free text; the
  previous employee is notified. When the next stage is the approval of a prototype the
  handover choice is not shown. Materials and stock are Phase 6.
- _An unsent completion form must survive a page refresh._ It is kept in the browser
  while it is typed (the note, the choice, the colleague and the key of the request),
  and tested with a reload.
- _Refresh lists when the app returns to the foreground._ The employee's area reads its
  data again when the tab or the phone screen comes back and when the connection returns,
  at most once in five seconds. What is typed stays. **Not tested automatically**: a
  browser test cannot lock a phone; the component is small and was read, not measured.

### What was built

- [x] **"Moji poslovi"** is the employee's home: the jobs whose current stage is theirs,
      each with one button, "Završi fazu". A job stays there until its stage is completed,
      also overnight (SRS 7.6).
- [x] **"Dostupni"**: jobs whose current stage waits for somebody, each with "Preuzmi".
- [x] **"Svi poslovi"**: every job in production with who works on it.
- [x] **The job as an employee sees it**: number, priority, clinic and dentist by name,
      work type, description, deadline, the owner's instruction, the stages with the notes
      left on them, the assignment history and the history. Nothing about the patient, and
      no files (D1, SRS 7.7).
- [x] **"Završi fazu"** as a page: a required note, the owner's quick phrases one tap away,
      and the next stage: leave it free, "Nastavljam ja", or hand it to a colleague.
- [x] **"Preuzmi od kolege"** with a required reason: three frequent ones by a tap, or
      typed.
- [x] **The owner** on the job card: "Dodijeli" a free stage, "Premjesti" a stage that is
      somebody's (to another employee or back among the free ones, with a reason),
      "Završi fazu" in an employee's place, the note and who completed each stage, and
      "Povijest dodjela".
- [x] **"Brze napomene"**: the owner's list of ready-made sentences for notes.
- [x] **"Moja aktivnost"** (D7): the stages the person completed, with the day and their
      own note; also of finished jobs, which the person can no longer open.
- [x] **Notifications** for employees: a stage assigned by the owner, handed over by a
      colleague, moved away by the owner, taken over by a colleague. Each is a link to
      the job.
- [x] One migration (`20261228200000_production.sql`): two columns and three checks on
      `job_stages`, the tables `stage_assignments` and `note_phrases`, the functions
      `take_stage`, `take_over_stage`, `complete_stage`, `reassign_stage`,
      `production_staff`, `job_names` and `my_activity`. With permission tests (`090`)
      and function tests (`100`).

**Not in this phase** (rule 3): materials, LOTs and stock in "Završi fazu" (Phase 6:
`complete_stage` is replaced there); approving a prototype (Phase 7: a job whose next
stage is an approval waits at "Čeka vlasnika" until then, and the owner's card says
"Uskoro" beside it); corrections and paused stages (Phase 7); internal files and comments
(Phase 7); the Kanban board, filters and search (Phase 8).

### Found by the tests and fixed

1. **A note was stored with two characters for every line break.** A browser sends the
   line breaks of a larger text as CR and LF. Every text of a form is now read with one
   character per line break (`lib/validation/fields.ts`). This also applies to the texts
   of earlier phases (descriptions, instructions, messages of an inquiry) from now on;
   what was saved before is not changed, and is shown the same.
2. **"Odaberite zaposlenika" came out as "Invalid UUID"** when the owner pressed
   "Dodijeli" without choosing anybody. The rule now has its own sentence.
3. **"Moji poslovi" was a slice of a list of 200.** The first version read the first 200
   jobs in production and picked the person's own from them, so with more jobs in work a
   person's own job could have been missing. The database now chooses the jobs of each
   list.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                                      |
| ---------------------------- | --------------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                        |
| `npm run typecheck`          | pass                                                                        |
| `npm run format:check`       | pass                                                                        |
| `npm run test` (Vitest)      | 343 passed (29 files)                                                       |
| `npm run test:db:lite`       | 1193 passed (11 files; 86 production permissions, 175 production functions) |
| `npm run test:e2e`           | 167 passed, 14 skipped (see below)                                          |
| `npm run build`              | pass, 46 routes                                                             |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                                     |
| Real Supabase project        | **not run**: neither this migration nor Phase 4's is applied there          |

The 14 skipped browser tests are the same as in Phase 4 (11 API-only tests skipped in the
phone project, 3 phone-only tests skipped on desktop); every test of scenario 2 runs at
both sizes. Earlier tests that changed: the employee's navigation and the owner's ("Brze
napomene") in `accounts.spec.ts`; the "Uskoro" check now looks at the accountant's home,
because the employee's is built; one fixture of `040_job_functions` (a stage set to "in
progress" by hand now needs an assignee, as the database requires).

### Not verified yet

Everything listed under Phases 1 to 4 still applies, and Phase 5 adds to it:

1. **Nothing of this phase has run on the real Supabase project.** Two migrations are
   waiting. In particular the lists use a filter on a joined table (jobs by the state of
   their current stage); it ran against the same PostgREST program locally, not against
   the hosted one.
2. **A real phone, wet hands, poor signal.** Everything was tried at 375 px in a desktop
   browser. The return to the foreground and a connection that drops while "Završi fazu"
   is being sent were not tried on a device.
3. **`lib/supabase/database.types.ts` was extended by hand** for this migration too.
4. **Many jobs.** The lists were tried with the few dozen jobs the tests make; each list
   shows 200 at most, with a line saying so.
5. **A race under real load.** The simultaneous "Preuzmi" was tried with two callers at a
   time. The rule is one SQL statement, so more callers cannot change the outcome, but
   more were not tried.

### Needed from the project owner

1. **A yes to pushing the two commits to GitHub and to applying the two migrations** to the
   Supabase project (`OWNER_TODO.md` sections 2 and 3).
2. **Five questions** in `OWNER_TODO.md` section 6, marked "New in Phase 5": whether the
   owner works on stages personally, which quick phrases and take-over reasons the
   laboratory wants, whether employees may see each other's notes and names, whether an
   employee may take a job from a colleague without asking, and what the owner wants to be
   told about.
3. **Try a job on a phone** once the app has an address: take one, complete a stage.

---

## Phase 4: Dentist inquiry

Built on 2026-12-28. A short plan was stated at the start and building went on without a
separate approval (rule 2), so every choice is listed under "Decisions made in Phase 4".
The owner asked to come back later to what Phase 3 left open (Vercel, the Auth settings,
the owner account, "Prestani dijeliti", deleting files, the Supabase plan); the defaults
were used. Q2 has no answer yet; the default (a dentist sees the clinic's jobs) is used.

### Done when

- [x] **Playwright passes scenarios 1 and 5.**
      _Scenario 1_ (`tests/e2e/scenario-1-dentist-inquiry.spec.ts`), at desktop size and
      at 375 px: a dentist signs in, sends an inquiry in three steps, the inquiry gets a
      number and the status UPIT, the dentist adds an STL file and a photograph, the owner
      finds it in the notifications and under "Upiti", downloads the STL (the same bytes),
      accepts it with a template, an expected date, a priority and an instruction, and the
      job is ZAPOČETO with the template's stages, the first one open. The dentist is told
      and sees the job in production, without the instruction, the priority, the list of
      stages or anyone's name.
      _Scenario 5_ (`tests/e2e/scenario-5-owner-creates-job.spec.ts`): the owner enters a
      job by hand, chooses a template, the job is ZAPOČETO at once, the owner adds an STL
      file and a photograph; the job is among the jobs and never among the inquiries, and
      the clinic's dentist finds it in production without having sent anything.
- [x] **Accepting twice (two tabs) creates one set of stages.** In the browser: two tabs
      with the dialog open; the first accepts, the second is told inside the dialog that
      the inquiry is already accepted, and the job has three stages. Over the API: six
      requests at the same instant, exactly one succeeds, five are refused, and there is
      one set of stages, one entry in the history and one notification. In the database
      (`080_inquiry_functions.test.sql`): a second call is refused. The function locks the
      job's row before it looks at it; the unique (job, sequence) of stages is a second
      barrier.
- [x] **Employees never see inquiries.** Asked every way the API allows, as an employee,
      as the accountant and as a dentist of another clinic: the row by its id, by its
      number, by status and clinic; the patient; the question and the answer; the history;
      notifications; and every function that acts on an inquiry. Nothing comes back and
      nothing changes (`scenario-1` spec and `070_inquiry_permissions.test.sql`, which
      also covers a waiting dentist, a deactivated account, a dentist who left the clinic
      and a visitor who is not signed in). Once accepted, an employee sees the job, and
      still neither the patient nor what the laboratory and the clinic said to each other.

**What "checked" means here.** On this machine only: a real PostgreSQL 17 and a real
PostgREST with all four migrations, the stand-ins for Supabase Auth and Storage, and a
production build of the app in a real browser. Nothing of Phase 4 has run on the real
Supabase project.

### What was built

- [x] The dentist's home is the list of the clinic's jobs: what the laboratory is waiting
      for at the top ("Čeka vaš odgovor"), then open inquiries and jobs, then closed ones.
      Each row says in words where the job stands. "Samo moji" narrows the list to the
      dentist's own jobs.
- [x] "Novi upit" in three steps made for a phone: what is to be made, the patient, a last
      look. Only the kind of work is required. What is typed is kept on the device until
      it is sent, so a closed page loses nothing. Next to the description: "Ne upisujte
      ime pacijenta ovdje".
- [x] A dentist's page of a job: the state and what is expected, the order, the patient,
      what was said with the laboratory, the files, and the course of events. While the
      inquiry is open the dentist can correct it ("Uredi upit") and add STL files,
      photographs and attachments.
- [x] The owner's "Upiti" (a tab of "Poslovi", with the number waiting, and on the owner's
      home page): accept (template, expected date, priority, instruction for the
      laboratory), ask for information, reject with a reason.
- [x] The dentist answers a request for information; the inquiry then waits for the owner
      again.
- [x] Notifications in both directions, each a link to its job: a new inquiry and an
      answer go to the owner; accepted, rejected and "more information needed" go to the
      dentist.
- [x] A file the clinic uploaded is marked "Dodala ordinacija" on the owner's card, is
      always visible to the clinic, and cannot be unshared.
- [x] One migration (`20261228100000_dentist_inquiries.sql`): `jobs.needs_info`,
      `job_files.from_clinic`, the table `job_inquiry_messages`, seven functions for
      inquiries, and the four file functions opened to dentists for open inquiries. With
      permission tests (`070`) and function tests (`080`).

**Not in this phase** (rule 3): a dentist approving a prototype or asking for a correction
(Phase 7, scenarios 3 and 4), messages on a job in production (Phase 7), employees'
screens (Phase 5), e-mail for notifications.

### Found by the tests and fixed

1. **"Dalje" on the second step sent the inquiry.** The "Dalje" button and the "Pošalji
   upit" button were one element that changed its type while it was being pressed, so
   the dentist never saw the last step. They are two elements now.
2. **A dialog's success could pass without a word.** When accepting or rejecting removed
   the buttons that had opened the dialog, the message "Upit je prihvaćen" never
   appeared. `FormDialog` now reports success from the action itself. This is a shared
   component; all earlier dialogs use it and their tests pass.
3. **Enter did nothing in the form.** It now means "next" in a one-line field.

### Test results (local, Windows, Node 24.19)

| Suite                        | Result                                                               |
| ---------------------------- | -------------------------------------------------------------------- |
| `npm run lint`               | pass                                                                 |
| `npm run typecheck`          | pass                                                                 |
| `npm run format:check`       | pass                                                                 |
| `npm run test` (Vitest)      | 324 passed (27 files)                                                |
| `npm run test:db:lite`       | 932 passed (9 files; 123 inquiry permissions, 147 inquiry functions) |
| `npm run test:e2e`           | 153 passed, 14 skipped (see below)                                   |
| `npm run build`              | pass, 40 routes                                                      |
| `npm run test:db` (Supabase) | **not run** (no Docker)                                              |
| Real Supabase project        | **not run**: the migration is not applied there                      |

The 14 skipped browser tests: 11 that only call the API run once (in the desktop project)
and are skipped in the phone project; 3 are phone-only tests skipped on desktop. One
earlier test was changed: a dentist's upload to a job in production is now refused with
"this inquiry is not open" instead of "not allowed" (`files.spec.ts` and
`050_files_permissions.test.sql`).

### Not verified yet

Everything listed under Phases 1 to 3 still applies, and Phase 4 adds to it:

1. **Nothing of this phase has run on the real Supabase project.** The migration is not
   applied there. The file functions it replaces were checked there in Phase 3 in their
   earlier form; the new form (dentists uploading) has run only against the stand-in for
   Storage, which asks the database the same permission questions.
2. **A real phone.** The form in steps, the draft, and a photograph from the camera were
   tried at 375 px in a desktop browser only.
3. **`lib/supabase/database.types.ts` was extended by hand** for this migration. The type
   checker and every test agree with it, but it has not been generated.
4. **Many inquiries.** The lists were tried with a handful; "Upiti" shows 200 at most.

### Needed from the project owner

1. **A yes to applying the migration** to the Supabase project (`OWNER_TODO.md` section 3).
2. **Five questions** in `OWNER_TODO.md` section 6, marked "New in Phase 4": whether a
   dentist may change a colleague's inquiry, when a dentist may add files, whether the
   owner should be able to correct an inquiry before accepting, where a draft is kept,
   and files from dentists not being checked for viruses.
3. **Try an inquiry on a phone** once the app has an address (`OWNER_TODO.md` section 4).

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
internal files (Phase 7, with internal comments; an earlier version of this line said
Phase 5, which was a guess: Phase 5's build list has no files), deleting a file (see P67).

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
| P57 | In this phase only the owner uploads and has a screen for files. A dentist can already read the shared files of their own clinic through the API (tested), and gets screens and uploads in Phase 4. Employees and the accountant read no clinic file.                                                                                    | Rule 3: the dentist's side is Phase 4 and employees' internal files are Phase 7. The permissions are in place now so that those phases add screens, not rules.                               |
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

## Decisions made in Phase 4

| #   | Decision                                                                                                                                                                                                                                                                                                                                                  | Why                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P79 | An inquiry is a job with the status UPIT, in the same table and the same numbering. It gets its number when it is sent, and has no stages and no template until it is accepted.                                                                                                                                                                           | BUILD_PHASES 4.6 and SRS 5.1. One card, one history and one number from the first message to the invoice.                                                                                                           |
| P80 | **The draft of an inquiry is kept in the browser** of the device it was typed on, under the id of the account: text only, 30 days at most, removed when the inquiry is sent and when the person logs out. Nothing is stored in the database until the inquiry is sent.                                                                                    | The number is given at sending (4.6), so there is no row to keep a draft in. A draft can hold a patient's name and must not stay on a shared computer. Cost: a draft does not follow the dentist to another device. |
| P81 | Files are added on the inquiry's own page, right after sending, not inside the form.                                                                                                                                                                                                                                                                      | A stored file belongs to a job (its path holds the job's id), and the job exists once the inquiry is sent. The last step of the form says so.                                                                       |
| P82 | The clinic and the dentist of an inquiry are read from the account by the database. The functions a dentist calls have no parameter for either; a dentist whose account is not tied to an active clinic cannot send one.                                                                                                                                  | BUILD_PHASES Phase 4, "Watch out".                                                                                                                                                                                  |
| P83 | **Any active dentist of the clinic may correct, answer and add files to a colleague's open inquiry.** Notifications about it go to the dentist named on it.                                                                                                                                                                                               | Follows the default for Q2 (a dentist sees colleagues' jobs) and D8. A colleague covering for someone on leave can answer the laboratory. Question for the owner.                                                   |
| P84 | "The laboratory needs more information" is a flag on the job (`needs_info`, D11), possible only on an open inquiry. The question, the answer and the reason of a rejection are rows of a new table, `job_inquiry_messages`, which nothing can change or delete and only the owner and the clinic's dentists can read.                                     | Employees can read `jobs`, and such a text can name the patient. `external_comments` belongs to Phase 7 (rule 3).                                                                                                   |
| P85 | A rejection needs a reason, closes the inquiry for good (`closed_reason` rejected) and keeps its number. The dentist sends a new inquiry if things change.                                                                                                                                                                                                | SRS 4.1. A number is never reused (4.6).                                                                                                                                                                            |
| P86 | **The owner cannot change an inquiry before accepting it.** When accepting, the owner sets the template, the expected date, the priority and the instruction for the laboratory; from then on "Uredi podatke" works as on any job.                                                                                                                        | Until then it is the clinic's own order, and two people editing one text would overwrite each other. The owner can ask the dentist to correct it. Question for the owner.                                           |
| P87 | Accepting locks the job's row first, so of two requests the second finds the inquiry already accepted and is refused with a sentence that says so. The unique (job, sequence) of stages is a second barrier.                                                                                                                                              | "Done when": accepting twice creates one set of stages.                                                                                                                                                             |
| P88 | **A dentist uploads only while the inquiry is open.** A file from the clinic is marked as such, is always visible to the clinic, and the owner cannot stop sharing it. A dentist adds a new STL version only to a file the clinic uploaded. An upload that was started before the inquiry was accepted may still finish.                                  | After acceptance the job is the laboratory's; photographs for a correction come with Phase 7. A clinic must not lose sight of what it sent. Question for the owner.                                                 |
| P89 | A dentist cannot ask for a date that has already passed. The check applies when the date is new or changed, so an old inquiry can still be corrected.                                                                                                                                                                                                     | An obvious slip of the finger, caught where it is made.                                                                                                                                                             |
| P90 | A dentist reads the history of a job through a database function that returns only the entries meant for dentists and never who in the laboratory did something ("Laboratorij"). Dentists get no access to the history table itself.                                                                                                                      | D5. Row Level Security hides rows, not columns, and the row of an entry holds the person who made it.                                                                                                               |
| P91 | A dentist sees: the status, the name of the current stage, the expected date, the order, the patient, the conversation, the clinic's and the shared files. Not: the priority, the instruction for the laboratory, the list of stages, the names of the laboratory's people.                                                                               | SRS 8.4 and D5.                                                                                                                                                                                                     |
| P92 | Lists never show patient data: not the dentist's list, not the owner's list of inquiries.                                                                                                                                                                                                                                                                 | A list is often open on a screen other people can see.                                                                                                                                                              |
| P93 | Notifications: a new inquiry and an answer go to every active owner; accepted, rejected and "more information needed" go to the dentist named on the job. A correction of an inquiry sends none. A notification holds the job's number and the names of the clinic and the dentist, never the patient or the text of a message, and is a link to the job. | BUILD_PHASES Phase 4. A correction is visible on the inquiry and in its history; a notification for every saved change would bury the ones that matter.                                                             |
| P94 | The owner's list "Poslovi" no longer holds inquiries. They have their own tab, "Upiti", with the number waiting for a decision, the one that has waited longest first, and the recently rejected ones below. The ones to decide are also on the owner's home page.                                                                                        | An inquiry asks for a decision; a job in production asks for work. Mixed in one list the inquiries are overlooked.                                                                                                  |
| P95 | The links of a dentist's pictures are valid for ten minutes (the owner's for an hour).                                                                                                                                                                                                                                                                    | A link works until it runs out, whatever happens to the permission meanwhile (Phase 3). A page left open longer shows broken pictures until it is loaded again; downloading still works.                            |
| P96 | The dentist's navigation is "Poslovi", "Novi upit", "Ordinacija", "Profil": four items, all on the phone's bar.                                                                                                                                                                                                                                           | BUILD_PHASES 3.4. "Novi upit" is the thing a dentist comes to do.                                                                                                                                                   |
| P97 | New helper `requireAnyRole(...)` for an action two roles share (uploading and downloading files: owner and dentist). The guard test names every action that is not the owner's alone.                                                                                                                                                                     | Opening an action to another role stays a decision somebody wrote down.                                                                                                                                             |
| P98 | `FormDialog` reports success from the action itself instead of from an effect.                                                                                                                                                                                                                                                                            | Found by the tests: a success that removes the dialog's parent from the page was never announced.                                                                                                                   |
| P99 | The generated types were extended by hand for this migration, in the generator's own shape, because the migration is not applied to the hosted project.                                                                                                                                                                                                   | Every change to the hosted project needs the owner's yes. To be generated again after it is applied.                                                                                                                |

## Decisions made in Phase 5

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change.

| #    | Decision                                                                                                                                                                                                                                                                                                                                    | Why                                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P100 | `take_stage` is one conditional update and answers with two things: whether the caller got the stage, and otherwise the name of who has it. The same person asking twice is told "yours" both times.                                                                                                                                        | BUILD_PHASES 4.3, word for word. A second tap on a slow connection must not look like losing to oneself.                                                         |
| P101 | The "Završi fazu" form makes a key in the browser and sends it with every attempt. The database keeps it on the stage; the same key from the same person a second time changes nothing and is not an error. A different key for a completed stage is refused.                                                                               | BUILD_PHASES 4.3: a repeated request must not record anything twice. Materials (Phase 6) will rely on the same key.                                              |
| P102 | After completing, three choices for the next stage: leave it free, **"Nastavljam ja"**, or hand it to a colleague. "Nastavljam ja" is recorded as taking the stage, not as a handover, and notifies nobody.                                                                                                                                 | SRS 7.4 names two options. The third saves the person who does two stages in a row a trip to "Dostupni" and a tap, and a race for their own job.                 |
| P103 | When the next stage is the approval of a prototype it becomes "Čeka vlasnika"; no choice is shown, and a request to hand it to a person is refused. Employees can neither take it nor take it over. **Until Phase 7 a job stays there**; the owner's card says "Uskoro" beside it.                                                          | BUILD_PHASES 4.3 and D14. Approving is Phase 7 (rule 3). A template with an approval stage therefore cannot be finished yet.                                     |
| P104 | The owner can complete the current stage, a free one too, with the same required note. The stage records who completed it apart from whose it was.                                                                                                                                                                                          | BUILD_PHASES 4.3: "only the assigned employee (or the owner)". The laboratory must see that the owner stepped in.                                                |
| P105 | A stage is given only to an employee whose account is in use. The owner is not offered as an assignee and cannot press "Preuzmi".                                                                                                                                                                                                           | The documents speak of employees throughout. An owner who also works at the bench would need the employee's screens: question for the owner.                     |
| P106 | Taking over is for employees and always has a reason, at most 500 characters. Three frequent reasons are a tap each ("Kolega nije na poslu.", "Dogovorili smo se.", "Posao je hitan."); they are fixed in the interface, not a list the owner edits. The start of the stage is not changed.                                                 | BUILD_PHASES 4.3; D19 (the time shows how long a stage is open). A second editable list for three sentences is not worth a screen yet.                           |
| P107 | The owner's "Dodijeli" needs no reason; "Premjesti" (to another employee, or back among the free ones) needs one. A stage put back among the free ones has no start any more.                                                                                                                                                               | SRS 7.5 asks for the reason of a reassignment. Giving out a free stage takes nothing from anybody.                                                               |
| P108 | Who had a stage is its own table, `stage_assignments`, written only by the four functions and never changed. Six kinds: taken, assigned, handed over, taken over, moved, put back. The owner reads it always, employees while the job is in production, dentists never.                                                                     | SRS 7.5: "The complete reassignment history must remain available." The job's history says what happened; this says from whom to whom and why.                   |
| P109 | Employees get names through two functions that return names and nothing else: `production_staff()` (the owner and every employee, former ones too) and `job_names()` (clinic and dentist of jobs in production). They still cannot read the accounts, the clinics or the dentists themselves.                                               | Closes the open point of P47. D1 lets an employee see clinic and dentist; the tables also hold addresses, OIB and contacts.                                      |
| P110 | "Moja aktivnost" comes from a function: the last 50 stages the person completed, with the job number, the stage, the day and their own note. An entry is text and leads nowhere.                                                                                                                                                            | D7: an employee cannot open a finished job, so the entry cannot be a link to it.                                                                                 |
| P111 | Quick phrases are a list the owner keeps under "Brze napomene": at most 120 characters, no two alike, taken out of use instead of deleted. A tapped phrase is added to the note on a line of its own. None is created by the migration.                                                                                                     | BUILD_PHASES Phase 5. The laboratory's own sentences are the useful ones: question for the owner.                                                                |
| P112 | The employee's navigation: "Moji poslovi" (home), "Dostupni", "Svi poslovi", "Profil". "Moja aktivnost" is in the column on a wide screen and a link on the home page of a phone. Notifications are the bell, as for every role.                                                                                                            | SRS 3.2 and BUILD_PHASES Phase 5 ("a way to browse all active jobs"); a phone's bar holds four items.                                                            |
| P113 | "Završi fazu" is a page of its own for an employee, not a dialog. What is typed is kept in the browser under the ids of the account and the stage, with the key of the request; removed when the stage is completed and at log-out, ignored after 7 days.                                                                                   | A note needs room on a phone, and a page survives a refresh where a dialog would close. A note holds no patient data, but it still does not outlive the session. |
| P114 | Employee screens show no start of a stage and no duration. A completed stage shows who and on which day. The assignment history and the job's history say when each entry was made, with the time of day. The owner's card keeps "Početak" and "Završetak".                                                                                 | SRS 7.3 and the "Done when": nothing may look like time tracking. A history without "when" would not meet SRS 7.5.                                               |
| P115 | The employee's area reads its data again when the app comes back to the foreground or the connection returns, at most once in five seconds. Other roles are unchanged.                                                                                                                                                                      | BUILD_PHASES Phase 5, "Watch out". The lists of jobs are what goes stale in a pocket.                                                                            |
| P116 | Each of the three lists is chosen by the database (the jobs whose current stage is mine, is free, or any), sorted as the owner's list: priority, then the nearest deadline. 200 at most, with a line saying so.                                                                                                                             | Found while building: picking a person's jobs out of the first 200 would lose a job once more than 200 are in work.                                              |
| P117 | An employee who opens a job that is no longer in production (an old notification, a saved address) reads "Ovaj posao više nije među poslovima u izradi." instead of "page not found".                                                                                                                                                       | Rule 9: a notification must not lead to a dead end.                                                                                                              |
| P118 | Notifications go to: the employee the owner gives a stage to (also when the owner completes a stage and names who is next); the colleague a stage is handed to, with the name of who handed it over; the employee a stage is taken from, by the owner or by a colleague. None for taking a free stage, and none to the owner in this phase. | SRS 15.1 lists exactly these. What the owner is told about production is SRS 15.2, with the overview in Phase 8: question for the owner.                         |
| P119 | A history entry about a stage names the stage, never the person or the note. Employees see these entries, dentists do not; "Posao je gotov." is the one a dentist sees too.                                                                                                                                                                 | D5 and D6. Who did it stands under the entry for those who may read the names.                                                                                   |
| P120 | Every text of a form is stored with one character per line break.                                                                                                                                                                                                                                                                           | Found by the tests: a browser sends two (CR and LF), so a note was longer on the server than the field had counted.                                              |
| P121 | An employee whose account is switched off keeps the stage they were working on until a colleague takes it over or the owner moves it. Such an account can do nothing with it.                                                                                                                                                               | Deactivating an account must not silently move work. The owner sees the name on the job and decides.                                                             |
| P122 | The database now refuses a stage that is "in progress" without an assignee, a waiting stage with one, and a completed stage without its time.                                                                                                                                                                                               | States the functions never produce should not be producible by a mistake in a later migration either.                                                            |
| P123 | The generated types were extended by hand again, for this migration.                                                                                                                                                                                                                                                                        | As P99: the hosted project is changed only with the owner's yes.                                                                                                 |

## Decisions made in Phase 6

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change.

| #    | Decision                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P124 | Six tables. `materials` and `material_lots` hold names, units and quantities and no money. Cost and supplier are in `lot_costs`; purchases (supplier, quantity, price, date) in `material_purchases` with their documents in `purchase_documents`. Only the owner reads those three.                                  | D2 and the permission matrix (4.8): Row Level Security hides rows, not columns, so what an employee must not read is in a table an employee cannot read.                                |
| P125 | A quantity changes only through a database function, which writes the transaction in the same step. Nobody writes a quantity directly, the owner included. `inventory_transactions` and `material_purchases` cannot be changed, deleted or emptied. The only direct writes left are "in use" and "looked at".         | BUILD_PHASES 4.5: the transactions are the source of truth and `remaining_qty` must always equal their sum.                                                                             |
| P126 | `complete_stage` got one more parameter, the list of materials. It must be given: without it the request is refused, and an empty list is the explicit "Nije korišten materijal". Thirty rows at most. The request key works as before.                                                                               | BUILD_PHASES Phase 6 ("as an explicit choice"). A form that forgets the step must not look like "nothing was used".                                                                     |
| P127 | Taking material is one conditional update per LOT, and the LOTs of a request are taken in a fixed order. A refusal carries the material, the LOT, what is left and the unit, and the person reads a sentence with them.                                                                                               | BUILD_PHASES 4.3 ("the message names that LOT") and 4.5. A fixed order means two requests using the same two LOTs cannot block each other.                                              |
| P128 | The unit of a material is one of nine: kom, g, kg, mg, ml, l, cm, m, pak. It cannot change once any quantity was recorded in it.                                                                                                                                                                                      | A free text gives "g", "gr" and "gram" for one thing. Changing a unit later would silently change the meaning of every number. Question for the owner.                                  |
| P129 | Quantities have up to three decimals, prices of a purchase two, the unit cost of a LOT four. They travel from the form to the database as text, never as a rounded number.                                                                                                                                            | A milligram of a gram; cents; the average of two prices rarely has two decimals. BUILD_PHASES: never a float for money.                                                                 |
| P130 | A purchase is entered as a **price per unit** (for 1 g, 1 ml, 1 piece), not as the total of the invoice. Whether the price includes VAT is not asked; the form says to enter all prices the same way.                                                                                                                 | A unit cost is what the cost of a job needs. VAT depends on Q8, which is open: question for the owner.                                                                                  |
| P131 | D26: the unit cost of a LOT is the average of its purchases weighted by quantity; a purchase whose receipt was reversed does not count. The cost of a job is calculated when it is opened, from the LOT's cost at that moment, so a corrected price changes what earlier jobs show.                                   | D26. A price is usually wrong because it was mistyped, and then the earlier figure was wrong too. Phase 14 (profit) may want the cost fixed at the time of use: question for the owner. |
| P132 | A LOT nobody bought (an employee entered it) gets its cost from the owner, typed in ("Upiši cijenu"), with the supplier if wanted; that is also its review. The cost of a LOT with purchases cannot be typed over.                                                                                                    | D23 leaves the cost empty; D24 needs a way to fill it. Two sources for one figure would contradict each other.                                                                          |
| P133 | An employee who enters the number of a LOT that already exists adds the quantity to it. The LOT is marked for review, its cost stays, and the employee's expiry date is used only if the LOT had none.                                                                                                                | A second package of the same LOT is the usual reason for "it is not on the list". Refusing would make the employee invent a number. Question for the owner.                             |
| P134 | What an employee adds (D23) is chosen in the row at once, and the owner gets a notification for the material and one for the LOT. "Unosi za pregled" lists them with who and when; "Pregledano" clears an entry.                                                                                                      | D23, Q5 default. The owner must be able to see each entry without hunting for it.                                                                                                       |
| P135 | D25: a LOT is good through the day on it, by the date in Zagreb. An expired LOT is not offered, and the database refuses it for the owner too. The owner allows the exception per LOT, and it stays until the owner removes it; the audit log records it.                                                             | D25. "The owner can allow an exception, which is logged." Per use would need a second dialog in the middle of "Završi fazu".                                                            |
| P136 | Stock goes below zero only when the owner says so: a tick, "Dopusti stanje ispod nule", in "Ispravi stanje" or when reversing a receipt of which part was used. The table refuses a negative quantity otherwise.                                                                                                      | BUILD_PHASES 4.5: "only the owner can go below zero, through `adjust_stock` with a reason."                                                                                             |
| P137 | "Ispravi stanje" asks for the real quantity on the shelf and a reason; the history stores the difference.                                                                                                                                                                                                             | After counting, a person knows how much there is, not by how much the record is wrong.                                                                                                  |
| P138 | "Storniraj" takes back one receipt, consumption or adjustment, once, with a reason. The original stays as it is; a reversal cannot be reversed. Reversing a receipt also lowers what was received and averages the cost again. The job's history says an entry of a stage was reversed, without material or quantity. | BUILD_PHASES Phase 6: "a reversal, not an edit". A reversal of a reversal would make the history unreadable; a wrong one is corrected with "Ispravi stanje".                            |
| P139 | "Dodaj utrošak": the owner records what a completed stage really used. The entry names the owner, and follows the same rules as an employee's (nothing below zero, no expired LOT).                                                                                                                                   | A reversal alone leaves the stage without its material. The employee cannot open a completed stage again.                                                                               |
| P140 | The minimum is per material and counts all its LOTs, expired ones too. The owner is notified once, by the use that takes the material below the minimum; the list marks it for as long as it lasts. No notification on an adjustment or a reversal, and none by the calendar.                                         | SRS 12.4. The owner makes adjustments personally. Nothing runs on a schedule yet. Question for the owner.                                                                               |
| P141 | An employee reads every material and LOT with its quantities, and the consumption of jobs in production and their own. Never receipts, adjustments, costs, purchases or documents. Dentists and the accountant read nothing of this module.                                                                           | Permission matrix 4.8. A receipt is where a purchase would be guessed from.                                                                                                             |
| P142 | In the step the materials the person used most recently come first, the rest by name; of a material, the LOT that expires first. Materials out of use and LOTs that are empty or expired are not offered.                                                                                                             | BUILD_PHASES Phase 6: "recently used materials first; LOTs with the nearest expiry first."                                                                                              |
| P143 | A purchase can carry documents: PDF or a photograph, 20 MB at most, in a second private bucket that only the owner reads. They are sent after the purchase is saved, in the three steps files use, and cannot be deleted or replaced.                                                                                 | SRS 12.5; BUILD_PHASES 4.7. An invoice is not a clinic's file and must not sit under a clinic's folder.                                                                                 |
| P144 | The cost of a job's materials is a section of the owner's job card that is closed every time it is shown; the figures are read when the owner opens it. With a LOT that has no price it shows "Poznati dio" and "Trošak nepotpun", and names the LOTs. No price on the list of materials or in a notification.        | BUILD_PHASES 3.4 and D24.                                                                                                                                                               |
| P145 | The owner's "Završi fazu" dialog has the material step, without "nije na popisu": the owner adds materials and LOTs on the stock screens.                                                                                                                                                                             | A dialog inside a dialog; and the owner's entry would need the purchase anyway.                                                                                                         |
| P146 | A material is never deleted. "Makni iz upotrebe" hides it from the step; it can be neither used nor received until it is put back.                                                                                                                                                                                    | Its history must stay readable (SRS 12.2 traceability).                                                                                                                                 |
| P147 | A category is free text with the earlier ones offered while typing. Two materials may share a name when the manufacturer differs.                                                                                                                                                                                     | SRS 12.1 names both; a second list to maintain is not worth a screen yet.                                                                                                               |
| P148 | The form refuses the same LOT in two rows and asks for one row.                                                                                                                                                                                                                                                       | Two rows of one LOT are almost always a slip, and one figure is easier to check.                                                                                                        |
| P149 | The unsent "Završi fazu" form keeps its material rows on the device with the note (the ids of material and LOT, and the quantity).                                                                                                                                                                                    | BUILD_PHASES Phase 5: an unsent form survives a refresh. No price and no patient is in it.                                                                                              |
| P150 | A material's stock history shows its last 300 entries, with a line saying so.                                                                                                                                                                                                                                         | A page must end somewhere; search and export come with reporting.                                                                                                                       |
| P151 | The generated types were extended by hand again, for this migration.                                                                                                                                                                                                                                                  | As P99 and P123: the hosted project is changed only with the owner's yes.                                                                                                               |

---

## Decisions made in Phase 7

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Why                                                                                                                                                |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| P152 | The two conversations are two tables, two database functions, two actions and two forms. Nothing takes a value that chooses the conversation.                                                                                                                                                                                                                                                                                                            | BUILD_PHASES Phase 7: "never use one box with a switch". A mistake in a shared piece would send a note to the wrong readers.                       |
| P153 | On the owner's card the conversation with the clinic is blue with the badge "Vidi doktor", the internal one amber with a lock and "Samo laboratorij". Each says in a sentence who reads it, and its button names the audience.                                                                                                                                                                                                                           | BUILD_PHASES Phase 7 and 3.4: never colour alone.                                                                                                  |
| P154 | What a person has read is kept as the number of the last message they saw, per job and conversation. It is recorded when the page is really shown, not when it is fetched ahead of a click. A person's own messages are never "new".                                                                                                                                                                                                                     | SRS 10.1 (unread marks). Next.js fetches pages before they are opened; marking then would hide messages nobody saw.                                |
| P155 | A message from the laboratory notifies the dentist of the job; colleagues in the clinic see it in "Poruke". A message from the clinic notifies the owner. An internal note notifies the owner when an employee wrote it, and the employee who has the job's current stage when somebody else wrote it. Nobody is notified of their own message.                                                                                                          | SRS 15. Telling every employee about every note would bury the notifications that matter. Question for the owner.                                  |
| P156 | A message cannot be changed or deleted, by anybody. It holds up to 4000 characters and no attachment: files go to "Datoteke" or "Interne datoteke".                                                                                                                                                                                                                                                                                                      | A conversation that can be edited afterwards proves nothing. Question for the owner.                                                               |
| P157 | Messages, internal files and corrections exist on an accepted job that is neither closed nor archived. An inquiry keeps its own questions and answers (Phase 4). Employees write and add files only while the job is in production.                                                                                                                                                                                                                      | An employee cannot read an inquiry or a finished job (permission matrix 4.8).                                                                      |
| P158 | Internal files are in a third private bucket, `internal-files`, with the same three upload steps, the kinds of file an attachment may be, and no way to delete or replace one.                                                                                                                                                                                                                                                                           | BUILD_PHASES 4.7 names the bucket. A dentist must not be able to reach it by any path.                                                             |
| P159 | Only the owner sends a prototype for approval, from the stage that waits for the owner, with an optional message the clinic reads. A job has at most one approval waiting; approval rounds are numbered per job.                                                                                                                                                                                                                                         | SRS 9.1; BUILD_PHASES Phase 7 ("owner marks a prototype ready").                                                                                   |
| P160 | Any dentist of the job's clinic can approve or ask for a correction, not only the dentist of the job. An approval cannot be withdrawn: the application asks once before recording it. The approval stage records nobody as having completed it; the approval says who approved.                                                                                                                                                                          | D4 (dentists of a clinic act for each other). Production continues at once, so taking an approval back would undo work. Question for the owner.    |
| P161 | D15: what the owner enters for a dentist goes through actions of its own and must say how the dentist said it (telefonom, e-poštom, osobno). It is recorded as the decision of the job's dentist, entered by the owner. The dentist reads "upisao laboratorij" and no name.                                                                                                                                                                              | D15 and D5. A dentist's own action sends no source, so a dentist cannot claim one.                                                                 |
| P162 | A correction can be asked for while the job is in production, in correction or done, until it is archived. The request carries a key made by the form, so the same request arriving twice is one. The first open request makes the job KOREKCIJA and pauses the active stage, which remembers what it was.                                                                                                                                               | D16, D18; BUILD_PHASES 4.3 (a request sent twice).                                                                                                 |
| P163 | While any request is open the job stays KOREKCIJA and its stage paused. Returning one request changes the plan of stages at once, but work goes on only when the last request is answered. If any request was returned the job goes back to ZAPOČETO; if all were declined, to what it was.                                                                                                                                                              | BUILD_PHASES 4.4, point 3. Work that starts while another request waits may have to be done a third time.                                          |
| P164 | "Vrati u proizvodnju" offers the job's plan: for each position its newest stage. The paused stage goes on where it stopped, with whoever had it or with the employee the owner chooses. Any other stage starts a new round: new stages from the chosen one to the end keep their positions and get "Krug 2", the unfinished old ones are marked "Zamijenjena", finished ones are left alone. A prototype stage in a new round waits for the owner again. | D17; BUILD_PHASES 4.4, point 2.                                                                                                                    |
| P165 | The owner's instruction for the employees is in a table of its own, which dentists cannot read. It is required whenever a job is returned to production.                                                                                                                                                                                                                                                                                                 | D3. Dentists read the table of requests, and Row Level Security hides rows, not columns.                                                           |
| P166 | Declining needs an explanation, which the clinic reads on the job. A finished job that is declined is GOTOVO again with the moment of completion it had.                                                                                                                                                                                                                                                                                                 | BUILD_PHASES 4.4 ("declines it with an explanation to the dentist; job returns to its previous state").                                            |
| P167 | A correction asked for while a prototype waits closes that approval as "Zatražena korekcija". If the owner declines it, the stage waits for the owner again and the prototype is sent again, as a new approval round.                                                                                                                                                                                                                                    | BUILD_PHASES 4.4, point 5.                                                                                                                         |
| P168 | A finished job returned to production loses its moment of completion and gets a new one when its last new stage is completed. The delivery record such a correction should start is left for Phase 8.                                                                                                                                                                                                                                                    | Rule 3: the table of deliveries is created in its own phase.                                                                                       |
| P169 | The dentist adds photographs and files for a correction in the ordinary "Datoteke" section, which opens for the clinic while a request waits. A file is not tied to one request, and the request dialog has no upload of its own.                                                                                                                                                                                                                        | The three-step upload needs a job to belong to; a second upload path inside a dialog would be a second thing to keep safe. Question for the owner. |
| P170 | An employee sees that a dentist asked for a correction, the paused stage ("Čeka odluku vlasnika") and the owner's instruction; never the dentist's words. In the history such an entry is signed "Ordinacija".                                                                                                                                                                                                                                           | D3, D16. An employee does not know the names of dentists' accounts.                                                                                |
| P171 | For the dentist a job whose prototype waits is "Prototip čeka vaše odobrenje" and is listed first, under "Čeka vaš odgovor"; a job in correction is "Korekcija čeka odluku laboratorija".                                                                                                                                                                                                                                                                | BUILD_PHASES Phase 4: clear status and what is expected of them.                                                                                   |
| P172 | "Poruke" is in the dentist's navigation. The bar of a phone holds four items, so "Ordinacija" is reached from "Profil" there.                                                                                                                                                                                                                                                                                                                            | SRS 3.3; the four-item rule of the bottom bar.                                                                                                     |
| P173 | The owner has no list of conversations yet: each message from a clinic arrives as a notification that opens the job.                                                                                                                                                                                                                                                                                                                                     | The owner's overview is Phase 8.                                                                                                                   |
| P174 | The generated types were extended by hand again, for this migration.                                                                                                                                                                                                                                                                                                                                                                                     | As P99, P123 and P151: the hosted project is changed only with the owner's yes.                                                                    |

---

## Decisions made in Phase 8

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                                                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P175 | "Isporučeno" is where the delivery stands, not a fifth status of the job: a delivered job is still GOTOVO.                                                                                                                                                                                                                                                                                                                    | D10: four statuses. BUILD_PHASES 4.2 writes "(delivered)" in brackets.                                                                                                                                                                                                                                                           |
| P176 | A job has one delivery record that counts. It is "Čeka završetak izrade" while the job is made and becomes "Gotovo u laboratoriju" by itself when the last stage is completed. From then on the owner moves it by hand. The method can be chosen at any time.                                                                                                                                                                 | SRS 13.1: the first two statuses describe production, the owner changes the status manually.                                                                                                                                                                                                                                     |
| P177 | The step before delivery follows the method: work the dentist collects becomes "Spremno za preuzimanje", work that is brought or sent goes "Na dostavi". The step can be skipped. Choosing a method that no longer fits the status takes the status back to "Gotovo u laboratoriju".                                                                                                                                          | "Ready for collection" by courier would tell the clinic something untrue.                                                                                                                                                                                                                                                        |
| P178 | "Označi kao isporučeno" needs a method, asks once, and records the moment, the owner and the method. No signature.                                                                                                                                                                                                                                                                                                            | SRS 13.2.                                                                                                                                                                                                                                                                                                                        |
| P179 | A delivery marked by mistake can be taken back ("Poništi isporuku", after a question). The history of the job and the audit log keep both entries.                                                                                                                                                                                                                                                                            | A wrong press must not need the database to be edited by hand. Question for the owner.                                                                                                                                                                                                                                           |
| P180 | A job goes to the archive once it is delivered, or when it was rejected or cancelled. Archiving asks nothing first, because "Vrati iz arhive" undoes it with one press. While archived, nothing on the job can be changed; everything written stays readable.                                                                                                                                                                 | SRS 13.3, 21.2; D18 (after archiving, restore first).                                                                                                                                                                                                                                                                            |
| P181 | A correction accepted after the job was finished or delivered retires the delivery record and starts a new one with the same method. The old one stays and is listed under "Ranije isporuke".                                                                                                                                                                                                                                 | BUILD_PHASES 4.4, point 4. This closes P168.                                                                                                                                                                                                                                                                                     |
| P182 | The dentist is told when the job is finished, when it is ready for collection and when it is sent; not when it is delivered. The dentist sees where the delivery stands, the day it was delivered and the method, and no name from the laboratory.                                                                                                                                                                            | SRS 15.3; D5. Someone who has just received the work needs no notification. Question for the owner.                                                                                                                                                                                                                              |
| P183 | The deadline check runs when the owner opens the application, and again when it comes back to the foreground after an hour or more. Nothing runs on a schedule.                                                                                                                                                                                                                                                               | The notices are shown inside the application only, so checking when the owner looks gives the same result. A scheduler would need the secret key in a new place (the rule says to ask first) or a database extension the local stack does not have. Question for the owner; it has to change when notices also go out by e-mail. |
| P184 | The check looks at jobs in production (ZAPOČETO, KOREKCIJA). A job is announced once when its deadline is near and once when it has passed; the database remembers what it announced. Changing the deadline forgets both, so the check starts again. The warning period is a setting on the new page "Postavke": 0 to 30 days, 2 to begin with.                                                                               | BUILD_PHASES Phase 8 "Watch out"; SRS 15.4 ("2 days by default, adjustable").                                                                                                                                                                                                                                                    |
| P185 | The dashboard has eight numbers, each a link to the list it counts: active jobs, new inquiries, overdue, deadline near, corrections waiting for a decision, waiting for delivery, unread conversations, finished this month. Under them: jobs by stage, what each employee holds, the inquiries and accounts that wait, and recent activity. Three of the numbers (corrections, delivery, conversations) are not in SRS 16.1. | SRS 16.1, 16.3. The three extra numbers are the other things that wait for the owner.                                                                                                                                                                                                                                            |
| P186 | The dashboard shows no amount of money, no patient and no text of a message. Recent activity says what happened on which job.                                                                                                                                                                                                                                                                                                 | SRS 16.2; BUILD_PHASES 3.4. The screen often stands open in the office.                                                                                                                                                                                                                                                          |
| P187 | "Active" means ZAPOČETO and KOREKCIJA. "Overdue" is a job in production whose deadline is before today; "deadline near" is one whose deadline is today or within the warning period. "Finished this month" counts by the day of completion in Zagreb and keeps counting a job after it is archived.                                                                                                                           | D12, BUILD_PHASES 3.3. A job does not stop having been finished this month when it is archived.                                                                                                                                                                                                                                  |
| P188 | The owner's list is driven by the address: the search, every filter, the order and the page are part of it, in Croatian. A list shows 50 jobs a page. The tab "Poslovi u radu" is now "Popis", next to "Statusi", "Faze", "Kalendar", "Upiti" and "Arhiva".                                                                                                                                                                   | So that a number on the dashboard can link to exactly its list (SRS 16.3), and a list can be bookmarked.                                                                                                                                                                                                                         |
| P189 | The search folds letters with a function of its own, not a database extension: "zivkovic" finds "Živković". Every word typed must be found in the job taken together (number, clinic, dentist, type of work, description, patient name, patient reference), or all in the number of one LOT used on the job. Something typed as a date finds jobs received, due or finished on that day.                                      | SRS 21.1; BUILD_PHASES Phase 8. An extension would have to be switched on in every Supabase project and is missing on the local stack.                                                                                                                                                                                           |
| P190 | A list without a search holds the active jobs: not archived, not closed, not inquiries (those have their own tab). A search looks everywhere: the archive, closed jobs and inquiries as well, each marked as what it is ("Arhivirano", "Odbijen", "UPIT"). "Finished this month" also counts archived jobs.                                                                                                                   | D10: closed jobs leave the boards and stay searchable. Someone looking for a patient should find the inquiry too.                                                                                                                                                                                                                |
| P191 | Lists, boards, the calendar and the dashboard never show a patient. The search finds a job by the patient; the name is read on the job card.                                                                                                                                                                                                                                                                                  | BUILD_PHASES 3.4: minimal patient data on lists.                                                                                                                                                                                                                                                                                 |
| P192 | Both boards are for looking only: no drag and drop. The status board shows the first 30 jobs of a column, with a link to all of them. The phase board groups by the name of the current stage without case, extra spaces and marks, and puts the columns in the order the stages usually come in a job.                                                                                                                       | BUILD_PHASES Phase 8 (each move has its own required data); D22. Marks are ignored as well, so "Zavrsna obrada" and "Završna obrada" are one column.                                                                                                                                                                             |
| P193 | The calendar shows one month of jobs by their deadline: jobs being made and finished ones, not archived or closed ones. A month grid on a wide screen, a list of days on a phone.                                                                                                                                                                                                                                             | SRS 17; D12.                                                                                                                                                                                                                                                                                                                     |
| P194 | The owner has a page "Poruke" (the conversations with clinics, newest first) and a page "Postavke". On a phone both are behind "Više".                                                                                                                                                                                                                                                                                        | P173 left the list of conversations for this phase.                                                                                                                                                                                                                                                                              |
| P195 | "Lists and search stay fast with 5,000 jobs" is proved in the database: a test generates 5,000 jobs and requires every call of every list to answer in under half a second. A page never draws more than 50 rows (boards and calendar: 500 at most).                                                                                                                                                                          | The browser tests share one database and cannot fill it; what grows with the number of jobs is the query, not the page.                                                                                                                                                                                                          |
| P196 | A clinic's own list still hides archived jobs, as since Phase 4.                                                                                                                                                                                                                                                                                                                                                              | Not decided by either document. Question for the owner.                                                                                                                                                                                                                                                                          |
| P197 | The generated types were extended by hand again, for this migration.                                                                                                                                                                                                                                                                                                                                                          | As P99, P123, P151 and P174.                                                                                                                                                                                                                                                                                                     |
| P198 | The table, the boards and the calendar use the width of a wide screen (up to 76rem); every other page keeps its column of 56rem. The table with sortable headings is shown from 1280 px; on anything narrower each job is a card with the same facts, and the order is chosen in "Filtri i redoslijed".                                                                                                                       | Nine columns (SRS 17) do not fit a column made for reading.                                                                                                                                                                                                                                                                      |

---

## Decisions made in Phase 9

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P199 | Invoices in this phase are what D27 says and no more: the owner uploads the PDF of an invoice that was issued elsewhere, with its number, clinic, date of issue, due date (optional), total and a note (optional). The application makes no invoice, knows no VAT and no payment (Phases 11 and 12).                                                                                                                                                                                                                                                                                                                                                                                   |
| P200 | An invoice is a PDF, 20 MB at most, kept in the private place for documents that exists since Phase 6. Other formats are refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P201 | An invoice is never deleted and its PDF is never replaced. The owner can correct the number, the dates, the total and the note ("Ispravi podatke"); the audit log keeps who changed what. The clinic cannot be changed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P202 | Two invoices cannot have the same number, whatever the capitals.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P203 | The accountant reads finished invoices and their PDFs, and writes nothing. The accountant's list shows the totals at once, because invoices are that role's whole application. The owner's list shows no total until "Prikaži iznose" is pressed, and hides them again on the next visit (BUILD_PHASES 3.4).                                                                                                                                                                                                                                                                                                                                                                           |
| P204 | Employees and dentists read no invoice. A dentist's access to the own clinic's invoices ("if enabled" in the matrix) is Phase 12.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P205 | An invoice keeps the clinic's name as it was when uploaded, so the accountant needs no access to the list of clinics, and a clinic renamed later does not rename old invoices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P206 | The lists of invoices are searched by number (any part of it), filtered by clinic and by date of issue, sorted with the newest first, 50 on a page. The search and the filters are in the address, so a filtered list can be bookmarked.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P207 | The installed application keeps two things on the device: the page shown without a connection and one icon. It never stores a page, a list or a file. Without a connection the application says so and offers "Pokušaj ponovno"; it does not work offline.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P208 | A new version is announced and never loaded by itself, so nobody loses a form they are filling in. The application asks which version is running when it is opened, when it comes back to the foreground and every 15 minutes.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P209 | Every profile page has a card "Aplikacija na početnom zaslonu": a button where the browser can install, otherwise the steps for an iPhone, for Android or for a computer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P210 | The icon is a placeholder drawn by a script (`npm run assets`) in the application's green. The laboratory's own mark replaces it when there is one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P211 | Next.js's own protection against mixed versions (`deploymentId`) is not switched on: it has not been tried on Vercel. The notice of P208 does not depend on it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P212 | The permission audit records four places where the database is not exactly the matrix, none of which gives more than the matrix: (1) employees and dentists read the names of all types of work, also inactive ones; (2) an employee reads the stock history of the own entries and of jobs in production, not all of it; (3) the counters of job numbers and the record of announced deadlines are closed to everybody, the owner included, and reached only through functions; (4) a function that returns figures to the owner only (the cost of a job's material, the list of jobs, the dashboard) answers anybody else with nothing or with a refusal, depending on the function. |
| P213 | The audit asks the database which tables, functions and buckets exist. A new one that is not in the audit's list fails it, so the list cannot fall behind.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P214 | The demo is made by a script through the application's own functions, never by inserting rows. All its accounts share one password, which is written in the code: a project that holds the demo must never hold real data.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P215 | "One-command demo reset" is two commands for two places: `npm run demo` on this computer (the local stack starts clean every time), `npm run demo:reset` for a hosted demo project. The second refuses a project that holds a single login whose address does not end in `@lab.test`, refuses a project other than the one the Supabase CLI is linked to, and asks a person to type the project's id.                                                                                                                                                                                                                                                                                  |
| P216 | Beyond what the phase asks, the demo has a sixth dentist who waits for approval, four materials, four invoices, messages and two files, so that every screen has something on it. The "scan" is a pyramid and the "photograph" a grey picture with the word DEMO.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P217 | The table of jobs with sortable headings starts at 1536 px (it was 1280 px, P198). On anything narrower each job is a card.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P218 | Phase 10 was started with three "Done when" items of Phase 9 open (the phone, the first-time user, the demo to the owner), on the owner's "go phase 10". Rule 1 would otherwise wait for them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P219 | The generated types were extended by hand again, for this migration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

---

## Decisions made in Phase 10

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change. P237 is the one the owner was asked about and agreed to.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P220 | The owner's second step is Supabase Auth's own: a six-digit code from an authenticator application (TOTP). No SMS, no e-mail codes.                                                                                                                                                                                                                                                                                                 |
| P221 | The rule is in the database: an owner whose session has not passed the second step has no role there and reads only their own profile. The pages send such an owner to "Potvrda u dva koraka"; the database would refuse them anyway.                                                                                                                                                                                               |
| P222 | Only the owner has a second step. The other roles are not offered one.                                                                                                                                                                                                                                                                                                                                                              |
| P223 | Until the owner has set a device up, the password alone leads to the set-up page, where a device can be added. So the owner signs in and sets it up on the day the account is created (OWNER_TODO 8).                                                                                                                                                                                                                               |
| P224 | There are no recovery codes. The owner is asked to set up a second device; if every device is lost, whoever holds the server's secret key runs `npm run owner:reset-second-step`, and the owner sets a device up again at the next sign-in (`docs/second-step-recovery.md`).                                                                                                                                                        |
| P225 | A link from a password-reset e-mail counts as one step: an owner must still type a code before setting a new password.                                                                                                                                                                                                                                                                                                              |
| P226 | The backup is made by a script of our own, outside the application: every table as text and every stored file, in one consistent snapshot, encrypted with a passphrase (AES-256-GCM). It does not use `pg_dump`, which is not available on this computer; Supabase's own daily backups (paid plan) are a second, separate copy and do not include files.                                                                            |
| P227 | Without the passphrase a backup cannot be read by anybody, the laboratory included. It must be kept in two places that are not the backup storage.                                                                                                                                                                                                                                                                                  |
| P228 | A backup is restored only into a project that is empty and has the same migrations; the script refuses anything else, so a restore can never overwrite a database in use.                                                                                                                                                                                                                                                           |
| P229 | "A backup is missing" means: the last good one is older than 26 hours (a daily run with two hours of tolerance). "Never set up" is shown as an alarm too, from the first day. The alarm is on the owner's first page; a failed run also sends the owner a notification.                                                                                                                                                             |
| P230 | The daily schedule is a GitHub Actions workflow that is switched off until the owner sets a repository variable; the copy to another provider is made with `rclone`, to whatever storage the owner chooses.                                                                                                                                                                                                                         |
| P231 | Only the owner has an export. The accountant and the dentists have none: what they may see is on their screens. (SRS 23.2 asks that an export follows the role's permissions; no export for the other roles follows them too.)                                                                                                                                                                                                      |
| P232 | Exports are made in the browser by code of our own (no library, nothing sent to another service): Excel for records, ZIP for the documentation of jobs. Limits: 20,000 rows in a sheet, 25 jobs or 1 GiB in one ZIP.                                                                                                                                                                                                                |
| P233 | An export holds the patient's data, or prices and suppliers, only when the owner ticks that. Every export is written to the audit log with its filters and counts, never with a value of the data. An exported file is no longer protected by the application; the page says so.                                                                                                                                                    |
| P234 | Retention has two categories: the patient's data of a job, and the files of a job. A period is a whole number of years, counted from the day the job was closed for good (finished, delivered or closed, whichever is latest). There is no period until the owner enters one, and then nothing expires.                                                                                                                             |
| P235 | Nothing is ever deleted by itself. A job whose period has passed is listed; the owner deletes one job at a time and types the job's number. There is no "delete all".                                                                                                                                                                                                                                                               |
| P236 | The notice before expiry is 30 days, on the owner's first page and on the retention page. It is not a notification in the bell.                                                                                                                                                                                                                                                                                                     |
| P237 | **Asked and agreed (2026-12-28):** the server's secret key is used in a third place, `lib/auth/login-limit.ts`, to count sign-in attempts of visitors who are not signed in, through two database functions that only that key may call.                                                                                                                                                                                            |
| P238 | Deleting the patient's data empties the name, the reference and the case description of the job and takes the same values out of the audit log's old entries; the entries themselves stay, and a new one says who deleted and when. The job's history gets a line.                                                                                                                                                                  |
| P239 | Deleting the files removes the bytes from Storage and hides the records from everybody; the records stay in the database without names. This is the only way a stored file can ever be removed, and only for a job whose period has passed.                                                                                                                                                                                         |
| P240 | Everything else is kept without limit: the job, its stages, the materials and LOTs used, the history, the messages, the invoices, the purchases, the audit log, the accounts. So is free text: a patient's name typed into a message or into the description of a job is not found and not deleted. How long these must be kept, and whether they may be deleted at all, is a question for the laboratory's adviser (Q7).           |
| P241 | Deleted data stay in older backups until those backups are replaced. How long backups are kept is set at the backup storage, not in the application.                                                                                                                                                                                                                                                                                |
| P242 | The Content Security Policy has no nonce and allows inline scripts, because the pages are partly prerendered and Next.js's guide names nonces as incompatible with that. It still forbids every address but the application's own and its Supabase project, `eval`, plugins, framing and forms that lead elsewhere. The experimental alternative (script hashes) is not used.                                                       |
| P243 | zod is set not to build parsers with `new Function` (`jitless`), in the browser and on the server, so that the policy of P242 is never violated and a form is checked by the same code in both places.                                                                                                                                                                                                                              |
| P244 | Error monitoring is not tied to a service: a report is one line in the server's log and, when an address is configured, a JSON POST to it. A report holds the page as a pattern, the kind of code, the error's class, its message with quoted values, e-mail addresses, ids and numbers taken out, the stack's frames, the build and the role of who saw it. Never an address with an id, a header, a cookie or who the person was. |
| P245 | Errors of the browser are reported through the application's own server, by signed-in users only, at most five per page load.                                                                                                                                                                                                                                                                                                       |
| P246 | The sign-in limit, in 15 minutes, failures only: 5 for one account from one address, 20 from one address, 50 for one account from anywhere. The same for codes of the second step, and for requests that send an e-mail (password reset, registration), where every request counts. The third limit lets somebody with many addresses keep an account from signing in for a while; that is its price.                               |
| P247 | The counter holds no e-mail address and no network address, only their hashes, for one day. Nobody reads it through the API, the owner included.                                                                                                                                                                                                                                                                                    |
| P248 | If the counter cannot be reached, sign-in goes on without it and the failure is reported: a broken limiter must not lock the laboratory out.                                                                                                                                                                                                                                                                                        |
| P249 | The visitor's address is the one the hosting platform reports. On a server without such a platform in front a visitor could choose it; the limit per account would still hold.                                                                                                                                                                                                                                                      |
| P250 | Log-out answers with a relative address, so that it works whatever name the server knows itself by.                                                                                                                                                                                                                                                                                                                                 |
| P251 | The generated types were extended by hand again, for the five migrations of this phase.                                                                                                                                                                                                                                                                                                                                             |
| P252 | Phase 11 was started with lines of Phase 10 open (the production project, the backup storage and schedule, the restore on the real Supabase, the monitoring service, the paperwork), on the owner's "go phase 11". Rule 1 would otherwise wait for them. Real patient data must still wait.                                                                                                                                         |

---

## Decisions made in Phase 11

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change. None was asked about. P261 is the one BUILD_PHASES wanted confirmed
with the accountant before it was built.

| #    | Decision                                                                                                                                                                                                                                                                                                                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P253 | Money is the owner's alone (matrix 4.8): prices, payments, costs and balances are in five tables that only the owner reads. Nobody writes them directly, the owner included; every change goes through a function that checks it and writes the history.                                                                         |
| P254 | What a job owes is never stored. It is the job's price minus what payments were assigned to it, calculated each time it is shown; "Neplaćeno", "Djelomično plaćeno" and "Plaćeno" follow from it and cannot be set by hand.                                                                                                      |
| P255 | A job takes its price from the clinic's list on the day it becomes a job (entered by the owner, or an inquiry accepted). An inquiry has no price. The price never follows the list afterwards; the job's section shows today's list price beside it when the two differ. Jobs that existed before this phase have no price.      |
| P256 | A job without a price is "not priced", never zero: it is not counted as owed, no payment can be assigned to it, and it is on the list "Poslovi bez cijene" until the owner types a price.                                                                                                                                        |
| P257 | A payment is assigned to jobs, not to invoices. SRS 18.7 says "invoices/jobs"; the invoices of Phase 9 are uploaded PDFs that are not tied to jobs. Phase 12 ties an invoice to its jobs, and a payment then reaches an invoice through them.                                                                                    |
| P258 | The form of a payment spreads the amount by itself: over the ticked jobs, in the order of the list (the earliest date of payment first, then the oldest job), the last one in part. The owner does not type an amount per job. To pay a part of one particular job, tick that job alone.                                         |
| P259 | Money above what the ticked jobs owe stays as the clinic's credit ("Pretplata"). It is the clinic's, not a job's; "Rasporedi pretplatu" puts it on jobs later and uses the oldest money first. A credit is not paid back through the application.                                                                                |
| P260 | A payment is never edited or deleted. "Storniraj" asks for a reason and writes a second row with the opposite amount; the first stays, marked, and the jobs it paid are unpaid again. A wrong amount or date is put right by reversing and entering the payment again. A reversal cannot be reversed.                            |
| P261 | **Built with the default, not confirmed (Q10):** a cash payment names the invoice issued for it elsewhere, or is marked "Račun još nije izdan" and stays on the owner's list "Gotovina bez računa" until the number is typed. BUILD_PHASES asks that the procedure is confirmed with the accountant first; nobody was asked.     |
| P262 | Two ways of paying, as in SRS 18.4: cash and bank transfer. No card and no "other".                                                                                                                                                                                                                                              |
| P263 | A job can have a date by which it should be paid; the owner types it, per job, or leaves it empty (Q11, "owner chooses"). "Dospjelo" means that the date has passed and something is owed. Nothing sets the date by itself, and nothing reminds or notifies: the warnings of SRS 18.8 are about invoices and belong to Phase 12. |
| P264 | A cancelled job keeps its price and counts as owed until the owner changes or removes the price. The application does not decide whether work that was stopped is charged.                                                                                                                                                       |
| P265 | A job's price cannot be set below what was already paid for it, and cannot be removed while something is paid. The owner reverses a payment first.                                                                                                                                                                               |
| P266 | An external cost is a description, an amount and a date on one job. It changes nothing in what the clinic owes. A wrong one is cancelled with a reason and stays visible. It is shown on the job only; Phase 14 uses it for what a job earned.                                                                                   |
| P267 | No margin, profit or cost of the laboratory is calculated or shown anywhere in this phase (Phase 14).                                                                                                                                                                                                                            |
| P268 | The clinic's financial page is the one the owner shows a dentist on the phone: it holds that clinic only, no other clinic's name, no cost and nothing of the laboratory's earnings. Dentists and the accountant have no financial screen of their own (matrix 4.8).                                                              |
| P269 | "Fakturirano" on a clinic's page is the sum of the invoices uploaded for that clinic (Phase 9). It is shown beside the jobs' value and is not compared with it: the invoices are not tied to jobs yet.                                                                                                                           |
| P270 | The history of a job says that a price was changed or a payment recorded, to the owner only and without an amount. Such entries are left out of "Nedavne aktivnosti" on the first page. Nothing about money is ever a notification.                                                                                              |
| P271 | Every financial section is closed when a page loads. It closes again by itself after 60 seconds without a touch or a key on the first page and after 5 minutes elsewhere (moving the mouse does not count), and at once when the page is left or the application goes to the background.                                         |
| P272 | Amounts are what the owner types. The application does not know whether they include VAT (as with the prices of material, P130), and everything is in euro.                                                                                                                                                                      |
| P273 | A correction after delivery changes no price (Q14, "allowed, not charged"). The owner can change the price by hand.                                                                                                                                                                                                              |
| P274 | The owner's export (Phase 10) was not extended: it holds no price of a job, no payment and no balance.                                                                                                                                                                                                                           |
| P275 | A function that reads money refuses whoever is not the owner with an error, instead of answering with nothing, so that the permission audit can tell a closed door from an empty table.                                                                                                                                          |
| P276 | The demo has price lists for its three clinics and one of each thing the financial screens show: a job paid in full, one paid in two ways, one overdue and paid in part, cash waiting for its invoice, a payment taken back, a credit of 220 € and an external cost. The seed compares the overview with these at its end.       |
| P277 | The generated types were extended by hand again, for this phase's migration.                                                                                                                                                                                                                                                     |

---

## Decisions made in Phase 12

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change. None was asked about, except P278, which is the owner's own
instruction. P282, P284 and P286 are the ones to put before the accountant.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P278 | **The owner's instruction (2026-12-28): no fiscalisation.** Nothing is sent to the tax authority or to anybody else, there is no fiscal code, no QR code and no e-invoice. The application makes a PDF; the accountant types the invoice into a program of their own. Whether that is enough by law is not decided here (known issues).                           |
| P279 | There are two kinds of invoice on one list: made here from jobs ("Izrađen u aplikaciji") and uploaded as a PDF made elsewhere ("Učitan PDF", Phase 9). An uploaded invoice is still not tied to jobs, so nothing says what it has been paid.                                                                                                                      |
| P280 | An invoice is made for one clinic, from 1 to 100 of its jobs. A job can go on it when it is finished (GOTOVO), has a price, and is on no invoice that stands. A job is on one invoice at a time. Nothing is invoiced by itself when a job is finished: the owner presses the button.                                                                              |
| P281 | The day of issue is always today; an invoice cannot be dated back or forward. The day of delivery is today unless the owner types an earlier one. The day of payment is optional, cannot be in the past, and is suggested from the settings ("Rok plaćanja (dana)").                                                                                              |
| P282 | **To confirm with the accountant:** the number comes from one counter of the laboratory, without gaps, in a shape the owner chooses from five examples (default `12/2027`; `12/1/1` is offered for laboratories that number by premises and device). Shapes with the year start again at 1 each January. A number an uploaded invoice already has is passed over. |
| P283 | An invoice keeps a copy of what it says: the laboratory's and the clinic's details as of that day, and for each job its number, work type, dentist and price. A later change of a clinic's name or of the settings changes no invoice that exists. The patient is not on an invoice and not in the data it is drawn from.                                         |
| P284 | **To confirm with the accountant:** the application calculates no VAT. The total is the sum of the jobs' prices as the owner typed them. The sentence about VAT is free text in the settings, printed at the bottom of every invoice; its wording is the accountant's.                                                                                            |
| P285 | The PDF is drawn in the owner's browser and stored like every file; it never passes through the server. An invoice whose PDF did not arrive keeps its number, is shown to the owner as "PDF nije spremljen" with "Dovrši", is hidden from the accountant until then, and is never removed.                                                                        |
| P286 | **To confirm with the accountant:** an invoice made here is never edited or deleted. The only correction is "Storniraj" with a reason: the invoice stays on every list, marked, its number is not used again, its jobs can be invoiced anew, and it cannot be undone. No separate cancellation document is made.                                                  |
| P287 | "Storniraj" also works on an uploaded invoice; until it is cancelled, an uploaded invoice can still be corrected as in Phase 9.                                                                                                                                                                                                                                   |
| P288 | While a job is on an invoice that stands, its price cannot be changed; its day of payment can. The invoice's day of payment is written to its jobs when the invoice is made.                                                                                                                                                                                      |
| P289 | What an invoice has been paid is not stored: it is what was paid for its jobs (P257). Only the owner sees it, together with the amounts, after "Prikaži iznose".                                                                                                                                                                                                  |
| P290 | "Dospjelo" is an invoice past its day of payment with something owed. The owner's first page says how many there are, never an amount, and links to a list of them. Nobody is notified and no reminder is sent to a clinic (P270).                                                                                                                                |
| P291 | The accountant reads every listed invoice, the cancelled ones included (marked, with the reason), with its amount, and nothing of payments. The accountant makes, changes and cancels nothing.                                                                                                                                                                    |
| P292 | "Preuzmi sve s popisa" takes what the list shows with its filters, at most 300 invoices, as one ZIP: each PDF named by the invoice's number, and a list for Excel with the amounts. The owner has the same button. The download is not written to the export log of Phase 10.                                                                                     |
| P293 | A clinic sees its invoices only when the owner switches that on, per clinic; it is off for every clinic. The dentists then see the number, the dates, "Stornirano" and the PDF. No amount is on their page, and nothing of payments or notes. They cannot read the table of invoices itself.                                                                      |
| P294 | The invoices a job is or was on are shown inside the job's financial section, which is closed as the card loads. The job's history says that it went on an invoice or that its invoice was cancelled, to the owner only, without a number or an amount.                                                                                                           |
| P295 | The laboratory's details for invoices are a page of their own under the settings. An invoice cannot be made until the name, the address and the OIB are entered.                                                                                                                                                                                                  |
| P296 | Three packages were added: `pdf-lib` and `@pdf-lib/fontkit` (drawing the PDF, loaded only when an invoice is made) and `pdfjs-dist` (tests only: reading a PDF back). The letters are DejaVu Sans, kept in `public/fonts` with its licence, and served to signed-in users only.                                                                                   |
| P297 | The demo has the laboratory's details, three invoices made from jobs (one for two jobs, one cancelled and made again) drawn by the application's own code, and one clinic that sees its invoices. It has no overdue invoice: an invoice cannot be dated into the past.                                                                                            |
| P298 | The local stack has one more helper for tests only, `/__lite/age-invoice`, which moves an invoice's dates into the past so that "Dospjelo" can be seen.                                                                                                                                                                                                           |
| P299 | The generated types were extended by hand again, for this phase's migration.                                                                                                                                                                                                                                                                                      |

---

## Decisions made in Phase 14

The plan was stated and building went on without a separate approval, so each of these is
the owner's to change. None was asked about, except P300, which is the owner's own
instruction. P301 and P302 are the two to answer first: both are guesses.

| #    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P300 | **"Zaposlenici" is one screen of the owner's: for each employee and month, the salary, the working time and the amount paid out, typed by hand** (the owner's instruction of 2026-12-28), with an optional note (SRS 20.1). Nothing on it is calculated from what an employee did.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P301 | **"Working time" is a number of hours in the month** (0 to 744, one decimal). Not a timetable, not a percentage of full time. A guess from the owner's sentence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P302 | **Q12 is not answered, so the application does not say whether "Plaća" is gross, net or the employer's whole cost.** The monthly result subtracts whatever is typed there. For the result to mean anything it should be what the employee costs the laboratory. "Isplaćeno" is shown and exported, and never subtracted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P303 | Every one of the values is optional, and an empty one is "not entered", never zero (D24). One record per employee and month; emptying all four fields removes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P304 | Only accounts with the role "Zaposlenik" are listed: the active ones, and somebody whose account is closed for the months they have a record in and one month after the last. **The owner's own pay, and anybody without an account, cannot be entered**, so the result does not hold them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P305 | A month that has not begun cannot be entered, and nothing before the year 2000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P306 | "Spremi" sends only the employees whose fields were touched, so two windows open on one month do not write over each other.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P307 | "Prepiši iz prošlog mjeseca" fills the empty salary and hours fields from the month before. It never copies the amount paid out and saves nothing by itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P308 | A salary record is corrected in place (it is the owner's note, not a payment); every change and removal is in the audit log with the old and the new values, which only the owner reads.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P309 | **"Fakturirano" is the invoices issued in the month that stand**: made from jobs (also one whose PDF is not stored yet: it has its number) and uploaded ones whose PDF arrived; cancelled ones are left out. By the date of issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P310 | **"Naplaćeno" is the payments received in the month, by the date of payment.** A payment that was taken back counts in no month.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P311 | **The cost of materials of a month is what was used on jobs, by the day the use was entered, at the LOT's cost.** A use that was taken back is taken out of the month of the use. Corrections of stock (waste, a count) are not a cost of any month. It is rounded per month, job and LOT, so it can differ by a cent from a job's card when one job used one LOT in two months.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P312 | The cost of materials uses the LOT's cost as it is today (one figure per LOT, the average of its purchases, D26). A later purchase of the same LOT at another price changes the months already past.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P313 | External costs count by the date of the cost; cancelled ones are left out. Salaries count in the month they are entered for, whenever they were paid.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P314 | The switch "Fakturirano" / "Naplaćeno" is inside the open section and opens on "Fakturirano". The two are never added. The Excel file holds both side by side.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P315 | The margin is the result divided by the revenue, with one decimal; a month (or a year) without revenue shows "–" (BUILD_PHASES Phase 14).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P316 | A month is marked "Nepotpuno" when a LOT used in it has no price, or when it has revenue or costs and no salary entered; the reason is written beside the mark, and the result is shown from what is known. A month in which nothing happened is not marked. The year is marked when one of its months is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P317 | Months that have not begun are not shown. The year is in the address, from 2000 to this year.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P318 | Neither page holds a figure until its section is opened; an open section closes after five minutes without a touch or when the page is left, and another month or year is another closed section (BUILD_PHASES 3.4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P319 | The Excel file of a year is made on the page of the result, not on "Izvoz podataka": two sheets (the months; what was entered for each employee). It is written to the export log as `monthly_result`, with the year and a count of rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P320 | No overhead categories (rent, electricity), no calculation of working time, nothing per employee beyond what the owner typed (SRS 20, BUILD_PHASES Phase 14). The page says that overheads are not included.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P321 | "Zaposlenici" is an item of the owner's menu (the column on a wide screen, "Više" on a phone). "Mjesečni rezultat" has no item of its own: it is reached from "Financije" and from "Zaposlenici".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P322 | Salaries are on no dashboard, in no notification and in no history entry, and are not part of the "Financije" export of "Izvoz podataka".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P323 | The monthly result reads the same tables as the rest of the application through one new function, `monthly_results`, which adds up and does not subtract; the screen and the Excel file subtract, in cents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P324 | The browser tests of this phase work in years long past (2000 to 2025), because the months of the laboratory are shared by every test and nothing entered there can be deleted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P325 | The demo has two months of invented salaries for its five employees.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P326 | The generated types were extended by hand again, for this phase's migration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P327 | Every UPDATE and DELETE in a function has a WHERE clause, also on a table of one row (`where s.singleton`). A unit test (`lib/supabase/safe-update.test.ts`) reads every migration and fails on one without.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Supabase runs API requests with pg-safeupdate and refuses such a statement; the local stack has no such extension, so the database tests cannot see it. Found when the demo was first made on the hosted project (2026-12-29).                                                                   |
| P328 | The temporary "Uloga" menu signs in with the demo password, without the secret key, and keeps the owner's second step. It is off unless `DEMO_SWITCHER=on`, needs a demo session, and offers only the fixed demo accounts. Its action is in the guard test's list of actions without a role check, with that reason. No sign-out before the sign-in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | It is no more than typing a public password on the login page, so it gives nobody a right they did not have. A sign-out first changed the cookies even when the sign-in then failed, and Next.js drew the page again without an account (seen in the browser test).                              |
| P329 | The second step is switched off by one value in the app and one database function, not by deleting it. Setting up a device is refused while it is off. The demo owner's device on the hosted project is removed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The owner asked to keep the code. A device left in place would make Supabase Auth ask for its code before a change of password, and the app no longer asks for codes. Both switches must agree: an app that does not ask while the database still demands it would leave the owner with nothing. |
| P330 | Every made invoice has a kind: R1 (an invoice) or cash (an internal record, "Interni obračun"). The switch on "Izradi račun" opens on R1. The jobs offered are the same for both: finished, priced, on no document that stands; a job is on one of them at a time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | The owner's words of 2026-12-29. "All Poslovi need to have invoice" was read as: every finished job can be put on one kind or the other, so that the analysis counts it; nothing forces the owner to do so.                                                                                      |
| P331 | An internal record is read by the owner alone: the accountant's policy, the clinic's two functions, the rule for stored documents and the month's ZIP all leave it out. It is never called "račun" on screen, and its PDF says "Ovo nije račun. Interni dokument laboratorija za evidenciju naplate u gotovini." in place of the laboratory's sentence about VAT.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The owner: "only for himself". A document that looks like an invoice and is not one must say so on its face, wherever it ends up.                                                                                                                                                                |
| P332 | Internal records have a number series of their own (`G-1/2027`, starting again each January); the invoices keep theirs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | With one series the accountant would see invoice numbers with gaps and nothing to explain them.                                                                                                                                                                                                  |
| P333 | A payment is still recorded for the clinic and shared out over jobs. "Upiši uplatu" on an invoice or a record opens that same form with the document's unpaid jobs ticked, their sum, the document's number and, for a record, "Gotovina". An internal record counts as "Fakturirano" in the monthly result.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | One way of recording money (Phase 11): a second one, tied to invoices, would have to agree with the first for ever. The owner wants the cash jobs in the analysis, so a record counts as what was charged.                                                                                       |
| P334 | A record of cash is read by the owner and by the dentists of its clinic, always; `shares_invoices` decides about invoices only. The accountant never reads one. It lost the word "interni" everywhere a person reads it. The dentist's page shows the number, the dates and the PDF, no amount on the page and nothing of payments, as for invoices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The owner's words of 2026-12-29, which replace P331's "the owner alone". A document the clinic receives cannot call itself internal to the laboratory.                                                                                                                                           |
| P335 | The dentists of a clinic see what the clinic owes: per document (amount, paid, left, day of payment) and per job that is not paid in full, with the total. It counts every priced job of the clinic that is not paid, also one still in production, as the owner's page of the same clinic does. The figures are on the dentist's page as it loads. A dentist still sees nothing of the payments themselves, and the clinic's credit (money paid in advance) is not shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The owner's words of 2026-12-29. Both sides must see the same total, so it is counted the same way. The rule of closed sections (BUILD_PHASES 3.4) protects the laboratory's finances on the owner's screen; a clinic's own debt is what the clinic is meant to read.                            |
| P336 | A document made from jobs is one patient's. Jobs are the same patient's when the patient's name is the same without regard to capitals, diacritics and outer spaces; without a name, when the clinic's reference is the same. A job with neither goes on a document alone. The patient is still not stored on the document.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | The owner: "invoice and patient is 1:1". Two spellings of one name are two patients to the application; the owner corrects the name on the job.                                                                                                                                                  |
| P337 | The jobs of a document are shown to the owner only, in a section that loads closed, with the patient's name: the owner reads patients and money anyway. The accountant's list is unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | The patient is the reason the jobs are together; a closed section follows BUILD_PHASES 3.4.                                                                                                                                                                                                      |
| P338 | A purchase order exists only for an R1 invoice made here that stands and is shown to the clinic: an uploaded invoice has no lines, a record of cash is not an invoice. One per invoice, made by any dentist of the clinic, never changed or deleted; it stays downloadable if the invoice is cancelled later.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The owner asked for it for invoices; the rest follows from what an order needs to say.                                                                                                                                                                                                           |
| P339 | The order's number is a series of the clinic's own per year (`N-1/2027`), its date is the day the first of the invoice's jobs was received (never after the invoice's date), and it lists the invoice's lines and total with a reference to the invoice. Its PDF is drawn from kept facts each time and stored nowhere.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | An order comes before an invoice. **Claude's choice: have the dentist's accountant confirm that this is what they need** (OWNER_TODO).                                                                                                                                                           |
| P340 | A clinic is shown its R1 invoices from the start; the owner can switch it off per clinic. Every clinic that was off was switched on by the migration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The owner: the invoice "needs to be … downloadable from Dentist profile". This reverses "off until the owner allows it" of Phase 12.                                                                                                                                                             |
| P341 | The server's code runs in Frankfurt (`vercel.json`, `fra1`), beside the database. Vercel's default is Washington; the owner's plan allows one region.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P342 | A page starts its reads beside its role check (`begin`, `beginAs`) and looks at them after it. The reads run with the visitor's own session, so Row Level Security gives a visitor without the role nothing. A Server Action is unchanged: it starts with its check. A test fails when a page waits for anything but its address before the check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P343 | A click is answered by a bar, a faded page and the menu's highlight, not by a loading screen per page (`loading.tsx`): React keeps a loading screen up for 300 ms at least, so every page would arrive later, and it was tried and measured so. The old page stays readable until the new one is there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P344 | The pages of a job ask for everything the card can show at once, also what an inquiry does not show (those reads come back empty). A few small reads more per page, three to four steps fewer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P345 | `begin` takes a function and waits for `io()`: nothing of a read runs while the build prepares a page. Found by the build: a read that looks at the clock (`listInvitations`) stopped it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P346 | An obračun (`statements`) is the jobs of one patient with one dentist. It has a number of its own series (`O-1/2027`), no PDF and no stored amount. It is never an invoice and is never called one on screen. The owner's words: "Obracun is fine", "it doesnt need to be pdf, it can be a number but its screen only".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P347 | A job can go on an obračun while it is in production or finished (the owner: "jobs still in production can be selected as well"), when it has a price, is not paid in full and is on no other obračun. **Claude's own:** the price is required (an obračun of a job without one would have no amount to pay), and a job already paid in full is not offered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P348 | Two jobs are one patient's when the name is the same without regard to capitals, diacritics and runs of spaces (`private.job_patient_key`, redefined). "Ivan Horvat" and "Ivan Horvath" are two patients. **Claude's own.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P349 | The owner's list of obračuni names the patient as the page loads, although every other list shows no patient: the owner looks for "the transaction with Ivan". The name is the owner's to read anyway; the amounts still come only when a row is opened. **Claude's own reading of the owner's words: confirm.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P350 | An R1 is made for a finished job only, with nothing paid yet (the owner agreed to "as long as the job has no payment recorded yet"). A job in production waits on its obračun. **The first half is Claude's own**: an invoice dated today for work not delivered would be wrong on its face.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P351 | "Zatvoren" is never stored: an obračun is closed when every job of it is on an invoice that stands or paid in full, and open again when an invoice of it is cancelled. Nobody opens or closes one by hand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P352 | Before an invoice or a payment exists the owner adds and removes jobs or cancels the whole; afterwards only a job nothing was made of can be taken off (the owner's answer 7). A cancelled obračun keeps its number; what was taken off stays in `statement_jobs` with `removed_at`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P353 | A payment recorded from an obračun is an ordinary cash payment of the clinic that names the obračun's number as its document, so it is not on the list "Gotovina bez računa". Nothing ties it to the obračun but the jobs it is shared out over.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P354 | Nothing makes a record of cash any more (the owner's answer 1: "everything starts as an Obračun, R1 is made from it, what stays on it is cash"). The kind `cash` and its screens that read stay for records made before; on the demo they were deleted with the owner's yes. "Fakturirano" of the monthly result therefore holds R1 invoices only; cash without an invoice is in "Naplaćeno". **The second sentence is a consequence the owner was not asked about.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P355 | Every job has a patient (the owner: "job ALWAYS has a patient and make that field mandatory"): the name is required by the forms and by a trigger on `job_patient_data`. A reference alone is not enough. Jobs that already exist without one are left as they are and cannot be corrected or put on an obračun until a name is typed. Only the retention functions empty a name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P358 | Five obračuni for trying out (the owner, 2026-12-30: "create 5 obracuna with 3 jobs each … give them numbers from 90 to 95"): `scripts/demo/test-statements.mjs` (`npm run demo:obracuni`, and called by `npm run local` at its start) makes O-90 to O-94 through the application's functions, as the demo owner, for the demo dentist; five numbers for five obračuni, so the owner's next one is O-95. They are NOT part of `seed.mjs`: the demo's promise (31 jobs, six obračuni), the rehearsal and the hosted demo stay as they were. The series is moved by `/__lite/statement-number?next=90` (local stack only, forward only); the script refuses an address that is not on this computer.                                                                                                                                                                                                                                                                                                                                                                                                      |
| P357 | `npm run local` runs the demo stack and the development server together, with the stack's values set in the environment (they win over `.env.local`, which stays the owner's link to the hosted project). `allowedDevOrigins` holds `127.0.0.1`. Found on 2026-12-30: the owner ran `npm run dev` against the hosted database, which has no obračun migration, under the address 127.0.0.1; the list's read failed and, with the development server's own tools refused under that name, the page stayed on "Učitavanje…" instead of showing the error. Reproduced in a copy of the project and fixed: with the setting the same failure shows "Podaci se nisu učitali".                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P359 | **A partner laboratory is no new role and no new table** (the owner agreed to "stored like a clinic that is marked as a laboratory"): `clinics.kind` is `clinic` or `laboratory`, its people are rows of `dentists` with the role `dentist`, and every rule of a clinic holds for it unchanged. **Claude's own, not asked:** the addresses stay under `/doktor` (the address bar says "doktor" to a laboratory's person), and the titles of the browser's tab are the dentist's ("Ordinacija"), because a page's title is fixed when the site is built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P360 | The words of a partner laboratory are the texts under `partner` in `messages/hr.json`, read with `tk(kind, key)` (`lib/i18n`): the laboratory's text when there is one, the ordinary one otherwise. A unit test holds every `partner.*` text to an ordinary key with the same placeholders and to no word of a clinic or a doctor. The kind chooses words and whether a form asks for a patient; it is never a right: the database decides.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P361 | A laboratory's job needs no patient (the owner: "optional but it will be extremely rare that they insert patient"): `private.require_patient` lets it through, a clinic's job still needs one, and a laboratory turned back into a clinic needs one again at the next change. **Claude's reading, proposed with the question and not contradicted:** all jobs of a laboratory count as one "patient" for an obračun (`private.job_patient_key` gives `lab`), so any jobs of ONE contact person go together; the rule of one dentist per obračun stays. The owner's list of obračuni shows "Partnerski laboratorij" where a patient's name would be.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P362 | The demo's visitor is an owner that can change nothing, and the refusing is in one place: `profiles.view_only`, and `public.before_request()`, which the Data API runs before every request (`alter role authenticator set pgrst.db_pre_request`, as Supabase's "Securing your API" describes) and which makes such an account's request read-only. Postgres then refuses every change (code `25006`, shown as "Ovo je demo: ovdje se ništa ne može mijenjati."). The account is made by the server's key alone (`make_demo_viewer`, the demo seed) from a login that was just made; nobody can mark an account, and no account in use can become one.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P363 | The Data API is not the only door, so three more things hold the visitor: restrictive policies on `storage.objects` (no upload, change or delete, in every bucket), a trigger on `auth.users` that keeps the shared login's password and address, and the role menu, which is neither shown to nor works for it. **Not covered:** the visitor can ask Supabase Auth for a second-step device. With the second step switched off that changes nothing; **before the second step is switched on again, the visitor must be dealt with** (it is an owner, and an owner without the second step has no role then).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P364 | `/demo` signs in on a press of its button, never by being opened (a browser loads pages ahead of a click). The action (`enterDemoAction`) is one a signed-out visitor may call: it takes nothing from the caller, works only where `DEMO_VIEWER` is `on`, uses the demo's public password, and closes the session again unless the profile is view-only AND `request_is_read_only()` says so for that very session. It needs no secret key. **Where the demo is the same site** (`DEMO_URL=/demo`: the local demo and the hosted demo project) entering it signs the partner's own account out on that device, and the page says so; **where it is another site** (a full address) it opens in a new tab and the partner's session stays.                                                                                                                                                                                                                                                                                                                                                               |
| P365 | The visitor is nobody of the laboratory: it is not on the owner's "Korisnici", not among the people a stage can be given to (`production_staff`), and not counted by the demo's promise. It does receive the owner's notifications (the bell shows a count it cannot clear): `notify_owners` was left as it is. On a site with `DEMO_VIEWER` on, everybody who opens `/demo` reads everything in that database: it is for a database of invented data only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P366 | `LITE_PORT` moves the local stack of the browser tests (with `PORT` for the application): `PORT=3100 LITE_PORT=54521 npx playwright test` runs beside an `npm run local` that holds 3000 and 54421, instead of reusing its servers and writing into its demo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P367 | Invoices are e-mailed by the server through Resend's API (`lib/email/send.ts`, the owner: "we will connect resend later"). Until `RESEND_API_KEY` and `EMAIL_FROM` both exist the feature is hidden and nothing of it is read. **The PDFs pass through the server on their way out**, the one exception to BUILD_PHASES 4.7 (a browser cannot send e-mail): the action reads each with the owner's own session through a 60-second link, so the secret key has no new user. The sender logs a status code only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P368 | A message is recorded before it is sent and marked afterwards (`start_invoice_email`, then `finish_invoice_email` or `fail_invoice_email`), so one that left is never missing from the record. The form's key makes two presses one message, and is passed to Resend as its `Idempotency-Key`. A failed message keeps its key and its row, so the form takes a new key after every answer that is not a success. If the message left and marking it failed, the owner is told "Poruka je poslana, ali to nije zabilježeno … Ne šaljite je ponovno." A message left `pending` by a server that stopped stays so and is not shown as sent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P369 | What can be sent (the owner: "only r1 invoices"): an R1 with its PDF stored. **Claude's additions:** not a cancelled invoice; 1 to 20 invoices and 25 MB of PDFs in one message (Resend takes 40 MB after encoding); ONE address per message (no copy, no list), checked by the form and by the database (`private.email_shape_ok`), so nothing typed can add a second recipient or a header.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P370 | The text of the message is fixed and holds the invoices' numbers, the owner's note and the laboratory's name as on its invoices (`invoice_settings.issuer_name`), nothing else: no amount, job or patient. An answer to the e-mail goes to the sender's address (`EMAIL_FROM`); no separate reply address was asked for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P371 | Saved addresses (the owner: "add button that lets you add email so its quick autofil … similar to add brza napomena"): "Spremi adresu" in the form keeps the typed address, "Ukloni" takes one off, 50 at most, kept in small letters. An address is never proposed from a clinic's or a dentist's data ("no suggestions").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P372 | The record is the owner's alone: beside each invoice the last sending and how many before, from `invoice_email_history()` (sent ones only; failed tries are in the table and the audit log, not on screen). The accountant, who reads invoices, reads nothing of it. The tables are append-only, so **an address a message went to stays in the record for good**; if a recipient ever asks for it to be removed, that needs a function like the retention ones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P373 | The local stack stands in for Resend (`/__lite/resend/emails`, read back at `/__lite/sent-emails`): the same request, the same key rule, nothing sent, attachments kept as name and size only. `npm run local` and the browser tests point `RESEND_API_URL` at it. In production that variable is not set and the address is Resend's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P374 | A logo is a PNG ("add png"), one kind of picture and no other. **Claude's reading of "settings for narudzbenice":** a purchase order is the clinic's document (the clinic is at its top), so its logo is the clinic's own, put in place by a dentist of the clinic on "Ordinacija", where the orders are made; the owner's "Podaci za račun" holds the laboratory's logo, for invoices. There is no separate settings page for dentists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P375 | One table, `logos`, for both kinds, and four functions that take whose logo it is from the account (the owner: the laboratory's; a dentist: the own clinic's), never from a parameter. The picture is in a fourth private bucket in the three steps of every file. One logo at a time per owner of a logo; a new one takes the old one's place, the old picture stays stored (nothing stored is ever deleted through the API). Two windows that change a logo at the same moment wait for each other (`private.lock_logo`): found by the browser tests, where desktop and phone did exactly that.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P376 | The browser makes the chosen picture ready (`features/logos/prepare.ts`): it must begin as a PNG whatever it is called, is drawn no larger than 600 × 240 pixels and written out again as a plain PNG. So a 5 MB file from a design program becomes a small picture the PDF code can always read, and an invoice's PDF does not grow by megabytes (which matters for e-mailed invoices: 25 MB a message). The server never sees the bytes and cannot check them: a logo that cannot be read when a document is drawn is left out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P377 | A logo is how a document looks, not what it says: nothing of it is copied onto an invoice or an order. An invoice's PDF is stored once and keeps the logo of its day (so the rule that a made invoice is never changed holds); a purchase order is drawn at every download with the clinic's logo of that moment, also orders made before there was a logo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P378 | The laboratory's logo is drawn on invoices only. It is NOT on the purchase orders (those carry the clinic's), not in the e-mail's text, not in the application's header and not on the Excel exports: none of that was asked for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P379 | The "Uloga" menu is removed whole, not hidden: the owner asked for it "to be deleted when we finish", and an action that signs a browser in to another account has no place beside real users. The local demo loses it too; the other roles are reached by logging out and in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P380 | **The demo's visitor is not asked for a second step** (Claude's choice, described to the owner in the question "Hide it, keep the code": "Its read-only visitor would sign in without a second step, since it can change nothing"). It is one shared login, so nobody could hold its device. The exception is in one place on each side: `or p.view_only` in `private.active_role()` and `hasSecondStep` in `lib/auth/routes.ts`; the pages and actions of devices are closed to that account. What it leaves open: somebody with the visitor's session could add a device to the shared account through the Auth API directly (not through the application). That locks nobody out, because the account is never asked for a code.                                                                                                                                                                                                                                                                                                                                                                     |
| P381 | Switching the second step on changes nothing for an owner account that already exists: at the next sign-in it is sent to "Potvrda u dva koraka" and sets its first device up there. On the hosted demo that means: whoever signs in first as `vlasnik@lab.test` holds the demo owner's device (the password of that account is in the repository); `npm run owner:reset-second-step` takes the devices off again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P382 | **A clinic is to be an organisation of its own, connected to several laboratories, with one account that sees its jobs at all of them** (the owner, 2026-12-31). Nothing of it is built: it is the heart of step 3, whose design is put to the owner first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P383 | **`/` is the public website and `/ulaz` is where a signed-in person is sent on.** The website reads no session, so it is prepared once at build time and sets no cookie. The installed application starts at `/ulaz` (its manifest's `start_url`), because an installed application has no use for the website.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P384 | **Registration is closed on screen only by removing it; the database's rule is kept.** A login that somebody makes at the Auth service directly is still a pending dentist with no rights, whom an owner or the administrator approves or rejects. The pages "Čeka odobrenje" and the approving stay for that case. Switching sign-ups off in Supabase closes the door itself, and is the owner's to do (the invitation makes its login with the server's key, which that switch does not stop; to be checked once on the hosted project).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P385 | **The system administrator is a fifth value of `user_role`, in the same `profiles`**, not a table or a login system of its own: every policy and function already refuses a role it does not name, so the administrator reads nothing it was not given. It was given four tables to read (`profiles`, `clinics`, `dentists`, `invitations`), one to add to (`clinics`), and the six account functions. Several administrators are allowed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P386 | **Only the administrator invites an owner or deactivates one; nobody is invited as an administrator.** The table refuses an invitation for the role `admin`; `create_invitation` refuses an owner who asks for an owner. An owner does not read administrators' accounts or owner-invitations, and cannot renew, revoke or replace one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P387 | **An owner invited today is a second owner of the one laboratory there is**, until laboratories are separated (step 3). The invitation dialog says so when "Vlasnik" is chosen (`invitations.ownerHint`); take that sentence out when step 3 is done.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P388 | **The administrator's address and password are not in the repository.** The owner wrote both in the conversation; the address is a person's and belongs nowhere in code, and the password was not used: `npm run setup:admin` asks for one at the owner's keyboard, and the owner was told to choose a new one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P389 | **The invented administrator `admin@lab.test` exists on the local stack and in the browser tests only** (`DEMO_ADMIN`; `seedDemoAccounts` makes it where `sysAdmin` is passed). The seed of a hosted demo never makes it: an administrator with a password that is in the repository would be a way into every account.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P390 | **The administrator has the bell**: accepting an invitation notifies whoever made it, so the administrator is told that an owner got in. It gets no other notification. Found by the browser test, which first expected the administrator to read none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P391 | The website was designed by hand: no design plugin was found in the session or on disk. Its direction: one column of 72rem with hairlines, section titles on the left third, one accent colour, one dark block at the end, an example job in place of a screenshot, no picture, gradient or testimonial. Every sentence is about something that exists; it says nothing of several laboratories, of backups or of prices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P393 | **The website's second design (2026-12-31) follows the three skills the owner installed**, and where they disagree the owner's sentence wins ("advantages within 5s"). From the taste skill: the direction its script dealt ("showcase": one exhibit in a window on a flat colour, name and action outside it), Figtree, no serif, no numbered steps, no label above a heading, examples labelled as examples. From Impeccable: the written guidance only (its launcher downloads and runs a program of its own, which was not run in a folder that holds the project's keys): the opening states the offer, shows an action and proves something only this product can (who reads what), tinted neutrals, contrast checked. From Emil Kowalski's: one moment of motion (the job opens in the wall, 800 ms, strong ease-out, a plain fade under reduced motion), press feedback on buttons, transitions with named properties, nothing animated that is used often. On a phone the words and the four advantages come before the example, against the taste skill's order, because of the five seconds. |
| P394 | The examples on the website say what the database allows, so they are kept in step with it: `READS` in `role-views.tsx` is matrix 4.8 for one job (an employee reads the clinic's name through `job_names` but no patient and no money; a doctor reads nobody of the laboratory and no material; the accountant reads the invoice with the clinic's name on it). The role example names an invented patient ("Ana Primjer"): what an employee does not read cannot be shown without one. The opening's example still names none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P395 | ESLint and Prettier leave the assistant's folders alone (`.agents`, `.claude`, `.codex`, `.github/skills`, `.github/agents`, `.github/hooks`, `.impeccable`, `.taste-skill`): the owner installed design skills there on 2026-12-31 and `npm run check` failed on their scripts. They are not committed by the assistant: whether they belong in the repository is the owner's choice.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P392 | The guard test accepts a first line that keeps the checked account (`const user = await requireAnyRole(…)`): `createInvitationAction` needs to know which of the two roles is asking, to choose the form's rule. The check itself must still be the whole first statement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P396 | **Laboratories are separated by a column, triggers and a restrictive policy** (`20270123100000`), not by a role that owns the functions and stands under Row Level Security. A read-only look at the hosted project (2026-12-31) showed why: every function belongs to `postgres`, which skips Row Level Security there, and `postgres` cannot hand the `auth` schema on to a new role. A trigger runs inside every function, whoever owns it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P397 | **A link between two rows of a laboratory's work is watched by a trigger (`laboratory_wall_links`), not by a second foreign key** `(job_id, laboratory_id)`. The Data API reads every foreign key as a way to join two tables: two keys between the same two tables make every such join ambiguous, and a key of two columns would turn its one-to-one joins into lists. The trigger is as strict, because a row never changes its laboratory (`laboratory_fixed`). Only the link to `laboratory_clinics` is a foreign key: nothing joined those two tables before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P398 | **Nothing names a laboratory**: no function has a parameter for it and no page sends it. The column's default is the writer's own laboratory (which is also why the generated types leave it optional, so `insert({ name })` of a work type stays as it is), and a row that hangs on another takes that row's laboratory whatever it was sent with.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P399 | **While there is exactly one laboratory, whatever names none belongs to it**; with two, such a write is refused. This keeps today's behaviour without a line of the application changing, and makes the missing pieces fail loudly instead of guessing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P400 | **What a migration fills in is not in the audit log** (the laboratory of every account, clinic, logo and invitation): the log says who did what, and nobody did that. The audit triggers of the two new tables are made after their first rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P401 | An entry of the audit log about a shared thing (an account, a clinic) made by nobody of a laboratory has no laboratory. With one laboratory its owner reads it as before; with two, nobody would. Whether the administrator reads such entries is a question for part 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P403 | **Functions read through views, one per table, in the schema `private`** (`20270124100000`), instead of a condition written into each of 170 functions. One rule in one place, the same for a function written next year; and the change in a function is one word, which a script can make and a test can check (`390`: no function that runs with its owner's rights names a laboratory's table after `from`, `join`, `update` or `using`, except the twelve named there). The audit's rule "there is no view" is about the schema `public`, where a view would read past Row Level Security for whoever asks; these are in `private`, which the Data API does not serve, nobody has a right to them, and they only take rows away.                                                                                                                                                                                                                                                                                                                                                                   |
| P404 | **The migration of part 2 is generated**: each function is `pg_get_functiondef` of the database built from the migrations before it, asked with an empty search path (so every type is written with its schema), with the references moved. It is long (7,500 lines) and holds nothing new but the head and the tail; the alternative was to retype 170 functions by hand, with every chance of dropping a line. `CREATE OR REPLACE` keeps each function's grants.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P405 | **Through a view, a dentist reaches the laboratories the clinic works with or ever did**, and somebody with a sign-in and neither a laboratory nor a clinic reaches nothing. The first keeps a clinic's old jobs readable after it parts from a laboratory (as Row Level Security already does, by the clinic); the second means an account that is nobody's cannot be handed a row by a function that forgot its own check. Only work with nobody signed in (the server's key, the Auth service's triggers, a migration) sees every row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P406 | **A function that runs with its caller's rights is left as it was** (`external_conversations`, `invoice_clinics`; the server's `get_invitation` and `redeem_invitation`): it reads under Row Level Security, where the wall of part 1 stands, and its caller has no right to a view. Found when the first version of the generated migration moved them too and `external_conversations` answered "permission denied".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P407 | **Separation is tested as non-interference**, not as a list of things to try: a call's answer to laboratory B, and what it writes to the shared tables, must be the same whether laboratory A's data exist or not. Every function is covered without anybody writing a test for it, a new function included, and what is found is a function's name with both answers. An id that a call makes is new every time and is compared as "a new id". A write refused at the wall is allowed to differ: it says only that the row is not the caller's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P408 | The audit's list of what still differs holds two functions and is part of the test: taking a line off is how part 3 will show that it is done. It is never added to. (Part 3: the list is gone; the assertion expects no function at all.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P402 | **The types were generated, not typed**: `supabase gen types typescript --remote=<address of the throwaway local database>` works without Docker. Its output differs from the hosted one in places that have nothing to do with a migration, so the types were generated before and after the migration and only the difference (611 added lines, none removed) was applied to the committed file. After the migration is applied to the hosted project, `npm run db:types:remote` should give the same file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P409 | **A series of numbers names its laboratory in a column** (`counters.laboratory_id`), not in its key (`job_<laboratory>`): the rule "a series is one laboratory's" is then a constraint the database keeps, and the functions that make a key from a year stay as they were. The column is empty for the one kind of series that is a clinic's (purchase orders), and a check ties the two together. `private.next_counter` takes the laboratory as an argument from the function that calls it, since the caller of `submit_inquiry` is a dentist, who has none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P410 | **A dentist's inquiry takes its laboratory from its work type.** The form already sends a work type and nothing else that could say where the inquiry goes; a work type is one laboratory's; so no parameter names a laboratory (the rule of part 1 stands) and the application did not change. The work type must be of a laboratory the clinic works with TODAY: a clinic that parted is refused in the function's own words (`work_type_not_found`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P411 | **A setting that is not there has the value every laboratory starts with**, so a new laboratory needs no rows in `settings`, and somebody of no laboratory gets that value too. Chosen over "the setting of the laboratory in question" for the two settings a dentist's and the administrator's functions read, because no screen changes them; written down in CLAUDE.md as a condition, not as a rule.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P412 | **What a laboratory starts with is made by a trigger on `laboratories`**, not by the function that will make a laboratory: whatever road ever adds a row (part 4's function, a migration, a restore) leaves a laboratory that can number a job and enter its invoice details. The restore loads with triggers off and brings the rows themselves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P413 | **A laboratory is made together with the invitation of its first owner**, by one function in one transaction. Chosen over "make it, then invite": a laboratory nobody can enter would be a row only the administrator sees, and an invitation that is refused (the address has an account) would leave one behind.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P414 | **The administrator's invitation names the laboratory in a parameter of `create_invitation`**, the one function parameter that names a laboratory besides `rename_laboratory`. Chosen over a second function for the administrator: the six account functions are shared with the owner and the dialog is one. The parameter is refused from anybody but the administrator, and for a dentist, so nothing an owner or a dentist sends can say whose a row is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P415 | **A login nobody invited belongs to no laboratory and is the administrators' to decide.** Owners are told and can decide only while there is one laboratory. Letting every laboratory's owner read it would show one laboratory's applicant to all the others.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P416 | **The administrator gets no switch that connects a clinic to a laboratory.** The owner's answer 1 makes connecting the two sides' own act, by code (part 5). Until then, with several laboratories, a clinic the administrator adds works with none, and the list says "Bez laboratorija" and why.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P417 | **The local stack and the browser tests start with a second, empty laboratory**, made through `create_laboratory` by the invented administrator. Every test then runs in the world of many laboratories, and what works only with one fails at once: it found the export's trace and the tests' own clinic helper on its first run. Never made on a hosted project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P418 | **A laboratory's name is taken once, whatever its capitals and the spaces around it** (an index on the folded name): the administrator, and later a clinic that works with several, tell laboratories apart by name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P419 | **The entries of the audit log that `record_export` wrote without a laboratory are given the exporter's laboratory by the migration**, with the log's guard off for that one statement. The alternative (leave them) would hide them from every owner the day a second laboratory is made. What an entry says is not touched.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P420 | **A clinic is kept by the laboratory that added it by hand, or stands on its own** (`clinics.independent_since`): from its first connection by code, or from the start when the administrator adds it among several laboratories. Chosen over "a clinic is its laboratories' in common": an account of a clinic reads its jobs at every laboratory (the owner's answer 4), so a laboratory that could add an account to a shared clinic would choose who reads the others' work with it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P421 | **Whether a clinic is kept is a fact of its own row, never a count of its laboratories.** A rule that looked at other laboratories' connections makes one laboratory's answers depend on another's rows; section E found the first design doing that. A kept clinic has one laboratory always: a second connection frees it by a trigger.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P422 | **In a clinic that stands on its own only the administrator gives or closes accounts**, and the open invitations a laboratory made into it are revoked when it becomes independent. Open: should its doctors invite colleagues themselves (OWNER_TODO).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P423 | **A clinic's details are its own once somebody of it has an account** (`update_my_clinic`); the keeping laboratory's until then. The kind and whether the clinic is in use stay the keeping laboratory's: what a clinic is to a laboratory is the laboratory's to say.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P424 | **The code is eight characters out of 32, not six digits** (the owner's example of 2026-12-30). A million six-digit codes can be tried by a program; eight of 32 are a million million, and an account gets five wrong tries an hour. No 0, O, 1 or I. Shown in two halves, accepted however it is typed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P425 | **Typing a code connects at once; the other side confirms nothing and is told** (the owner's answer 1). So a code is given only to somebody one wants to work with, and "Zamijeni kod" takes it back from everybody who has not used it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P426 | **A code that does not exist is an answer, not an error**, and nothing says whose a code is before it connects. The table of codes has no right and no policy for anybody.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P427 | **Whether a clinic sees a laboratory's invoices is the pair's** (`laboratory_clinics.shares_invoices`); `clinics.shares_invoices` is gone. One switch for all a clinic's laboratories would have let one laboratory decide about another's invoices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P428 | **Parting ends what is new and keeps what is there**: no new job or inquiry; old jobs stay readable, payable and invoiceable, and the clinic keeps reading the laboratory's name on them. One row per pair: coming back reopens it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P429 | **A laboratory does not part with a clinic nobody signs in to**: only the clinic's own people read its code, so it could never be reconnected. Such a clinic is deactivated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P430 | **A clinic's job page always names its laboratory; its lists do when the clinic has or had more than one.** Each laboratory numbers by itself, so a number alone no longer says which job. Decided by the clinic's number of laboratories, not by what happens to be on the list.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P431 | **"Novi upit" asks for the laboratory only to narrow the work types; nothing sends a laboratory.** The inquiry goes to the laboratory of its work type (part 3), and `update_inquiry` refuses a work type of another laboratory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P432 | **`replace_connection_code` returns nothing**: the audit compares every function's answer in two worlds, and a random code would never be the same. The page reads the code with `my_connection_code`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P433 | **Merging a laboratory's hand-made record with a clinic's own account is not built.** A doctor invited by the laboratory is in the same record, so the usual road needs no merge. Moving jobs from one clinic record to another touches invoices that keep the clinic's details as of their day; it waits for the owner's word.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P434 | **The administrator gets nothing new in part 5.** Connecting is the two sides' own act.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P435 | **A door of Storage asks two things: that the pending upload names the caller, and that the record is one the caller could hold.** For a table of a laboratory's work the view answers the second; `can_upload_logo` asks it itself, because a logo is a shared table (step 4). Changed in a migration of its own, though nothing reached it: the audit writes by hand the record no function writes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P436 | **The proof of separation has a part that goes through the application** (`separation.spec.ts`), not only through the database: PostgREST and the Storage stand-in sit between a script and the policies, and the screens between a person and the queries.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P437 | **The fallbacks of "the one laboratory" stay** after being read again in step 4: each refuses or belongs to nobody once there are two. Replacing them would change what the hosted demo (one laboratory) does today for no gain.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P438 | **Step 5 needed no code: the demo becomes laboratory one by part 1's migration.** It was rehearsed on the hosted project's state rebuilt here (the tree that is on GitHub, its migrations, its demo), not only on the audit's fixture: what is asked of the migrations is that every person reads after them what they read before, table by table.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P439 | **The local stack's first laboratory carries the demo's name**, given by the invented administrator through `rename_laboratory`. Not by a new function for the server: only the administrator names a laboratory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P440 | **Nothing merges a laboratory's hand-made record of a clinic with the clinic's own account** (the owner, 2026-12-31: "remove merging dentists"). The hand-made record stays the laboratory's own, with the jobs it has.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P441 | **Every account of a doctor comes from the administrator** (the owner, 2026-12-31: "dentists need to create their profiles… they can reach out and i can create profile for them and they can connect via code"; in the dialog: "Only I create them"). A laboratory's owner no longer invites a doctor, and a clinic's doctors do not invite colleagues. It replaces, for doctors, the earlier "Owner keeps it, admin too", which stays for a laboratory's employees and accountant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P442 | An owner's invitation of a doctor is refused with a code of its own, `dentist_account_by_admin`, not with `role_not_allowed`: its sentence says who gives the account and where the doctor asks, which is what an owner with an old page open needs to read.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P443 | **An invitation of a doctor that an owner made before is left as it is** (valid until it expires, seven days, or the owner revokes it); the owner gets no new link for it. My choice: revoking them in the migration would break links that were already sent to people, for a rule that says who makes new ones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P444 | **Only inviting moved to the administrator.** A laboratory still writes a clinic's doctors down, deactivates the people of a clinic it keeps and revokes invitations it reads, and an owner still approves a login nobody invited while there is one laboratory. My reading of "i can create profile for them": it is about who creates a doctor's profile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P445 | With several laboratories an owner does not read the administrator's invitation of a doctor into a clinic the laboratory keeps (an invitation that names no laboratory is the administrator's). Left so; the owner sees the doctor's account on the clinic's page once the invitation is accepted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P446 | **The demo's doctors**: invited by the invented administrator where there is one; on a hosted demo (one laboratory, no administrator) made as a login that waits and that the owner approves, marked (`onboarding`) so that no owner is told it waits. Tried on a stack of its own, since no test runs without the administrator.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P447 | The website's last section names clinics too ("račun vašeg laboratorija ili vaše ordinacije"): the owner sends doctors to that page, and the sentence is true of what the administrator does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P449 | **An R1 is made for a job in production too** (the owner, 2027-01-01: "allow R1 for jobs in production"). It replaces the first half of P350. A job with a part paid still gets none, and the day of delivery on an invoice is still not in the future: for work not delivered yet that is a question in `OWNER_TODO.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P448 | ~~The administrator still adds a clinic and invites its doctor in two steps.~~ One form since 2027-01-01 (P450).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P450 | **The administrator opens a clinic, or a partner laboratory, together with the invitation of its first person** (the owner, 2027-01-01), as a laboratory is opened: `create_clinic`. A further doctor, and a doctor into a clinic a laboratory keeps, is still invited on "Korisnici".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P451 | **An invitation is e-mailed where e-mail is switched on**, every kind of it, with a fixed text that names nobody; the link is still shown once to whoever invites. Claude's choice: the link's address comes from the server's settings (`SITE_URL`, Vercel's production domain) before the request's own, and a message that fails is said, not retried.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P452 | ~~The free tier is not built.~~ Step 1 is built (P453 to P456); steps 2 and 3 wait.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P453 | **A partner laboratory that receives work is a laboratory on the free tier** (`laboratories.tier`), opened and unlocked by the administrator alone; unlocking keeps its jobs and its owner and has no way back (the owner, 2027-01-01: "jobs stay and person becomes owner"; the one-way rule is Claude's).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P454 | **A free laboratory has no employees, stages, templates, materials, price list, payments, obračuni, invoices or salaries**, refused by the database (`tier_wall`). Its job has one step underneath and four statuses on screen, none of them stored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P455 | **A price is typed on every job of a free laboratory**, and **it records no payment** (the owner: "dont give them ability to upisi uplatu"). The clinic reads the price on the job; nothing of a free laboratory is counted as debt (Claude's consequence: without payments it would be owed for ever).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P456 | **The owner of a free laboratory has the full menu with locked items** (the owner: "add same sidebar as paying laboratory but put a lock symbol on it so they cannot press that button"): an exception to rule 9. A locked page's address leads to "Puni paket".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P457 | **The people of a clinic sign in in two steps** (the owner, 2027-01-01): a dentist has no role, no clinic and no dentist record in the database before the second step; the employee and the accountant keep the password alone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P458 | **A doctor's lost device is reset by the system administrator** with the command that resets an owner's; no laboratory can. A button for it would put the server's key in a fourth place: the owner's to decide.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P459 | **The clinic's invoices are a page of their own, "Računi"**; the debt and the obračuni stay on "Ordinacija". The order button is on the invoices that can have an order (made in the application, standing), as before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P460 | **A doctor's list of jobs names the laboratory and the patient** on the first line of each row; the owner's lists still name no patient.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P356 | "Novi obračun" needs no details of the laboratory; "Izradi R1" does (`invoice_settings_missing`). The old address `/vlasnik/racuni/izradi` is kept for "Novi obračun".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Known issues and risks

- **Nobody has said what "Plaća" is (Q12), nor what "working time" means.** The monthly
  result subtracts whatever the owner types into "Plaća" (P302), and "Radno vrijeme" is
  taken to be hours in a month (P301). Both come from one sentence of the owner's and
  are in `OWNER_TODO.md` as questions.
- **The monthly result is better than the truth.** Overheads are left out on purpose
  (SRS 20), and so is everybody who has no employee account, the owner included (P304).
  The page says the first; only these notes say the second.
- **A past month's cost of materials can change.** A LOT has one cost, the average of
  its purchases (D26); buying more of the same LOT at another price, or entering the
  price of a LOT later, changes every month that used it (P312). No month is ever
  "closed".
- **The months are counted as the application sees them, not as the accountant books
  them**: materials when used rather than when bought, salaries in the month they are
  entered for, revenue by the date of the invoice or of the payment. The page lists
  this; it is an estimate and says so.
- **Phase 13 is not built.** Phase 14 was built before it because the owner said the
  declaration's template would come later. BUILD_PHASES asks for the phases in order;
  this order is the owner's.
- **An invoice made here is very likely not a valid invoice by itself.** BUILD_PHASES
  (Phase 12) says so about any PDF made by this application, because of the Croatian
  rules on fiscalisation and e-invoices; the owner decided that nothing is fiscalised
  (P278). Nothing here was checked by an accountant or a lawyer. Until the accountant
  confirms the procedure in writing, "Izradi račun" is for the demo.
- **No VAT is calculated** (P284), and an invoice shows one total. Whether that is right
  depends on whether the laboratory is in the VAT system (Q8, not answered).
- **The number series always starts at 1** (P282). A laboratory that has already issued
  invoices this year elsewhere needs a starting number, which cannot be entered yet.
- **A cancelled invoice has no cancellation document** (P286): it is marked, with the
  reason, and that is all.
- **An invoice cannot be dated back** (P281), and an uploaded invoice is still not tied
  to jobs (P279): what it has been paid is not known.
- **The download of a month is limited to 300 invoices** and is not written to the
  export log (P292).
- **The PDF is drawn by the owner's browser** (P285). A very old browser that cannot do
  it leaves the invoice as "PDF nije spremljen"; "Dovrši" on another device finishes it.
- **How cash is documented is a guess** (P261) until the accountant confirms it.
- **Jobs made before Phase 11 have no price** (P255). They are on the list "Poslovi bez
  cijene"; nothing is owed for them until the owner types a price.
- **A cancelled job stays owed** (P264) until the owner changes its price.
- **A payment cannot be corrected, only reversed and entered again** (P260). Both stay
  in the clinic's history, where the dentist may see them on the owner's phone.
- **A part of one job among several cannot be chosen in the form** (P258): the amount
  runs through the ticked jobs in order. Two payments do it.
- **A clinic's credit cannot be paid back** in the application (P259). Money returned to
  a clinic would have to be entered as a reversal of the payment it came from.
- **Nothing reminds the owner of a debt** (P263): an overdue amount is shown where the
  owner looks, in the closed sections, and nowhere else.
- **"Fakturirano" and the value of the jobs are two unrelated sums** (P269) until
  Phase 12 ties invoices to jobs.
- **The owner's export holds no money** (P274).

- **Phase 10 is not finished, and real patient data must wait for it.** What a program
  can do is built; the production project, the backup storage and schedule, the restore
  on the real Supabase, the monitoring service and the paperwork are open
  (`OWNER_TODO.md` section 8).
- **No backup of anything real exists yet.** The script and the schedule are written and
  switched off. Until the owner sets them up, the red notice "Sigurnosne kopije nisu
  postavljene" stays on the owner's first page, which is its purpose.
- **A backup cannot be read without its passphrase** (P227), by anybody.
- **An owner who loses every device cannot sign in** until somebody with the server's
  secret key resets the second step (P224). There are no recovery codes.
- **Until the owner sets a device up, the password alone is enough to do so** (P223).
- **Deleting after the retention period does not find free text** (P240): a patient's
  name typed into a message or into the description of a job stays. And deleted data stay
  in older backups until those are replaced (P241).
- **Retention is one job at a time** (P235). A laboratory with years of closed jobs will
  want more; that waits for the owner's answer.
- **The security policy allows inline scripts** (P242). It stops what is loaded from, or
  sent to, another address; it does not stop a script that somebody managed to put into a
  page of ours. React escapes everything the application shows, and nothing in the code
  writes HTML by hand.
- **Error reports go only to the server's log** until a monitoring service is chosen
  (P244). Nobody is told when an error happens.
- **The limit on sign-in attempts can be used against an account** (P246): 50 wrong
  tries from many addresses and that account waits, for up to 15 minutes at a time.
- **If the counter of sign-in attempts cannot be reached, there is no limit** (P248).
  It is reported, and Supabase Auth's own limits still apply.
- **An exported file is outside the application's protection** (P233): whoever has the
  file has the data. The audit log says who exported and when, not where the file went.

- **Every demo account has the same password, and it is written in the code.** That is
  right for invented data and wrong for anything else. A project that holds the demo
  must never receive real data; before real use the demo accounts are removed, or the
  real laboratory gets a project of its own (Phase 10).
- **An invoice with the wrong PDF cannot be put right** (P201): there is no delete and no
  replacement. Until the owner decides, a wrong upload stays in the accountant's list.
- **Below 1536 px the owner's list of jobs is cards, not a table** (P217). On a 13-inch
  laptop that means more scrolling than a table would.

- **Text typed while a dialog's answer is arriving is lost.** A dialog form that is
  refused is drawn again with what was sent; a person who goes on typing in the instant
  between pressing the button and the answer loses those characters. The button shows
  that it is working, and the fields could be made read-only meanwhile. Seen in Phase 7,
  true since Phase 1.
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
- **Accepting an invitation has no limit of our own.** Sign-in, the second step, password
  reset and registration are limited since Phase 10 (P246); an invitation's token is 32
  random bytes, so guessing one is not a practical attack.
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
  stands (the secret key is for accounts and scheduled jobs only). The owner chose to come
  back to this after Phase 4; dentists now have their file screens and read Storage with
  their own session, as in Phase 3. A file the clinic uploaded itself cannot be unshared,
  so this concerns only files the owner shares and then stops sharing.
- **A download link works until it runs out**, whatever happens to the permission
  meanwhile: one minute for a download, one hour for a picture in the owner's gallery, ten
  minutes in a dentist's (P95).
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
  extension. **Since Phase 4 dentists upload too**, so a file from outside the laboratory
  reaches the owner's computer protected only by that computer's own software. Decide in
  Phase 10 at the latest (`OWNER_TODO.md` section 6).
- **The instruction for the laboratory is not where the data model puts it** (P40). Anything
  written later from the data model alone must read it from `job_lab_instructions`.
- **A job whose next stage is the approval of a prototype stops there until Phase 7**
  (P103). The stage shows "Čeka vlasnika" and nobody can move it on. While it has not
  started the owner can still remove it under "Uredi faze". Do not use a template with an
  approval stage for a job that must be finished before Phase 7 is built.
- **An employee sees the names of everyone in the laboratory, the owner included, and the
  notes colleagues left on a job's stages** (P109, permission matrix 4.8). Former
  employees stay named in the history.
- **A stage stays with an employee whose account was switched off** (P121) until somebody
  takes it over or the owner moves it. Nothing warns the owner about it yet.
- **An employee's unfinished note lives on one device** (P113), like a dentist's draft.
- **The owner gets no notification about production** (P118): none when a stage is
  taken, completed or taken over, or when a job is done. Since Phase 8 the home page shows
  it ("Nedavne aktivnosti", "Čekaju isporuku", jobs by stage, what each employee holds).
  Question for the owner.
- **Deadlines are checked when the owner opens the application** (P183), not at a fixed
  hour. Enough while notices are shown in the application only; it must change before
  any notice goes out by e-mail.
- **The search reads every job.** About 85 ms with 5,000 jobs on this computer, growing
  in step with their number. A stored search text with a trigram index is the next step,
  when a laboratory gets near some tens of thousands of jobs.
- **A clinic's list hides archived jobs** (P196): once the owner archives a delivered
  job, the dentist no longer finds it in the list.
- **"Moja aktivnost" shows the last 50 completed stages**, without search or dates to
  choose.
- **The quick reasons for taking over are fixed** (P106); the quick phrases for notes are
  the owner's. No phrase exists until the owner adds one.
- **The calendar button of a date field is untested on real phones.** Typing the date
  always works.
- **The owner's inquiries and a dentist's list show the first 200**, with a line saying
  so. The owner's list of jobs has pages, filters and search since Phase 8.
- **The migrations of Phases 4 to 8 are not on the real Supabase project.** The app
  built from the current code asks for columns and functions that do not exist there until
  all five are applied, in order.
- **The cost of a past job changes when a LOT's price is corrected** (P131). Nothing keeps
  the figure as it was on the day of use. Decide before Phase 14 builds on it.
- **An exception for an expired LOT stays until the owner removes it** (P135); every use of
  that LOT is then allowed, not one.
- **An employee can add quantity to any LOT** by entering its number (P133). The LOT is
  marked for review, but the quantity counts at once and at the LOT's price.
- **Nothing warns about a LOT that is about to expire.** A LOT past its date is marked on
  the owner's lists; there is no reminder by date, because nothing runs on a schedule yet.
- **The low-stock notification is sent once**, by the use that crosses the minimum (P140).
  A material that is still low a month later is marked on the list and nothing more.
- **The material list in "Završi fazu" has no search.** Every material in use is in one
  list, the person's recent ones first. Fine for some dozens; ask the laboratory how many
  it has.
- **A document of a purchase cannot be removed** (P143), like a job's file.
- **Prices are whatever the owner types** (P130): the app does not know whether they
  include VAT, and does not convert between units (a material bought by the kilogram and
  used by the gram must be entered in grams).
- **An unfinished document upload is tidied after 24 hours, when the next upload starts**
  (P66), not by the clock.
- **A dentist's draft lives on one device** (P80). It does not follow the dentist to
  another device or browser, and a browser set to forget everything on closing loses it.
- **A page does not update by itself.** A dentist who has an inquiry open does not see that
  it was accepted until the page is loaded again or something is done on it; an action
  that comes too late is refused with a sentence, and closing the dialog reloads the page.
  The employee's screens read their data again when the app comes back to the foreground
  (P115), not while it is being looked at: a "Preuzmi" pressed on a job somebody took a
  minute ago is answered with who took it.
- **A dentist who is moved to another clinic keeps no access to the old clinic's
  inquiries**, also the ones they sent (the same rule as for jobs, Phase 2).
- **Stopping the browser tests prints a database "connection reset" message** from the
  Docker-free stack, after the results. It is the stack shutting down, not a failure.
