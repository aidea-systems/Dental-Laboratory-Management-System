# PROGRESS

Current state of the build. Updated at the end of every phase (BUILD_PHASES 1.1 rule 6).

| Phase | Result                               | State                                                                                                                                                                                                              |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Project runs, deploys, and tests run | **Built. CI and the preview are still open**: the owner sets up GitHub, Supabase and Vercel after Phase 1.                                                                                                         |
| 1     | Login, roles, clinics, approval      | **Built and tested on this machine.** On the real Supabase project, creating the owner, invitations and signing in as every role worked (2026-12-27). Registration, e-mails and password reset have not run there. |
| 2     | Templates, jobs, job numbers         | **Built and tested on this machine.** Uses the defaults for Q1 and Q3. On the real project jobs were created and the job card was used as part of the file check; its other screens have not run there.            |
| 3     | Files: upload, versions, sharing     | **Built and tested, on this machine and against the real Supabase Storage** (2026-12-27). Not tried: a real phone, files near the size limit.                                                                      |
| 4     | Dentist inquiry                      | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**. Not tried: a real phone.                                                                     |
| 5     | Production by employees              | **Built and tested on this machine** (2026-12-28). Its migration is **not applied to the real Supabase project yet**, nor is Phase 4's. Not tried: a real phone. Materials in "Završi fazu" come with Phase 6.     |
| 6-15  |                                      | Not started.                                                                                                                                                                                                       |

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
- **Not pushed:** the commits of Phases 4 and 5 are on this computer only; the push to
  GitHub needs the owner's yes.
- **Not done yet:** Vercel, Site URL and e-mail templates, the owner account.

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
- **"Završi fazu" records no materials yet.** Phase 6 replaces the function and adds them
  to the same form.
- **An employee sees the names of everyone in the laboratory, the owner included, and the
  notes colleagues left on a job's stages** (P109, permission matrix 4.8). Former
  employees stay named in the history.
- **A stage stays with an employee whose account was switched off** (P121) until somebody
  takes it over or the owner moves it. Nothing warns the owner about it yet.
- **An employee's unfinished note lives on one device** (P113), like a dentist's draft.
- **The owner is told nothing about production** (P118): no notification when a stage is
  taken, completed or taken over, or when a job is done. The job card and its history
  show it; the overview comes in Phase 8.
- **"Moja aktivnost" shows the last 50 completed stages**, without search or dates to
  choose.
- **The quick reasons for taking over are fixed** (P106); the quick phrases for notes are
  the owner's. No phrase exists until the owner adds one.
- **The calendar button of a date field is untested on real phones.** Typing the date
  always works.
- **A job list longer than 200 open jobs is cut**, with a line saying so. Phase 8 adds
  filters and search. The same holds for the owner's inquiries and a dentist's list.
- **The Phase 4 and Phase 5 migrations are not on the real Supabase project.** The app
  built from the current code asks for columns and functions that do not exist there until
  both are applied, in order.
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
