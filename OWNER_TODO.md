# Owner to-do list

Everything that needs **your** accounts, your computer or your decisions. Nothing here can be
done from inside the code. It is updated at the end of every phase; do it once all phases are
built, or earlier if you want fewer surprises (see the note below).

Do the steps in this order. Each one says how you know it worked.

> **Why earlier is cheaper.** Until step 3 is done, the app has only ever talked to a local
> stand-in for Supabase. Every phase built before that adds to what is untested against the
> real service. Steps 1 to 3 take about an hour and can be done at any time without waiting
> for the remaining phases.
>
> **Files (Phase 3) are kept by Supabase Storage.** On this computer they are tested against
> a stand-in that applies the real permission rules. On 2026-12-27 they were also checked
> once on your Supabase project, with invented accounts and files that were removed again;
> `PROGRESS.md` (Phase 3, "What the real Supabase Storage showed") has the results.

---

## 1. Docker Desktop (your computer)

Lets every test run against a complete local Supabase, Storage included: about 20 minutes,
no account needed.

- [ ] Install Docker Desktop and start it.
- [ ] In the project folder run `npm run db:start`. It prints a URL and two keys.
- [ ] Run `npm run test:db`. **Worked if:** every file says `ok`.
- [ ] Run `npm run db:types`, then `git diff lib/supabase/database.types.ts`. Only
      formatting should differ (the file is generated from the hosted project already).
- [ ] Run the browser tests against it (PowerShell):
      `$env:E2E_SUPABASE_URL="http://127.0.0.1:54321"`, then set
      `E2E_SUPABASE_PUBLISHABLE_KEY` and `E2E_SUPABASE_SECRET_KEY` to the printed keys, then
      `npm run test:e2e`. **Worked if:** all tests pass. If some fail, send Claude the output:
      this is the first run against real Supabase Auth.

## 2. GitHub

- [x] Create a **private** repository (no README, no licence: the project has its own files).
- [x] In the project folder:
      `git remote add origin <address of the repository>` and `git push -u origin main`.
- [ ] Open the repository's "Actions" tab. **Worked if:** the run called "CI" is green. If it
      is red, send Claude the failing step; CI has never run before.

## 3. Supabase project (the real database)

- [x] Create a project in an **EU region** (Frankfurt is the usual choice). Save the database
      password in a password manager.
