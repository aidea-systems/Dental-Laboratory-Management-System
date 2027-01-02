# Dental Laboratory Management System: what is built

State on 2027-01-01 (with the public website, closed registration, the system administrator, the laboratories it opens, clinics and laboratories that connect by code, and the free tier of a laboratory). This document describes every function
the application has today, role by role and module by module. It describes what exists,
not what was planned: the plan is `BUILD_PHASES.md`, the original requirements are the SRS,
the history of decisions is `PROGRESS.md`, and what is still the owner's to do is
`OWNER_TODO.md`.

The interface is in Croatian; screen names and buttons are quoted here as they appear.

## Contents

1. [Overview](#1-overview)
2. [Roles and what each may do](#2-roles-and-what-each-may-do)
3. [Accounts and sign-in](#3-accounts-and-sign-in)
4. [Clinics and dentists](#4-clinics-and-dentists)
5. [Work types and templates](#5-work-types-and-templates)
6. [Jobs](#6-jobs)
7. [Inquiries from dentists](#7-inquiries-from-dentists)
8. [Files](#8-files)
9. [Production (employees)](#9-production-employees)
10. [Materials, LOTs and stock](#10-materials-lots-and-stock)
11. [Messages](#11-messages)
12. [Prototypes and corrections](#12-prototypes-and-corrections)
13. [Delivery and archive](#13-delivery-and-archive)
14. [The owner's overview: dashboard, lists, boards, search](#14-the-owners-overview)
15. [Notifications and deadlines](#15-notifications-and-deadlines)
16. [Prices, payments and balances](#16-prices-payments-and-balances)
17. [Obračuni and invoices](#17-obračuni-and-invoices)
18. [What a clinic sees of money](#18-what-a-clinic-sees-of-money)
19. [The accountant](#19-the-accountant)
20. [Salaries and the monthly result](#20-salaries-and-the-monthly-result)
21. [Settings, export, retention, backups](#21-settings-export-retention-backups)
22. [Installed application (PWA)](#22-installed-application-pwa)
23. [Security and privacy](#23-security-and-privacy)
24. [Demo](#24-demo)
25. [Technical basis](#25-technical-basis)
26. [Not built, switched off, or open](#26-not-built-switched-off-or-open)

---

## 1. Overview

A web application for one dental laboratory. It follows a job from a dentist's inquiry
through production, prototype approval, corrections, delivery and archive, and keeps the
laboratory's materials, files, messages, prices, payments, invoices and salaries.

- Four roles, each with its own area and menu: owner (`/vlasnik`), employee
  (`/zaposlenik`), dentist (`/doktor`), accountant (`/racunovodstvo`).
- A fifth account, the **system administrator** (`/admin`), runs the platform: it opens
  and manages accounts and reads nothing of a laboratory's work (section 3).
- A **public website** at the site's address (`/`): one page that says what the platform
  is, with "Prijava" and "Registracija". Registering opens a message to
  info@aidea-systems.com; nobody makes an account by themselves. Its first screen names
  the four things a laboratory gets; below it, examples with invented values show one
  job as each role sees it, the path of a job, a stage finished on a phone, a job as a
  doctor sees it, and amounts that stay closed until they are asked for.
- **Many laboratories, on this computer.** The platform holds many laboratories, with
  clinics that work with several of them and find them by code (section 4). The hosted
  project still holds one: the migrations wait for the owner (section 26). When they
  are applied, the demo there becomes the first laboratory, named as on its invoices,
  and nothing of it changes for anybody who signs in to it.
- Made for the phone first (375 px), with a side menu on wide screens. Touch targets are
  48 px or more. It can be installed on a phone or a computer.
- Everything a person reads is in Croatian. Dates are written `27.12.2026.`, money
  `1.250,40 €`, decimals with a comma. A missing value is shown as `–`, never as zero.
- Every change of state goes through a function of the database that checks who is
  calling. Permissions are enforced in the database (Row Level Security), not only on
  screen.

## 2. Roles and what each may do

| Area                               | Owner                   | Employee                                  | Dentist                                        | Accountant        |
| ---------------------------------- | ----------------------- | ----------------------------------------- | ---------------------------------------------- | ----------------- |
| Jobs                               | all, everything         | only jobs in production                   | only the own clinic's                          | none              |
| Patient data of a job              | yes                     | **the name alone** (what a job is called) | own clinic's                                   | none              |
| Instruction for the laboratory     | yes                     | yes                                       | **never**                                      | none              |
| Files of a job                     | all                     | laboratory's internal files only          | what the clinic uploaded or was shared with it | none              |
| Messages with the clinic           | yes                     | **never**                                 | own clinic's                                   | none              |
| Messages inside the laboratory     | yes                     | yes                                       | **never**                                      | none              |
| Materials and stock                | everything, with prices | use, add a missing one; **never a price** | none                                           | none              |
| Prices, payments, costs, salaries  | everything              | **nothing**                               | what the own clinic owes (section 18)          | none              |
| Obračuni (jobs of one patient)     | make, change, cancel    | none                                      | own clinic's, always                           | **never**         |
| R1 invoices                        | make, upload, cancel    | none                                      | own clinic's, when the owner switches it on    | read and download |
| Clinics, dentists, users, settings | everything              | none                                      | reads the own clinic                           | none              |
| Export, backups, retention         | yes                     | none                                      | none                                           | none              |

Accounts that are pending, rejected or deactivated can read nothing.

Rules that hold everywhere:

- **Employee screens count no time.** No start of a stage, no duration, no time of day on
  a list or a form. A completed stage shows its day only.
- **Employees see a job only while it is in production** (status ZAPOČETO or KOREKCIJA).
  The moment the last stage is done the job is gone from all their lists, before it is
  invoiced. "Moja aktivnost" keeps the stages a person completed (job number, stage, their
  own note, materials) and nothing else.
- **A dentist never sees who in the laboratory did what.** The history a dentist reads
  names nobody of the laboratory.
- **A job is called by its patient** (the owner, 2027-01-01; live since 2027-01-02): on
  the screens of the owner, the employees and the clinic a job's name is the patient's,
  with the job's number small beside it. A job without a name (a partner laboratory's
  job, a job whose patient data were deleted) is called by its number. An employee
  reads the name alone: never the patient's reference or the description of the case.
  The accountant reads no patient, and an invoice, its PDF, a purchase order and an
  e-mail never name one. The name is not stored in a notification or in the history:
  it is looked up when the page is shown.
- **Lists, boards, the calendar, the dashboard, notifications and history hold no
  amount of money.**

**The free tier of a laboratory** (built 2027-01-01; live since that evening). A laboratory is a full one or a partner laboratory on the free tier.
The system administrator says which when opening it ("Paket" in "Novi laboratorij") and
can unlock a free one ("Otključaj puni paket"): its jobs and its owner stay, everything
below opens, and there is no way back.

- **What a free laboratory has:** its owner's sign-in (in two steps, as every owner),
  clinics (by code or added by hand), work types, inquiries, jobs, the files and the
  patient of a job, the conversation with the clinic, corrections, delivery, the
  archive, the export and the retention settings.
- **What it lacks:** employees and the accountant, templates and stages, materials,
  the price list, payments ("Upiši uplatu"), external costs, obračuni, invoices,
  invoices by e-mail, salaries and the monthly result. The database refuses each of
  them for a free laboratory, whatever the screen shows.
- **The owner's menu is that of a full laboratory, with a lock on what is missing.** A
  locked item cannot be pressed. A locked page's address leads to "Puni paket", which
  lists what the full tier adds and has "Zatraži puni paket" (a message to the contact
  address).
- **A job has four statuses:** Prihvaćeno, U izradi, Završeno, Isporučeno. The owner
  moves it with "Započni rad" and "Završi rad" on the job's card "Status rada", and
  marks the delivery on "Isporuka" as in every laboratory. The lists show the same four
  words.
- **A price is typed every time:** "Novi posao" and "Prihvati upit" ask for "Cijena
  (€)" in place of the template, and refuse without it. The owner reads and changes it
  on the job under "Cijena posla".
- **The clinic reads the price on its job's page** ("Cijena", "Upisao ju je
  laboratorij."). Nothing of a free laboratory is counted in what the clinic owes:
  nobody records a payment there.
- **A correction** the clinic asks for returns the job to "Prihvaćeno" ("Vrati u
  izradu", with a note the owner alone reads), or is declined as everywhere.

Not built yet: a laboratory ordering work from other laboratories with the same login
(today a laboratory that only orders is still a clinic marked "Partnerski laboratorij",
section 4).

## 3. Accounts and sign-in

- **Sign-in** with e-mail and password ("Prijava"), log-out, forgotten password (a link
  by e-mail), new password.
- **The first owner** is created only by a command on the server (`npm run setup:owner`).
- **Invitations.** The owner invites the laboratory's employees and its accountant
  ("Korisnici"): a single-use link valid 7 days, shown once to copy or send from the
  owner's own e-mail. An invitation can be renewed or revoked. Where e-mail is switched
  on (Resend connected; not yet on the live site) every invitation, the administrator's
  too, is also e-mailed to the invited address (since 2027-01-01): a fixed text with
  the link and its last day, naming nobody; the dialog says whether it was sent.
- **A doctor's account comes from the system administrator alone** (the owner,
  2026-12-31; live). An owner
  invites no dentist; the page of a clinic and "Korisnici" say that a doctor asks for an
  account through the website ("Registracija") or the contact address. The
  administrator adds the clinic and invites the doctor into it, and can tie the
  invitation to a doctor a laboratory already wrote down. The clinic then connects with
  its laboratories by code (section 4). An invitation of a doctor that an owner made
  before stays valid until it expires or the owner revokes it; the owner gets no new
  link for it.
- **No self-registration** (since 2026-12-31). There is no registration page. The login
  page says whom to write to. A login that is nevertheless made at the sign-in service
  directly becomes a dentist on "Čeka odobrenje" with no rights, whom the
  administrator approves (linking to an existing clinic or creating one, optionally to
  an existing dentist record) or rejects, on "Čekaju odobrenje" of its first page.
  While the platform holds one laboratory, its owner is told and can decide as well.
- **Users list** for the owner: deactivate and reactivate an account.
- **The system administrator** (since 2026-12-31) has "Korisnici" with every account and
  invitation, the owners' included, each with its laboratory; invites an owner, an
  employee or an accountant into a laboratory it chooses, or a dentist into a clinic;
  approves, rejects, deactivates and reactivates any account but another
  administrator's and its own; "Laboratoriji" (below); "Ordinacije" with the list of
  clinics, the laboratories each works with, and "Nova ordinacija", one form that opens
  a clinic or a partner laboratory together with the invitation of the person who
  signs in first (since 2027-01-01; an owner's "Nova ordinacija" adds a clinic the
  laboratory keeps, without a sign-in); "Obavijesti" (an
  invitation of its was accepted, an account waits); "Profil". It reads no job,
  patient, file, message, price, invoice or setting. Only the administrator invites or
  deactivates an owner. An owner sees no administrator. An administrator is created
  only by a command on the server (`npm run setup:admin`) and signs in in two steps.
- **Laboratories** (the administrator, since 2026-12-31; live on the hosted
  project). "Laboratoriji" lists every laboratory with its owners, an owner who is
  invited and has not accepted, the number of its people and clinics and the day it
  was opened. "Novi laboratorij" takes the laboratory's name and its owner's name,
  e-mail address and phone, makes the laboratory and the owner's invitation together
  and shows the link once. "Preimenuj" changes the name; a name is used once. A new
  laboratory is empty: its own job numbers, settings and details for invoices, no
  clinic, no work type and nobody but its owner, who reads nothing of another
  laboratory. An owner's invitation is always for the owner's own laboratory. Nothing
  deletes a laboratory. A clinic the administrator adds while there are several
  laboratories works with none yet and is marked "Bez laboratorija", until its doctor
  types a laboratory's code or a laboratory types the clinic's (section 4).
- **Profile** for every role: name, phone, password, and a card that installs the
  application or explains how.
- **Login limits.** After 5 wrong passwords for one account from one address (20 from one
  address, 50 for one account) sign-in waits up to 15 minutes. The same holds for requests
  that send an e-mail (password reset, registration).
- **Two-step sign-in for the owner and the system administrator** is switched on since
  2026-12-31 (section 26): after the password they type a code from an authenticator
  application. The demo's read-only visitor is not asked for one.
- **The people of a clinic sign in in two steps as well** (the owner, 2027-01-01; live):
  every doctor and every contact person of a partner
  laboratory. The first sign-in (after accepting the invitation) sets the device up: a
  QR code for an authenticator application, then six digits from it. Until that is done
  no page of the account opens and the database gives the session nothing. Under
  "Profil" → "Uređaji za prijavu" a doctor adds a second device and removes one. A
  doctor who has lost every device asks the system administrator, who resets the second
  step with a command on the server; a laboratory cannot. The employee and the
  accountant sign in with the password alone.
- **The website** (`/`): "Prijava" leads to the login page; a visitor who is already
  signed in is sent straight to the home of their role.

## 4. Clinics and dentists

Owner, "Ordinacije":

- Create, edit, deactivate and reactivate a clinic (name, address, OIB, e-mail, phone).
- Dentists of a clinic: add, edit, deactivate. A dentist is written down without a
  login, as the person a job is for; the login is the administrator's to give
  (section 1).
- From a clinic's page: its price list ("Cjenik"), its financial page ("Financije"), and
  the switch "Dopusti ordinaciji da vidi račune" (each laboratory's own about the
  clinic).
- **The laboratory's code** ("Vaš kod za povezivanje": shown, copied, replaced) and
  **"Poveži kodom"**: typing a clinic's code connects the two at once.
- "Prekini suradnju" on a clinic that has an account. Afterwards the clinic stays on
  the list, marked "Suradnja prekinuta", with everything the two did together.

Dentist, "Ordinacija": the own clinic's details with **"Uredi podatke"** (name, address,
OIB, e-mail, phone), the active colleagues, **"Laboratoriji"** (the laboratories the
clinic works with or did, "Poveži se s laboratorijem", "Prekini suradnju", the clinic's
own code), plus the money sections of section 18.

**Connecting by code** (built 2026-12-31, on this computer):

- Every laboratory and every clinic has a code of eight letters and digits, shown as
  `ABCD-EFGH`. An owner types a clinic's code, a doctor a laboratory's; the two are
  connected at once and the other side gets a notification. A code that does not exist
  is said in the dialog; after five wrong codes in an hour an account waits.
- A clinic a laboratory adds by hand is **kept** by it: the laboratory adds and
  deactivates its doctors, says its kind and switches it off, and changes its details
  until one of its doctors has an account. From then the details are the clinic's.
- A clinic that a code connected, or that the administrator added among several
  laboratories, **stands on its own**: every laboratory it works with reads it, opens
  jobs for it and invoices it; none changes it or gives accounts in it. Its accounts
  are the administrator's.
- **One sign-in of a clinic shows its jobs at every laboratory.** With more than one,
  each job, debt, obračun and invoice names its laboratory (each laboratory numbers by
  itself), and "Novi upit" asks "Laboratorij" before the kind of work.
- **Parting** (either side): no new job and no new inquiry; what the two have stays
  readable, payable and invoiceable. They come back by code. A laboratory cannot part
  with a clinic that nobody signs in to; it deactivates it.

## 5. Work types and templates

One menu item for the owner, "Vrste radova i predlošci", with two tabs.

- **Vrste radova**: what the laboratory makes (crown, bridge and so on). Add, rename,
  switch off and on.
- **Predlošci**: lists of production stages for new jobs. Add, rename, remove and reorder
  stages; each stage is "Izrada" or "Odobrenje prototipa" and may have a description; copy
  a template under a new name; switch off and on. Stage names already in use are suggested
  while typing.
- **Brze napomene** (its own menu item): the owner's ready-made sentences that employees
  can tap into the note of a completed stage.

## 6. Jobs

- **New job** by the owner ("Novi posao"): clinic, dentist, work type, template,
  priority (Normalno, Visoki prioritet, Hitno), the date the dentist asks for, the
  expected date, description, instruction for the laboratory, patient name, patient
  reference, case description. **The patient's name is required: every job has a
  patient.** The form, the correction of a job and the database all refuse a job without
  one.
- **Several kinds of work on one job** (since 2027-01-02): "Vrste radova" on "Novi
  posao" is a list. It starts with one row (a work type and "Količina", 1); "Dodaj
  vrstu rada" adds a row, "Ukloni" takes one off. A work type is on a job once (another
  row does not offer it; the quantity says how many), up to twenty kinds, each 1 to 999
  times. The job is ONE job with one number, one template and one set of stages; the
  owner chooses the template that fits the combination. Everywhere a job's work type
  is shown, all its kinds are: "Implantat, Keramička krunica × 3, Proteza". The owner
  changes the kinds on "Uredi posao"; a kind for which a stage was already finished
  cannot be taken off, and while the job is on an invoice that stands its kinds cannot
  be changed at all (the invoice is cancelled first). A job with one kind looks as it
  always did.
- **Number**: `JOB-0001`, `JOB-0002`, … without gaps.
- **Stages** are copied from the template into the job. Stages that have not started can
  be changed on that job alone; started and finished ones cannot.
- **Status**: UPIT, ZAPOČETO, KOREKCIJA, GOTOVO. A new job is ZAPOČETO with its first
  stage active. "Delivered" is where the delivery stands, not a status.
- **Job card** (owner): overview, patient, instruction for the laboratory, stages with
  notes and who completed them, files, both conversations, approvals and corrections,
  materials and their cost, delivery, the job's finances and invoices, the history of
  assignments and the full history.
- **Correcting a job**: dentist, work type, dates, priority, texts, patient data.
- **History**: every change is recorded with who and when. An entry says what changed,
  never the values.
- Patient data and the laboratory's instruction are kept in separate tables so that the
  role that must not read one cannot.
- **A doctor's list of jobs** ("Poslovi", since 2027-01-01): each job's first line is
  the patient and the laboratory, with a line between them, and the job's number small
  beside ("Ivan Primjer | Laboratorij Demo JOB-0001"); below it the status, then the
  work type, the day it was sent and the expected day. A partner laboratory's job
  without a patient shows the number and the laboratory.
- **The doctor's list has three tabs** (since 2027-01-02): "Svi poslovi ordinacije",
  "Samo moji" and **"Završeni poslovi"**. A job moves to "Završeni poslovi" once the
  laboratory has made an R1 for, or recorded a payment in full of, every item of it
  (every kind of work where the job is priced kind by kind); it is then on that tab
  alone. A job that still waits for the doctor (a question, a prototype to approve,
  work ready to collect) is also kept under "Čeka vaš odgovor" on the other two. A job
  of a laboratory on the free tier, which records no payment, moves there once it is
  delivered.
- **"Narudžbenice"** on a job's page (since 2027-01-02): the clinic's purchase orders
  for the job, made by the doctor and downloaded by the doctor and by the laboratory's
  owner (section 18).
- **The owner's table of jobs** begins with the column "Pacijent" (it was "Broj posla"),
  which also sorts the list by the patient's name; the number is small beside the name.
- **"Posao skraćeno"** (owner, on a job's page, in the box "Pregled"): saves a PDF with
  the patient as its title and the two boxes "Pregled" (clinic, doctor, work type, the
  four days, description) and "Pacijent" (name, reference, description of the case).
  No stages, no instruction, no files, no money, and no job number (it is in the file's
  name alone; under the title is the day the sheet was made). It is drawn in the
  browser and stored nowhere.
- **A senior employee can create jobs.** The owner ticks "Može kreirati poslove" when
  inviting an employee (the box appears when "Zaposlenik" is chosen), or switches it on
  and off for an employee on "Korisnici" ("Dopusti kreiranje poslova", "Ukloni
  kreiranje poslova"; the row shows a badge). Such an employee has "Novi posao" in the
  menu: the owner's own form, with the same required fields (several kinds of work
  included). Nothing else of the owner's is theirs: no correcting of a job, no inquiry,
  no price, no clinic.

## 7. Inquiries from dentists

- **Dentist, "Novi upit"**: three steps made for a phone (what is to be made, the patient,
  a last look). The kind of work and the patient's name are required. What is typed is kept on the device
  until it is sent. Beside the description: "Ne upisujte ime pacijenta ovdje".
- An inquiry can be for several kinds of work, each with its quantity (since
  2027-01-02): the same list as on "Novi posao" (section 6). All of them belong to the
  laboratory of the first one; the last step reads them back.
- While the inquiry is open the dentist can correct it ("Uredi upit", the kinds of work
  included) and add STL files, photographs and attachments.
- **Owner, "Upiti"** (a tab of "Poslovi", with the number waiting): accept (template,
  expected date, priority, instruction), ask for more information, or reject with a
  reason.
- The dentist answers a request for information; the inquiry then waits for the owner
  again.
- An accepted inquiry becomes a job with its number and stages, and takes its price from
  the clinic's price list. Employees cannot see an inquiry until it is accepted.
- Whatever a dentist creates takes its clinic and dentist from the account; a dentist
  cannot choose another.

## 8. Files

On the owner's job card, "Datoteke", in three parts:

| Part        | Allowed                                  |
| ----------- | ---------------------------------------- |
| STL files   | `.stl`                                   |
| Photographs | JPG, PNG, WebP, HEIC/HEIF                |
| Other       | a fixed list of document and image types |

- **Upload** by dragging or with a button (on a phone: camera, photo library or files),
  several at once, each with its own progress, "Pokušaj ponovno" (continues, does not
  restart) and "Odustani". Leaving the page during an upload asks first. The bytes go
  from the browser straight to storage, never through the server.
- **STL versions**: "Nova verzija" with an optional description; each version shows its
  number, who uploaded it and when; "Konačna verzija" marks one.
- **Photo gallery** with a large view. A HEIC photograph is kept and offered for download.
- **"Podijeli s ordinacijom"** on each file. An upload starts as visible to the laboratory
  only. A file the clinic uploaded is marked "Dodala ordinacija", is always visible to the
  clinic and cannot be unshared.
- **Download** through a link valid for 60 seconds that carries the original name.
- **Size**: the setting allows up to 100 MB; the current Supabase plan refuses files over
  50 MB.
- **Interne datoteke**: the laboratory's own files of a job, for the owner and for
  employees while the job is in production. Never visible to a dentist.
- A dentist uploads only while the clinic's inquiry is open, or while a correction the
  clinic asked for waits for the laboratory.
- All storage is private. Paths hold ids only; the file's name lives in the database.

## 9. Production (employees)

Employee menu: "Svi poslovi", "Kalendar", "Moji poslovi", "Dostupni", "Moja aktivnost",
"Profil", and "Novi posao" for an employee who can create jobs. The first page after
signing in is "Moji poslovi". "Kalendar" belongs with "Svi poslovi": it is right under
it in the menu, and the page "Svi poslovi" begins with a link to it, which is the way
to it on a phone. On a phone "Novi posao" is reached from "Moji poslovi".

- **Kalendar** (since 2027-01-01): every job in production on the day it is due (the
  expected day, or the day the doctor asked for), a month at a time, each called by its
  patient; a job past its day is marked. Finished jobs are not on it, and nothing on
  it shows a time of day.

- **Moji poslovi** (home): the jobs whose current stage is the person's, each with one
  button, "Završi fazu". A job stays there until its stage is completed.
- **Dostupni**: jobs whose current stage waits for somebody, each with "Preuzmi".
- **Svi poslovi**: every job in production with who works on it.
- **The job as an employee sees it**: the patient's name and the number, priority, clinic
  and dentist by name, work type, description, deadline, the owner's instruction, the
  stages with their notes, the materials used, internal notes and files, the assignment
  history. Of the patient the name alone; no clinic files, no money.
- **"Završi fazu"** (a page): a required note, the owner's quick phrases one tap away,
  the materials used (section 10), and the next stage: leave it free, "Nastavljam ja", or
  hand it to a colleague. Pressing twice completes once. An unsent form is kept on the
  device.
- **The kind of work of a stage** (since 2027-01-02): on a job with several kinds of
  work, "Završi fazu" has a list "Vrsta rada ove faze" above the materials, with each
  kind of the job and "Sve vrste radova". One must be chosen. The materials entered on
  that stage then belong to that kind (on the declaration they are printed beside it);
  materials of a stage done for "Sve vrste radova" belong to every kind. The finished
  stage shows "Vrsta rada: …" on the job's page. The owner's "Završi fazu" asks the
  same. A job with one kind of work shows no such list.
- **"Preuzmi od kolege"** with a required reason (three frequent ones by a tap, or typed).
- **Owner on the job card**: "Preuzmi" a free stage for themself (since 2027-01-01: the
  owner works as well), "Dodijeli" a free stage (to an employee, or to themself: the
  owner is first in the list), "Premjesti" a stage (to another employee or back among
  the free ones, with a reason), "Završi fazu" (their own stage, or in an employee's
  place), and "Povijest dodjela" (who, from whom, to whom, why).
- **Moja aktivnost**: the stages the person completed, with the day and their own note.
- The pages read their data again when the application comes back to the foreground.

## 10. Materials, LOTs and stock

Owner, "Materijali":

- **List**: every material with what is on the shelf, in its unit, and in words what needs
  attention (below the minimum, a LOT past its date with something left, an employee's
  entry waiting for review). No price on the list.
- **One material**: its data, its LOTs (what is left of what was received, expiry date,
  price per unit, supplier), its purchases with their documents, and the history of every
  change of a quantity, each use linked to its job and stage.
- **"Zaprimi materijal"**: supplier, LOT number, quantity, price per unit, date, expiry
  date, and optionally the invoice or delivery note (PDF or a photograph, up to 20 MB).
  The same LOT bought again is added to, and its cost becomes the weighted average.
- **"Ispravi stanje"** with a reason; **"Storniraj"** any entry, once; **"Dodaj utrošak"**
  on a completed stage. Nothing is edited or deleted: a wrong entry is taken back with a
  reversal and stays in the history.
- **Expired LOT**: not offered for use, unless the owner allows that one LOT ("Dopusti
  upotrebu nakon isteka roka"); the exception is in the audit log.
- **Low stock**: a minimum per material; when a use takes the material below it the owner
  is notified, once.
- **"Unosi za pregled"**: what employees added, with who and when.
- **Material cost of a job** on the owner's job card: closed every time, read only when
  opened; "Trošak nepotpun" names the LOTs whose price is missing (a LOT without a price
  is never counted as zero).

In "Završi fazu" (employee, and the owner's dialog):

- Rows of material, LOT and quantity, or the explicit "Nije korišten materijal". One of
  the two is required.
- The materials the person used last come first, and of a material the LOT that expires
  first. An expired or empty LOT is not offered.
- **"Materijal nije na popisu" / "LOT nije na popisu"**: an employee adds what is in
  their hand and it is chosen at once. No price and no supplier is asked for.
- If a row fails (not enough left), the whole completion is undone and the message says
  which material, which LOT and how much is left.

Employees never see a price or a supplier.

## 11. Messages

Two separate conversations on every job, which can never be mixed up:

| Conversation    | Who reads and writes            | On the owner's card            |
| --------------- | ------------------------------- | ------------------------------ |
| With the clinic | owner and the clinic's dentists | button "Pošalji doktoru"       |
| Inside the lab  | owner and employees             | button "Pošalji zaposlenicima" |

- The two differ in colour, icon, badge and button. Nothing lets a person choose the
  conversation with a switch.
- New messages since the reader's last visit are marked "Novo". A message cannot be
  changed or deleted.
- **"Poruke"** for the owner and for the dentist: every conversation, the one with the
  newest message first, with how many are unread; it opens the job at its conversation.
- Before a job exists, a question, an answer or the reason of a rejection about an inquiry
  is kept with the inquiry, for the owner and the clinic only.

## 12. Prototypes and corrections

**Prototype approval** (a stage of kind "Odobrenje prototipa"):

- Owner: "Prototip je spreman", with an optional message for the dentist.
- Dentist: the card "Prototip čeka vaše odobrenje" with "Odobri prototip" (asks once; it
  cannot be taken back) and "Zatraži korekciju".
- Owner on the dentist's behalf: "Upiši odobrenje doktora", which asks how the dentist
  said it (telefonom, e-poštom, osobno).

**Corrections:**

- Dentist: "Zatraži korekciju" on any job that is in production, in correction or done,
  until it is archived. While the request is open the clinic can add files.
- Owner: "Upiši korekciju u ime doktora" (with the source), and at the top of the card
  "Korekcija čeka vašu odluku" with:
  - "Vrati u proizvodnju": the stage to return to, a required instruction for the
    employees, optionally an employee;
  - "Odbij korekciju": a required explanation for the clinic.
- While a request is open the job is KOREKCIJA and its active stage is paused ("Čeka
  odluku vlasnika" for the employee).
- A finished stage is never reopened. A return to an earlier stage makes new stages (a
  new round) and marks the unfinished old ones as replaced.
- What the dentist wrote is read by the owner and the clinic. What the owner tells the
  employees ("Upute za korekciju") is read by the owner and employees. Neither side sees
  the other's text.
- **"Odobrenja i korekcije"**: the full history. The owner's names who entered a decision;
  the clinic's says "upisao laboratorij" and has no instruction.

## 13. Delivery and archive

- **Delivery** on the owner's job card: the method (doktor preuzima, vlasnik dostavlja,
  kurir) and where it stands: "Čeka završetak izrade", "Gotovo u laboratoriju", "Spremno
  za preuzimanje", "Na dostavi", "Isporučeno". "Označi kao isporučeno" asks first;
  "Poništi isporuku" takes it back.
- The delivery record follows the job by itself: "Gotovo u laboratoriju" when the last
  stage is done, and a new record when a finished job goes back to production (the old
  one is kept).
- **Dentist** sees "Rad je gotov", "Spremno za preuzimanje", "Na dostavi", "Isporučeno"
  on the list and on the job, with the day and the method.
- **Archive** (owner): "Premjesti u arhivu" on a delivered job and on a rejected or
  cancelled one; the tab "Arhiva" with its own search; "Vrati iz arhive". An archived job
  opens with everything and can be changed by nobody.

## 14. The owner's overview

- **Početna (dashboard)**: eight numbers that each open their list, jobs by stage, what
  each employee holds, inquiries and accounts that wait, recent activity, the alarm of a
  failed backup, how many invoices are overdue (never how much), jobs whose retention
  period is near, and a closed section "Financije". No charts and no money outside the
  closed section; the recent activity calls a job by its patient.
- **Poslovi**, six tabs:
  - **Popis**: the table of jobs with search, filters (status, clinic, work type,
    employee, priority, deadline, delivery, stage), sorting by every column, pages of 50.
    Below 1536 px each job is a card.
  - **Statusi**: a board by status.
  - **Faze**: a board by production stage.
  - **Kalendar**: by deadline.
  - **Upiti**: inquiries that wait.
  - **Arhiva**.
- The search, filters, order and page are in the address, so a list can be linked and the
  back button works.
- **Search** over job number, clinic, dentist, patient name, patient reference,
  description, type of work, LOT number, and the dates received, completed and due,
  without regard to capitals or diacritics.
- Tested with 5,000 jobs: every list, board, the search and the dashboard answer in under
  500 ms.

## 15. Notifications and deadlines

- A bell with the unread count in every role's header, a list, and "mark all as read".
  Each notification is a link to its job.
- **Owner**: a dentist waiting for approval, an invitation accepted, a new inquiry, a
  dentist's answer, a message from a clinic or from an employee, a correction request, a
  prototype decision, low stock, an employee's new material or LOT, deadlines, a failed
  backup.
- **Employee**: a stage assigned, handed over, moved away or taken over; a stage paused
  by a correction, resumed or replaced; a message inside the laboratory.
- **Dentist**: inquiry accepted, rejected or "more information needed"; prototype ready;
  correction answered; a message from the laboratory; "Rad je gotov", "Spremno za
  preuzimanje", "Na dostavi".
- **Deadlines**: "approaching" and "overdue", announced once per job and kind. The warning
  period (days before the deadline) is a setting. The check runs when the owner opens the
  application, not on a schedule.
- A notification says that something happened and on which job. It never holds the text
  of a message, a correction or an instruction, and never mentions money.
- Notifications are inside the application only; none is sent by e-mail.

## 16. Prices, payments and balances

All of this is the owner's. No page holds a figure when it loads: each section has a
button ("Prikaži…"), the figures are read when it is pressed, and they are gone when the
section is closed, when the page is left, and by themselves after a time without a touch
(one minute on the first page, five elsewhere).

- **Price list per clinic** ("Cjenik" on a clinic's page): one field per work type,
  saved as a whole. A new price holds for jobs made from then on.
- **The price of a job**: taken from the clinic's list when the job becomes a job, and
  never changed by the list afterwards. In "Financije posla" on the job card the owner
  sees it and where it came from ("Iz cjenika", "Upisana ručno"), can type another, and
  can set a day by which it should be paid. A job with no price says "Cijena nije
  upisana" and is not counted as owed.
- **The price of a job with several kinds of work** (since 2027-01-02) is one amount:
  from the list, each kind's price times its quantity, added up. If the list has no
  price for one of the kinds, the job has no price (never a sum of what is known).
  "Financije posla" shows the amount of each kind under the price, and "Promijeni
  cijenu" has one field per kind, with the list's amount as a hint; the job's price is
  their sum. Either every kind has an amount or none has. If a kind is added or taken
  off later, the price stays as it is and is no longer split by kind until the owner
  types the amounts again. A free laboratory types one price for the job.
- **External costs** of a job: description, amount, date. A wrong one is cancelled with a
  reason and stays in the list.
- **Payments** ("Zabilježi uplatu" on the clinic's financial page): amount, date, cash or
  bank transfer, and the jobs it pays, ticked from what the clinic owes. The amount is
  spread over the ticked jobs in order; what is left over stays as the clinic's credit
  ("Pretplata"), which "Rasporedi pretplatu" can put on other jobs later.
- A payment is never edited or deleted: "Storniraj" asks for a reason and writes a second
  entry that takes it back.
- **Cash** needs either the number of the document it belongs to (an obračun's number
  when it is recorded from the obračun, or an invoice's) or "Račun još nije izdan"; the
  second kind stays on the list "Gotovina bez računa" until a number is typed.
- Pressing twice records one payment.
- **The clinic's financial page** (made for the phone): what is owed, how much of it is
  overdue, the credit, the value of all jobs, what was invoiced and paid, the unpaid jobs,
  the history of payments.
- **"Financije"** in the menu (tab "Pregled") and the closed section on the first page:
  the total to collect, the overdue part, the credits, each clinic that owes or has a
  credit, cash without a document, jobs without a price.
- What a job owes is never stored: it is always the price minus the payments assigned to
  the job, so the figures cannot drift apart.

## 17. Obračuni and invoices

"Računi" is a tab of "Financije" in the owner's menu. It holds two lists: the obračuni on
top, the invoices below.

**What an obračun is.** The jobs of one patient with one dentist, put together before
they are charged. It is not an invoice: it has a number (`O-1/2027`) and a list of jobs,
exists on screen only (no PDF), and the accountant never sees it. From it the owner makes
an R1 invoice for the jobs the dentist wants an invoice for, and records the payment for
the jobs paid without one.

**Making one ("Novi obračun"):**

1. Choose a clinic and press "Prikaži poslove".
2. Choose the **patient**: the list holds the patients of the clinic's jobs that can go
   on an obračun (where one patient has jobs with two dentists, each is a line of its
   own). With one patient there is nothing to choose.
3. Tick that patient's jobs ("Označi sve" ticks all), see the total, press "Izradi
   obračun".

A job can go on an obračun while it is **in production or finished**, when it has a price,
is not paid in full, and is on no other obračun. A job without a price is listed with
"Nema cijenu…" and a link to the job, and cannot be ticked. The job's card ("Financije
posla") says which obračun the job is on, or offers "Izradi obračun" with the clinic, the
patient and the job already chosen. Pressing twice makes one obračun.

**The list of obračuni** shows the open ones; "Prikaži sve obračune" adds the closed and
the cancelled. The clinic chosen among the filters of the invoices narrows this list too.
Each row: the number, a badge ("Otvoren", "Zatvoren", "Poništen"), **the patient**, the
clinic and the dentist, the day it was made, how many jobs it has and how many still wait.
No amount is on the row.

- **"Poslovi na obračunu"** opens the lines: each (a link to the job) with its price, what
  is paid of it, "Na računu 12/2027" or "Bez računa", how far the job is ("Završeno",
  "Korekcija", or "U izradi: Modelacija" with the stage it is at), and the totals (all,
  paid, left). Read when opened, dropped when closed. **A job with several kinds of work
  is a line per kind** (since 2027-01-02), each with its own amount, payment and
  invoice, while the job's price is known kind by kind; a job priced with one figure for
  all its kinds is one line until the owner types the amounts per kind ("Promijeni
  cijenu"). The row's counts ("3 posla, još 1 posao za naplatu") still count jobs.
- **"Izradi R1"** opens the lines of the obračun an invoice can be made for: with a price,
  nothing paid yet, on no invoice; finished or still in production (the latter marked
  "(u izradi)"). The button stays on the row while there is such a line. The owner ticks
  some or all, may change the day of payment and of delivery, adds a note, and presses
  "Izradi R1 račun". The other lines stay on the obračun. Several invoices can be made
  from one obračun, and one job can be on several of them, each with other kinds: the
  doctor pays one kind in cash, and the invoice is made for the other two. The invoice
  and the declaration then hold those kinds alone. **Where the clinic made a purchase
  order for some of the lines**, each such line says "Narudžbenica N-1/2027" and the
  form opens with exactly those ticked ("Označeno je ono što je na narudžbenici
  naručitelja"); the owner can still tick otherwise.
- **"Upiši uplatu"** opens the ordinary payment form with the lines of the obračun that
  are on no invoice, the sum they still owe, the obračun's number and "Gotovina". The
  amount and the lines can be changed when only a part is paid: for the cash of one kind
  the owner leaves that kind ticked and types its amount. The line then says what was
  paid of it and "Plaćen", and is no longer offered for an invoice. Cash for a kind that
  is on no invoice does not count as a payment of the job's invoice. Where some lines
  are on a purchase order and others are not, the form opens with the lines that are
  NOT on an order ticked and their sum as the amount (what is ordered waits for its
  R1); the owner can change both.
- **"Dodaj posao"** adds other jobs of the same patient and dentist; **"Ukloni"** takes
  off a job nothing was made of. A job on an invoice or with a payment cannot be taken
  off.
- **"Poništi obračun"** (with a question) is offered while no invoice was made from it and
  nothing was paid. The jobs are free for a new obračun; the number is not used again.
- An obračun is **"Zatvoren"** once every job of it is on an invoice or paid in full. It
  stays on the list of all obračuni. When an invoice is cancelled its jobs wait on their
  obračun again, which is open again.

**What the application does when an R1 is made:**

- Gives the invoice the next number and today's date. The shape of the invoice number is
  a setting.
- Keeps the laboratory's details and the clinic's name, address and OIB as of that day,
  and one line per job. On the PDF a line says the work type alone (since 2027-01-01;
  before, it also said the job's number and the doctor). **A job with several kinds of
  work is printed as one line per kind** with that kind's amount ("Keramička krunica
  × 3 … 300,00 €"; since 2027-01-02), when its price is known kind by kind; a job
  whose price is one typed figure is printed as one line that names all its kinds. On
  the owner's lists an invoice still shows one row per job. **No patient is ever on an
  invoice**, and nothing of the obračun.
- Draws the PDF in the owner's browser (A4, Croatian letters, more pages when needed) and
  stores it. If it does not arrive, the invoice keeps its number, shows "PDF nije
  spremljen" with a button "Dovrši", and nobody else sees it until then.
- Pressing twice makes one invoice.

An R1 from jobs is made only from an obračun. The laboratory's details ("Podaci za račun")
are needed for "Izradi R1", not for an obračun.

**Cash documents made before 2026-12-30** ("Obračun G-1/2027", made with the old switch
"Gotovina") stay readable where they exist: the owner and the clinic see them, the
accountant never does. Nothing makes a new one.

**Uploading an invoice ("Učitaj račun")**: the PDF of an invoice made elsewhere, with its
number, clinic, dates and total. Its data can be corrected later; an uploaded invoice is
always an R1.

**The owner's list of invoices:**

- Search by number, filter by clinic and by date of issue, pages.
- Each row is named "Račun 12/2027", with a badge "R1".
- "Prikaži iznose" shows the amounts and, for documents made here, "Plaćeno … · preostalo
  …" with the status.
- **"Upiši uplatu"** on an invoice made here opens the payment form already filled in:
  the invoice's unpaid jobs ticked, their sum and the invoice's number. If everything is
  paid it says so.
- **"Poslovi na računu"** on a document made here opens its lines: the patient, each job
  (a link to the job) with how far it is today and its price, a line per kind of work
  the invoice holds of a job with several, and the total. It is read
  when opened and dropped when closed. Only the owner has it.
- "Uplate ordinacije" opens the clinic's financial page.
- "Preuzmi račun" (an old cash document keeps "Preuzmi PDF"); "Storniraj".
- **"Preuzmi izjavu"** on an R1 made from jobs that stands: the declaration of the
  products on it (below).
- "Preuzmi sve s popisa": one ZIP with the PDFs and a list for Excel. Cash documents are
  left out of it.

**The declaration ("Izjava o proizvodnji i uporabi proizvoda izrađenih po narudžbi")**,
the statement of Annex XIII of Regulation (EU) 2017/745, on the laboratory's own form:

- "Preuzmi izjavu" opens two fields: the number (one more than the number the
  laboratory used last, 1 for the first, or the number this declaration already has)
  and **"Datum"** (today). The owner confirms or changes each, and the sheet is saved
  as a PDF ("Izjava-12.pdf"). Pressing the button again later shows what was saved,
  and both can be changed again. **The place is shown and not typed** (since
  2027-01-02): "Mjesto: Osijek", always the city of the laboratory's address ("Podaci
  za račun"). When the address names no city the window says so, and the sheet has
  the day alone until the address is entered.
- The sheet is the laboratory's form filled in: "Redni broj izjave"; the clinic's name as
  the invoice says it; "Redni broj radnog naloga" is the number of the clinic's purchase
  order that holds the invoiced items (several numbers, with commas, when they are on
  several orders), and the patient's name while the clinic has made none; the
  laboratory's name and address as the invoice says them; one row per kind of work of
  each job that is on the invoice (since 2027-01-02; a job with one kind is one row; a
  kind paid in cash or put on another invoice is not on this declaration) with, for
  each material used on the stages done for that kind and on the stages done for the
  whole job, its name and LOT number (what was entered by mistake and taken back is
  left out); "DA" is marked in every row; the patient's name is on the last line. A partner laboratory's job without a
  patient is named by its number instead.
- The line "Mjesto, datum" says the place and the day ("Split, 02.01.2027."). The name
  and the signature are left empty, to be written by hand.
- A page of the form has seven rows; a longer declaration goes on with further pages.
- Only the number and the day are kept. The sheet is drawn again every time
  from the data of that moment and is stored nowhere, so the owner keeps the saved PDF.
- The owner only. The accountant, the employees and the clinic get no declaration.
- A cancelled invoice and an uploaded invoice have none.

**Rules:**

- A document made here is never corrected or deleted, only cancelled ("Storniraj", with a
  reason). It stays on every list marked "Stornirano", its number is never used again, a
  cancellation cannot be undone, and its jobs wait on their obračun again, from which a
  new invoice can be made.
- While a job is on a document that stands, its price cannot be changed.
- A document past its day of payment with something owed is "Dospjelo"; the owner's first
  page says how many there are and opens a list of them.
- **Nothing is fiscalised or sent anywhere, and no VAT is calculated.** The total is the
  sum of the prices the owner typed.

**"Podaci za račun"** (under settings): the laboratory's name, address, OIB, IBAN,
contact, a sentence printed at the bottom of every invoice, the number of days for
payment, and the shape of the number. Without name, address and OIB no invoice can be
made.

## 18. What a clinic sees of money

On the dentist's pages "Ordinacija" (the debt and the obračuni) and **"Računi"** (the
invoices; a page of its own in the menu since 2027-01-01, on a phone reached from
"Profil"), and, for the purchase orders, on the page of each job:

- **"Dugovanje prema laboratoriju"**: the total to pay, then each job that is not paid in
  full, with what is left (and of how much, when part is paid), its day of payment, and
  "Dospjelo" when that day has passed. Each job links to its page. A job counts as owed as
  soon as it has a price, the same way as on the owner's page for that clinic.
- **"Obračuni"**: every obračun the laboratory made for the clinic, always: the number,
  "Otvoren" or "Zatvoren", the patient, the dentist, each job (a link to it) with its
  price, what is paid of it and "Na računu 12/2027" or "Bez računa", and the totals (all,
  paid, to pay). A job with several kinds of work is a line per kind there too, as on
  the laboratory's list, and a line the clinic ordered says "Narudžbenica N-1/2027".
  Cancelled ones are not shown.
- **"Računi"** (the page): the clinic's R1 invoices (from the start;
  the owner can switch that off for a clinic with "Prestani prikazivati račune
  ordinaciji"), each with number, dates, amount, "Plaćeno … · preostalo …", a status
  badge, "Stornirano" where that applies, and "Preuzmi PDF".
- **"Kreiraj narudžbenicu"** on the page of a job (since 2027-01-02; the purchase order
  now comes BEFORE the invoice: narudžbenica, R1, izjava). The card "Narudžbenice" on
  the doctor's page of a job the laboratory accepted:
  - The doctor presses "Kreiraj narudžbenicu", ticks the kinds of work of the job that
    go on the order (a job of one kind starts ticked) and confirms: the order is made
    and saved as a PDF ("Narudzbenica-N-1-2027.pdf").
  - The order names the clinic (buyer) and the laboratory ("Dobavljač"), has a number in
    the clinic's own series of the year and the day it was made, the job's number and
    the doctor, and a row per kind with its quantity. **No price, no total, no material
    and no patient** is on it.
  - A job can have several orders, and a kind of work is on one of them. Once every
    kind is ordered the card says so and the button is gone.
  - **"Poništi"** (with a question) takes an order back while the laboratory has made
    no invoice for any of its items. It stays on the list as "Poništena", keeps its
    number, cannot be downloaded any more, and its kinds can be ordered again. Once an
    item is on an R1 the order cannot be taken back (the message names the invoice).
  - "Preuzmi" gives the same document again, with the clinic's logo of that moment
    (the logo is still put in place on "Računi").
  - **The laboratory's owner sees the same list on the owner's page of the job, right
    under "Datoteke"**, and downloads each order that stands. The laboratory makes and
    cancels none. The laboratory's copy has no logo. Employees and the accountant see
    nothing of an order.
  - A kind of work that is on an order cannot be taken off the job; cancel the order
    first.
  - An order can be made for a finished job too, and for a kind that was paid in cash.
- **Orders made from an invoice before 2027-01-02** stay: such an invoice on "Računi"
  has "Preuzmi narudžbenicu", which gives the same document as before (the invoice's
  lines and total). No new order is made from an invoice.

A dentist does not see: the payments themselves (when, how), the laboratory's price list,
costs, the clinic's credit, anything of another clinic. A dentist's job page shows no
money.

The intended use: the owner delivers the work, the dentist sees what is due, pays in cash,
and the owner presses "Upiši uplatu" on the document; the dentist's page then shows it
paid.

## 19. The accountant

The accountant's whole application is one list: "Računi".

- R1 invoices only (made here or uploaded), once their PDF has arrived: number, clinic,
  dates, amount, kind, "Stornirano" with its reason.
- Search by number, filter by clinic and date of issue, choose a month.
- "Preuzmi račun" for one, "Preuzmi sve s popisa" for the month (a ZIP with the PDFs and a
  list for Excel).
- Read only. Nothing of payments, jobs, prices, patients, obračuni or declarations.

## 20. Salaries and the monthly result

**"Zaposlenici"** (owner):

- A month, with "Prethodni mjesec", "Sljedeći mjesec", "Ovaj mjesec".
- A closed section "Plaće i radno vrijeme". Open, it lists every employee with four
  optional fields: "Plaća (€)", "Radno vrijeme (sati)", "Isplaćeno (€)", "Napomena". An
  empty field is "not entered", never zero.
- "Prepiši iz prošlog mjeseca" fills empty salary and hours fields from the month before.
- The month's totals under the form.
- **Nothing is calculated**: every figure is typed by the owner. Nothing about an employee
  is derived from stages or history.

**"Mjesečni rezultat"** (from "Financije" and "Zaposlenici"):

- Says at its top that it is an internal estimate and does not replace bookkeeping.
- A year; a closed section; one row per month: revenue, materials, salaries, external
  costs, the result and the margin, and the year as the last row.
- A switch "Fakturirano" / "Naplaćeno" chooses what counts as revenue; the two are never
  added. "Fakturirano" counts R1 invoices by date of issue, cancelled ones left out; a
  job paid in cash without an invoice is in "Naplaćeno" only.
- A month in which something is missing (a used LOT without a price, revenue or costs but
  no salaries) is marked "Nepotpuno" with the reason.
- The page says which month each figure belongs to and that overheads are not included.
- "Preuzmi Excel": one file for the year.

## 21. Settings, export, retention, backups

Owner, "Postavke":

- **Deadline warning**: how many days before a deadline the warning comes.
- **Podaci za račun** (section 17).
- **Izvoz podataka**: Excel files of jobs (by clinic, period, archived or all, with or
  without the patient), materials and LOTs with every change of stock (with or without
  prices), clinics and dentists, the financial report; and the documentation of up to 25
  jobs as a ZIP with each job's workbook and files. Files are built in the browser. Every
  export is recorded: who, when, which filters, how many rows.
- **Čuvanje podataka** (retention): a period in years for patient data and one for job
  files, both empty until the owner enters them. A job whose period has passed or passes
  within 30 days is listed and announced on the first page. Deleting is one job at a time
  and asks for the job's number to be typed. It removes the patient's name, reference and
  case description, or all files of the job, also from old audit entries. The job, its
  stages, materials, history, messages and invoices stay.
- **Sigurnosne kopije**: the log of backups and whether the last one worked.

**Backups** (commands on the server, outside the application):

- `npm run backup`: the whole database in one snapshot and every stored file, encrypted
  with a passphrase, written to one folder and copied away by a command of the owner's
  choice. Each run reports to the application.
- `npm run backup:restore`: into an empty project with the same migrations; it checks
  every table and file afterwards and refuses any other target.
- `npm run backup:rehearse`: backup, restore and the alarm on two local stacks.
- A GitHub workflow can run the backup daily once it is switched on.

**Audit log**: every change of an audited table is recorded with the whole row, who and
when, and cannot be edited or deleted by anyone.

## 22. Installed application (PWA)

- A manifest and icons (also for iPhone, and a maskable one for Android).
- A page shown when there is no connection.
- A notice when a newer version is running ("Dostupna je nova verzija aplikacije.",
  "Osvježi"). A new version is never loaded by itself, so a person in the middle of a form
  loses nothing.
- The device stores only the offline page and one icon. No page, data or file of the
  application is kept on the device.

## 23. Security and privacy

- **Permissions in the database**: Row Level Security on every table; every function
  checks the caller's role itself. An automated audit tries every table, function and
  storage bucket as every role, and as pending, rejected and deactivated accounts.
- **Role and status** are read from the database on every request, never from the session
  or cached.
- **Storage is private**: no public link exists. A download link lives 60 seconds; a
  picture link 10 minutes for a dentist and one hour for the owner.
- **Security headers** on every answer, with a Content Security Policy that allows only
  the application and its Supabase project.
- **Error reports** hold the page as a pattern, the kind of error and a scrubbed message:
  never an address, an id or a value.
- **Sign-in attempts** are counted as hashes, kept for one day.
- **Money stays closed** on the owner's screens until asked for (section 16).
- **Append-only records**: payments, stock changes, assignments, messages, the audit log.
  Mistakes are corrected with a reversal that stays in the history.
- **Invented data only** in the demo and in every test.

## 24. Demo

- `npm run demo` starts a local stack with an invented laboratory: 1 owner, 5 employees,
  3 clinics, 5 dentists, 1 accountant, 31 jobs in every state, materials and LOTs,
  messages, files, payments, six obračuni (three open: one untouched with three finished
  jobs, one half-way with an invoice and a cash payment, one waiting for cash), invoices
  (three cancelled) and two months of salaries. Every start is a clean demo.
- The hosted Supabase project `gkbahrrcbdfhziwlznpr` is the **demo project**: every login
  ends in `@lab.test`. Real data belong in a separate project.
- The temporary "Uloga" menu that switched between demo accounts was removed on
  2026-12-31.

## 25. Technical basis

- **Application**: Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, hosted on
  Vercel.
- **Data**: Supabase (PostgreSQL, Auth, Storage). 24 migrations; every schema change is a
  new migration.
- **Speed** (2026-12-30): the server's code runs in Frankfurt, beside the database
  (`vercel.json`); a page asks for all its data at once, together with the check of the
  role; a click is answered immediately by a bar along the top, the faded old page and
  the highlighted item of the menu, until the new page is there.
- **Tests** (all passing on 2026-12-31, with the two-step sign-in switched on):
  - 695 unit tests;
  - 3,141 database tests of permissions and functions;
  - 363 browser tests on desktop and phone sizes (330 run, 33 skipped: each of those is
    written for one of the two screen sizes only, or needs to run once and not on both).
- **Commands**: listed in `CLAUDE.md`.

## 26. Not built, switched off, or open

| Item                                         | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Two-step sign-in for the owner               | Built and **switched on** (2026-12-31). It was off for the MVP from 2026-12-29.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Many laboratories in one platform            | **Built, and live since 2026-12-31.** The database records which laboratory every row belongs to and which clinic works with which laboratory, refuses a write or a direct read across laboratories, every function answers with the caller's laboratory's rows only (a test calls each of them as a second laboratory's people), each laboratory has its own series of numbers, settings, details for invoices and names, and the administrator opens a laboratory together with its owner's invitation ("Laboratoriji"). A clinic and a laboratory connect by code, a clinic sees its jobs at all its laboratories with one account and chooses the laboratory on "Novi upit" (section 4). That one laboratory reads and changes nothing of another is tested in the database (every table, function and stored file) and through the application. Decided against (the owner, 2026-12-31): a clinic's doctors inviting colleagues, and merging a laboratory's hand-made record of a clinic with the clinic's own account: every account of a doctor comes from the administrator. |
| Ordering from other laboratories, one login  | Not built (step 2 of the free tier): a laboratory's owner switching between "the laboratory" and "ordering". It changes the core of the permissions and waits for the owner's yes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Declarations (Phase 13)                      | Built as the owner described it on 2027-01-02 (section 17): a sheet on the laboratory's form, drawn on request. Not built of the original plan: a stored copy with versions, sharing with the clinic, the check before it is made.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Phase 15                                     | Not approved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Fiscalisation, e-invoices, VAT               | Not built, by the owner's decision. Whether invoices may be issued this way is a question for the accountant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Cash paid without an invoice                 | The application records it; whether it is allowed is a question for the accountant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| E-mail notifications                         | Not built. Only the sign-in e-mails of Supabase exist, still with English templates.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Scheduled jobs                               | None. The deadline check runs when the owner opens the application.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Deleting a file by hand                      | Not possible; files leave only through retention.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Charts, barcode reader, ordering of material | Not built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Production set-up                            | A separate real project, backup storage and its schedule, error monitoring and the paperwork are the owner's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Checks only people can do                    | The scenarios by hand on a real phone, a first-time user, the accountant downloading a month without help.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**No real patient data may enter the system until the items of `OWNER_TODO.md`, section 8
are done.**