- [x] Apply the database: `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
- [ ] In the dashboard, under Authentication:
  - [ ] URL configuration: set the Site URL to the address of the app (from step 4).
  - [ ] E-mail templates: paste `supabase/templates/recovery.html` into "Reset password" and
        `supabase/templates/confirmation.html` into "Confirm signup". The subjects are in
        `supabase/config.jsonc`.
  - [ ] Minimum password length: 8.
  - [ ] Decide: must a dentist confirm their e-mail address after registering? (Recommended:
        yes. Tell Claude what you chose.)
- [x] Copy `.env.example` to `.env.local` and fill in the project URL, the publishable key
      and the secret key (Project Settings, API keys). **Never** put the secret key in a
      chat, an e-mail or git.
- [ ] Under Storage, Settings: look at "Upload file size limit". On the free plan it cannot
      be more than 50 MB, and that is what this project does today (measured: 40 MB is
      accepted, 60 MB is refused). The app is set to 100 MB; a file over the project's
      limit is refused with "Datoteka je veća od dopuštene veličine." On a paid plan set it to 100 MB or
      more.
- [ ] After every phase that changes the database, the new migration has to be applied to
      this project (`npx supabase db push`). Claude does it, and asks you first each time.
- [ ] Create the owner account: `npm run setup:owner`.
- [ ] Run `npm run dev`, open http://localhost:3000 and sign in. **Worked if:** you land on
      the owner's home page.

## 4. Vercel (the public address)

- [ ] Import the GitHub repository into Vercel.
- [ ] Add the three variables from `.env.example` under Settings, Environment Variables.
- [ ] Choose a European region for the functions, close to the database.
- [ ] Deploy. Put the address Vercel gives you into Supabase as the Site URL (step 3).
- [ ] **Worked if:** you can sign in on the Vercel address, and "Zaboravili ste lozinku?"
      sends an e-mail whose link opens the app.
- [ ] **Files on a phone** (Phase 3). Open the Vercel address on an iPhone and on an Android
      phone, on mobile data, and on an invented job: take a photo with the camera and add
      it, add several photos from the library at once, add an STL file of the size you
      really get. Switch to flight mode for a few seconds during the STL upload.
      **Worked if:** every file arrives and can be downloaded again. Use invented or empty
      objects only, no patient.

## 5. Resend (sending e-mail)

Supabase's built-in sender is for testing only. Real users need a real sender for password
resets and e-mail confirmation (BUILD_PHASES D28).

- [ ] Create a Resend account and add the domain you will send from.
- [ ] Add the DNS records Resend shows to your domain, and wait until it says "verified".
- [ ] Create SMTP credentials (or an API key) in Resend.
- [ ] In Supabase, Authentication settings, switch on custom SMTP and enter them, with a
      sender such as `no-reply@your-domain`.
- [ ] **Worked if:** a password-reset e-mail arrives in an ordinary inbox, not in spam.

Not needed yet: the app does not send invitation or notification e-mails itself. If a later
phase adds that, a line will be added here.

## 6. Questions for the laboratory

Development continues with the defaults below. A different answer means rework, and the
first three are the expensive ones (BUILD_PHASES section 7).

- [ ] **Q1** May employees see the patient's name or code? Default: **no**. Built in since
      Phase 2: patient data is in a table employees cannot read.
- [ ] **Q3** Do two people ever work on different parts of one job at the same time?
      Default: **no**, one active stage per job. Built in since Phase 2: the database
      refuses a second active stage.
- [ ] **Q13** How big are typical STL files, and how many jobs are there a month? Default:
      100 MB limit, built in since Phase 3 as a setting. (Supabase's free plan allows 50 MB
      per file and little space in total: one job with scans and photos can take 100 MB.
      Its pricing page has the current numbers.)
- [ ] **New in Phase 3: may a file be deleted, and by whom?** Today nobody can delete a file;
      one uploaded by mistake can be hidden from the clinic and stays on the job. Options:
      the owner may delete any file; or only a file that was never shared; or nobody
      (as now).
- [ ] **New in Phase 3: is "Prestani dijeliti" strong enough?** It hides a file from the
      clinic from that moment. It cannot take back a copy a dentist has already downloaded,
      and Supabase may hand that same dentist the same copy again for a while (measured on
      your project). Nobody gets a file they had not already downloaded. Making it stricter
      is possible but changes one of the build rules (how download links are made); say
      whether you want that before Phase 4.
- [ ] **New in Phase 3: which kinds of file do you really receive?** Accepted now: STL;
      photos (JPG, PNG, WebP, HEIC); as attachments also PDF, PLY, OBJ, 3MF, DICOM, ZIP,
      Word, Excel and text. Anything else is refused.
- [ ] **Q2** Should a dentist see the jobs of colleagues in the same clinic? Default: yes.
- [ ] **Q4** Can every employee do every stage? What are the real production templates?
      Default: yes; the examples from the specification.
- [ ] **Q5** May a LOT entered by an employee be used before you review it? Are expired LOTs
      blocked? Default: yes; yes.
- [ ] **Q6** A current declaration as a sample, and who confirms its text. (Phase 13)
- [ ] **Q7** How long is each kind of record kept? Which products count as implantable?
- [ ] **Q8** Is the laboratory in the VAT system? What issues e-invoices today? (Phase 12)
- [ ] **Q9** What exactly does the accountant need, and in which format? (Phases 11, 12)
- [ ] **Q10** How are cash payments documented today? (Phase 11)
- [ ] **Q11** Payment terms, and which debt is settled first? (Phase 11)
- [ ] **Q12** Are salaries entered as gross or as total employer cost? (Phase 14)
- [ ] **Q14** Are corrections after delivery normal? Are they charged?
- [ ] **Q15** Is a Croatian interface right for everyone, dentists included?

## 7. Decisions Claude made for you

Each phase lists the choices made where the documents were silent, in `PROGRESS.md` under
"Decisions made in Phase N" (P1, P2, ...). Read them once and say which you want changed.

- [ ] Phase 0: P1 to P17
- [ ] Phase 1: P18 to P37
- [ ] Phase 2: P38 to P56. Two to read first:
  - **P40** The instruction for the laboratory is stored apart from the job, so that a
    dentist can never read it. This differs from the data model in BUILD_PHASES section 5.
  - **P53** Dates are typed as `27.12.2026.` (with a calendar button) instead of using the
    browser's own date field, which shows the American order in an English browser.
- [ ] Phase 3: P57 to P78. Three to read first:
  - **P57** Only you upload files for now. Dentists get their file screens and uploads in
    Phase 4, employees in Phase 5.
  - **P67** A file cannot be deleted (see the question in section 6).
  - **P65** The photo gallery shows the full photographs; small preview pictures are a paid
    Supabase feature.

## 8. Before any real patient data

- [ ] Phase 10 is finished (two-step sign-in for the owner, backups, export, retention).
- [ ] Steps 1 to 5 above are done and their checks passed.
- [ ] The Supabase plan is chosen. Compare the plans against what Phase 3 (largest file) and
      Phase 10 (backups you can restore from) say is needed; check the current limits on
      Supabase's pricing page, they change.
- [ ] The demo accounts and all invented data are removed from the real project.
