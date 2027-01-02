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
>
> **Your Supabase project `gkbahrrcbdfhziwlznpr` is the demo project.** Every migration
> is applied (2026-12-30), it holds the demo laboratory (34 invented jobs, every role, a
> partner laboratory, every login ending in `@lab.test`), and every commit is on GitHub.
> Do not run `npm run setup:owner` on it, and do not put real data in it: the
> laboratory's real data go in a separate project (Phase 10 section below).
>
> **Live on the demo since 2026-12-30** (pushed, migrations applied and the demo made
> again, on your yes): the "obračun" before invoicing with the mandatory patient, partner
> laboratories, and sending invoices by e-mail. Two of them need settings on Vercel that
> only you can enter:
>
> - **The partner laboratory's "Demo" button**: `DEMO_VIEWER` = `on` and `DEMO_URL` =
>   `/demo`, then redeploy (section 4). Until then the button is not shown. To see the
>   partner's pages: sign in as `partner@lab.test`.
> - **"Pošalji e-poštom" on "Računi"**: hidden until Resend is connected
>   (`RESEND_API_KEY` and `EMAIL_FROM`, section 5). On your computer (`npm run local`)
>   it can be tried now; nothing is really sent there, and what would have gone out is
>   listed at http://127.0.0.1:54421/__lite/sent-emails.
>
> **Logos (2026-12-30)**: on "Postavke", "Podaci za račun" there is a card "Logo na
> računima" (your laboratory's logo, drawn on every invoice you make from then on), and
> a dentist has "Logo na narudžbenicama" on "Ordinacija" (the clinic's logo, drawn on its
> purchase orders). A PNG picture; a logo on a transparent or white background looks best.
> Nothing to set up: the database part is on the hosted demo project. The demo there has
> no logo yet (it was made before this existed), so upload one yourself to see it on an
> invoice; `npm run local` starts with both logos in place.
>
> **To try it on your computer now: `npm run local`** (one window; stop any `npm run dev`
> and `npm run demo` first), then open http://localhost:3000. `npm run dev` by itself
> uses the hosted demo database.
>
> **Five obračuni for trying things out** (you asked on 2026-12-30): every `npm run local`
> now starts with O-90 to O-94 on top of the demo, each one invented patient of "Doktor
> Demo" (Ordinacija Demo) with three priced jobs and nothing made of them yet. O-92 has a
> job still in production; the patient of O-93 has a fourth finished job on no obračun,
> for "Dodaj posao". The next obračun you make yourself is O-95. They are on your computer
> only: the demo of the hosted project does not get them.
>
> **The owner's second step (two-step sign-in) is switched on again** (you asked on
> 2026-12-31): after the password the owner types a code from an authenticator
> application (Google Authenticator, Microsoft Authenticator, a password manager). The
> first sign-in of an owner shows a QR picture to scan. The boxes about the second step
> in section 8 apply again. **Whoever signs in first as an owner sets the device up and
> holds it**; if a device is lost, `docs/second-step-recovery.md` says what to do. On
> your computer (`npm run local`) no phone is needed: the window prints an address that
> shows the demo owner's code.
>
> **The "Uloga" menu is gone** (you asked on 2026-12-31): to look at another role, log out
> and sign in as that account. `DEMO_SWITCHER` on Vercel does nothing any more and can
> be deleted there.
>
> **The platform of many laboratories is live (2026-12-31, evening).** On your yes it
> was pushed to GitHub and its six migrations were applied to the Supabase project.
> Nothing of the demo was deleted: it is now one laboratory, called "Zubotehnički
> laboratorij Demo" (as on its invoices; you can rename it on "Laboratoriji"), and every
> clinic and the laboratory have a code. Checked afterwards, reading only: no row lost,
> the same lists as before, the live site opens the owner's pages on the new database.
>
> **Going to production: yours to do, in this order.**
>
> 1. **Make your administrator account**, in a terminal in this folder:
>    `npm run setup:admin`. It first says which project it writes to (it must name
>    `gkbahrrcbdfhziwlznpr`), then asks for your name, your e-mail address and a
>    password (12 characters at least, typed twice, not shown). **Choose a new
>    password: the one you wrote in the chat should be treated as known to others and
>    used nowhere.** **Worked if:** it says "The system administrator … is ready."
> 2. **Sign in on the website** ("Prijava"). The first time it shows a QR picture: scan
>    it with an authenticator application and type the code. Add a second device on
>    "Profil", "Uređaji za prijavu", the same day: an administrator who loses the only
>    device is the one case nobody inside the application can help
>    (`docs/second-step-recovery.md`).
> 3. **Open the first real laboratory**: "Laboratoriji", "Novi laboratorij": its name,
>    and its owner's name and e-mail address; "Otvori laboratorij". The dialog shows
>    the invitation link: copy it and send it to the owner yourself (until Resend is
>    connected, section 5; from then on the invitation is e-mailed by itself). The owner opens it, chooses a
>    password and sets up their own code at the first sign-in. **The laboratory starts
>    empty**: its owner adds work types, templates, clinics, employees and the
>    accountant. It sees nothing of the demo laboratory, and the demo stays as it is.
> 4. **Check the separation once on the real service.** Sign in as the demo's visitor
>    (`gost@lab.test`, the demo password; it has no second step and can change
>    nothing), open any job and copy its address. Then sign in as the new laboratory's
>    owner and paste that address: it must say "Stranica ne postoji". Everything else
>    of the proof ran on this computer, where Storage is a stand-in; nothing on the
>    hosted project could be tried before your account existed.
> 5. **Switch sign-ups off in Supabase**: Authentication, Sign In / Providers, "Allow new
>    users to sign up" off. The registration page is gone, but until this switch is off
>    somebody who knows the project's address can still make a login that waits for
>    approval (it can read nothing). Then invite somebody once and open the link, to see
>    that an invitation still makes its account; tell Claude if it does not.
> 6. **How a doctor gets an account** (your words of 2026-12-31: the laboratory gives the
>    doctor your website, the doctor reaches out, you create the profile, they connect
>    by code):
>    - The doctor writes to you: "Registracija" on the website opens a message to
>      `info@aidea-systems.com`.
>    - You open the clinic with its first doctor in one form (since 2027-01-01, as you
>      open a laboratory): "Ordinacije", "Nova ordinacija": the kind ("Ordinacija" or
>      "Partnerski laboratorij"), its details, and the name and e-mail address of the
>      person who signs in first; "Otvori ordinaciju". The dialog shows the invitation
>      link. **Once Resend is connected (section 5) the invitation is e-mailed to that
>      person by itself**; until then copy the link and send it. The clinic is marked
>      "Bez laboratorija" until a code connects it.
>    - **Open the first real laboratory (item 3) before the first clinic.** While the
>      demo laboratory is the only one, a clinic you open is given to it.
>    - The doctor signs in, opens "Ordinacija", "Poveži se s laboratorijem" and types
>      the code the laboratory gave them (the owner reads it on "Ordinacije"). Or the
>      other way round: the doctor reads the clinic's code on "Ordinacija" and the
>      laboratory types it ("Poveži kodom").
>    - A second doctor of the same clinic: "Korisnici", "Pozovi korisnika", "Uloga":
>      Doktor, the clinic, the name and the e-mail address.
>    - **If the laboratory already keeps that clinic on its list, with jobs**, and the
>      doctor should read those jobs: add no new clinic. Choose the laboratory's clinic
>      in the invitation and, under "Doktor u evidenciji", the doctor the laboratory
>      wrote down. A new clinic would be a second record of the same clinic, and
>      nothing merges two records (your decision of 2026-12-31).
> 7. ~~Say yes to laboratories losing "Pozovi" for doctors~~ **Done on 2026-12-31**
>    (pushed, its migration applied): an owner invites employees and the accountant
>    only; the page of a clinic and "Korisnici" tell the owner that a doctor's account
>    comes from you and where the doctor asks for it. An invitation of a doctor that an
>    owner made before stays valid until it expires (seven days) or the owner revokes
>    it. The demo's doctors keep their accounts.
> 8. **Look at the new front page and read its texts.** It was made again on
>    2026-12-31 with the design skills you installed (what a laboratory gets is on the
>    first screen). The texts are in `messages/hr.json`, the group `site`: they
>    describe what the application does today, in Claude's Croatian; say what to
>    change. The name on it is "Dentalni laboratorij"; say if the product has another
>    name. The examples on it are invented (JOB-0142, "Ordinacija Primjer"). Its last
>    section now says that you open the account of a laboratory or of a clinic ("vašeg
>    laboratorija ili vaše ordinacije"), since doctors are sent to that page.
>
> **Good to know:**
>
> - **`npm run demo:reset` stops working on this project once your administrator
>   account exists there**: it refuses a project with a login that is not a demo's.
>   That is on purpose; say so if you still need a way to remake the demo data.
> - **What a laboratory and a clinic do with each other.** Either side ends the work
>   with "Prekini suradnju" (what they did together stays readable and payable) and
>   replaces its code with "Zamijeni kod". A clinic with one account sees its jobs at
>   all its laboratories, each marked with the laboratory's name, and "Novi upit" asks
>   which laboratory. A clinic changes its own name, address, OIB, e-mail and phone
>   once one of its doctors has an account. A laboratory still adds a clinic by hand
>   ("Nova ordinacija") and writes its doctors down, for the jobs it enters itself:
>   such a clinic has no sign-in.
> - **Once a clinic works by code, its accounts are yours alone to close as well**: no
>   laboratory can add a doctor to it or deactivate its people (an account of a clinic
>   reads the clinic's jobs at every laboratory).
> - An account that somebody made without an invitation is yours to approve or reject
>   ("Čekaju odobrenje" on your first page). Switching sign-ups off (item 5) ends such
>   accounts.
> - **To try any of this on your computer:** `npm run local`, then sign in as
>   `admin@lab.test` (the window prints the address that shows its code). The demo
>   there starts with a second, empty laboratory, "Laboratorij Drugi" (owner
>   `vlasnik2@lab.test`, the demo password). For the codes: sign in as
>   `doktor@lab.test`, open "Ordinacija" and type the code that `vlasnik2@lab.test`
>   reads on "Ordinacije".
>
> **Live since 2027-01-01, evening** (you said "yes push it and apply the migration"):
> an R1 for a job that is still in production; "Nova ordinacija" with the invitation of
> its first person, and invitations by e-mail (sent once Resend is connected); the free
> tier (below); the message of the OIB field; the doctor's page "Računi" and the new
> line of a doctor's job; the authenticator for clinic people (below). The code is on
> GitHub and Vercel, and the Supabase project has all 43 migrations. Checked on the
> real database: a doctor's password alone now reads nothing. **Yours to try on the
> live application**, because nothing was clicked there: a doctor's first sign-in with
> an authenticator app, "Računi", and "Laboratoriji" → "Novi laboratorij" with "Paket".
>
> **Live since 2027-01-02** (you said "yes push it and apply the migration"; the
> Supabase project has all 50 migrations): **the narudžbenica is made from the job,
> before the invoice; "Završeni poslovi" for the doctor; the place of the izjava is
> fixed.** Yours to try on the live application, because nothing was clicked there.
>
> - **The doctor's page of a job** has a new box, **"Narudžbenice"**, with "Kreiraj
>   narudžbenicu": the doctor ticks the kinds of work of that job (for example the
>   second and the third of three) and the order is made and saved as a PDF. It lists
>   the kinds and their quantities, the job's number and the doctor. **No prices, no
>   materials, no patient** (you chose "Items only, no prices").
> - **Several orders per job**; a kind of work is on one of them. The doctor can
>   **"Poništi"** an order while you have made no invoice for any of its items: it
>   stays on the list as "Poništena", keeps its number, and its kinds can be ordered
>   again (you chose "Several, and can be cancelled").
> - **You download the order from your page of the job**, in the box "Narudžbenice"
>   right under "Datoteke". You cannot make or cancel one: it is the clinic's.
> - **On the obračun** each line the clinic ordered says "Narudžbenica N-1/2027".
>   **"Izradi R1" opens with exactly those lines ticked, "Upiši uplatu" with the
>   others** and their sum. You can change the ticks.
> - **The izjava**: "Redni broj radnog naloga" is the number of the narudžbenica that
>   holds the invoiced items; the patient's name while there is none. Its window now
>   has two fields, the number and "Datum"; **"Mjesto" is shown, not typed**: always
>   the city of your laboratory's address ("Postavke", "Podaci za račun").
> - **The doctor's list of jobs has a third tab, "Završeni poslovi"**: a job goes there,
>   and leaves the other two tabs, once every item of it is on an R1 or was paid through
>   your "Upiši uplatu" (you chose "Move it").
> - **"Kreiraj narudžbenicu" is gone from the doctor's "Računi"** (you chose "Remove
>   it"). The orders doctors already made from invoices stay there, with "Preuzmi
>   narudžbenicu".
>
> **Say if you want any of these changed** (my choices where your words left room):
>
> 1. "Poslovi that dentist marked as paid (Unesi uplatu)": a doctor has no such button,
>    so I read it as YOUR "Upiši uplatu". A job is finished for the doctor when every
>    item is on an R1 or paid in full by a payment you recorded.
> 2. **A job of a free laboratory** (which records no payment) counts as finished once
>    it is delivered.
> 3. A finished job that still waits for the doctor (a question, a prototype to
>    approve, work ready to collect) is ALSO shown under "Čeka vaš odgovor" on the
>    other two tabs, so that it is not missed.
> 4. The ticks in "Izradi R1" and "Upiši uplatu" are a suggestion: nothing stops you
>    from invoicing an item that was not ordered, or taking cash for one that was.
> 5. When the invoiced items are on several narudžbenice, the izjava names all of
>    them ("N-1/2027, N-3/2027").
> 6. **A kind of work on a narudžbenica cannot be taken off the job** ("Uredi posao")
>    until the doctor cancels the order.
> 7. A narudžbenica can be made for any job you accepted, also a finished one, and
>    also for a kind that was already paid in cash. Not for an inquiry you have not
>    accepted yet.
> 8. The order shows the job's number and the doctor, never the patient (as before:
>    no patient on an order). Its date is the day it was made.
> 9. **Your copy of a narudžbenica has no logo**; the doctor's copy has the clinic's.
>    (A logo is read by whoever is signed in, and you read your laboratory's.) Say if
>    you want the clinic's logo on your copy too.
> 10. Only you see a narudžbenica in the laboratory: not the employees, not the
>     accountant.
> 11. If your laboratory's address has no city I can recognise, the izjava has the
>     date alone and the window tells you to enter the address. Your address is read
>     from the invoice, and where that copy has no city, from "Podaci za račun" today.
> 12. A cancelled order cannot be downloaded any more, by either side.
>
> **Live since 2027-01-02** (you said "yes push it and apply the migration"; the
> Supabase project has all 49 migrations): **a line per kind of work on the obračun,
> and the place and date on the declaration.** Yours to try on the live application,
> because nothing was clicked there.
>
> - **"Poslovi na obračunu"** shows a job with several kinds as a line per kind, each
>   with its own amount, and each says by itself "Bez računa", "Na računu 3/2027" or
>   "Plaćen". The clinic reads the same lines on its "Ordinacija".
> - **"Upiši uplatu"** lists those lines. For cash for one kind: leave that kind
>   ticked, type its amount, save. The line then reads "plaćeno 2.200,00 €" and
>   "Plaćen".
> - **"Izradi R1"** offers the lines that are not paid and on no invoice. The invoice
>   is made for those alone: its PDF, "Poslovi na računu", the doctor's purchase order
>   and the declaration hold those kinds and nothing of the kind paid in cash (its
>   materials are not on the declaration either).
> - **"Preuzmi izjavu"** now opens three fields: the number, **"Mjesto"** (the city
>   from your laboratory's address on the invoice) and **"Datum"** (today). Change any
>   of them; press the button again later and you see what you saved, and can change
>   it again. The sheet prints "Split, 02.01.2027." on the line "Mjesto, datum". The
>   signature stays by hand.
>
> **Say if you want any of these changed** (my choices where your words left room):
>
> 1. **A job is a line per kind only while its price is known kind by kind** (the sum
>    of your price list, or the amounts typed in "Promijeni cijenu"). A job for which
>    you typed ONE figure for everything stays one line, until you type the amounts.
> 2. **A kind that something was paid of gets no invoice**, also when only a part of
>    it was paid (the rule jobs already had: "what is paid in part goes no more on an
>    invoice").
> 3. **One job can now be on several invoices**, each with other kinds (two kinds on
>    one R1 today, the third on another later).
> 4. **While a job is on an invoice that stands, its kinds cannot be changed** on
>    "Uredi posao" (the invoice would no longer say what the job is). Cancel the
>    invoice first.
> 5. **Invoices you already made stay as they are**: 3/2027 keeps all its kinds.
> 6. In "Izradi R1" the lines of ONE job start ticked (you take off what does not go
>    on the invoice); with several jobs on the obračun nothing starts ticked, as
>    before.
> 7. "Edit the declaration" is the same window as its number: number, place, date.
>    The rest of the sheet is always drawn from the invoice, the jobs and the
>    materials as they are, so there is nothing else to type. Say if you meant more
>    (for example changing a material's text by hand).
> 8. If the laboratory's address has no city I can recognise (no postal code and no
>    comma), "Mjesto" starts empty and you type it once per declaration.
> 9. A payment recorded earlier for a whole job that has several kinds counts towards
>    its kinds in the order of the list (first kind first).
> 10. On the page of a job, "Financije posla" still shows what was paid of the whole
>     job, not kind by kind. Say if you want it there too.
>
> **Live since 2027-01-02** (pushed, its migration applied): **several kinds of work
> on one job.**
>
> - **"Novi posao"** (yours, and the senior employee's) and the doctor's **"Novi
>   upit"** have a list "Vrste radova": the first row as before, "Dodaj vrstu rada" for
>   another, each with "Količina". It stays ONE job with one number; you choose the
>   template that fits the combination. You change the kinds on "Uredi posao", the
>   doctor on "Uredi upit" while the inquiry is open.
> - Everywhere a job's work type was shown you now read all of them: "Implantat,
>   Keramička krunica × 3, Proteza".
> - **The price** is one amount: the sum of your price list (each kind times its
>   quantity). Under "Financije posla" you see it kind by kind, and "Promijeni cijenu"
>   has a field per kind.
> - **"Završi fazu"** on such a job asks "Vrsta rada ove faze": one of the job's kinds
>   or "Sve vrste radova". The materials of that stage belong to that kind.
> - **The invoice** prints a line per kind with its amount. **The declaration** has a
>   row per kind, with the materials of its stages beside it (and the materials of
>   stages done for "Sve vrste radova" beside every kind).
> - **The doctor's purchase order (narudžbenica)** has the same lines as its invoice:
>   a line per kind with its amount, each with the job's number and the doctor (you,
>   2027-01-02: "narudzbenica needs to have line per item").
> - A job with one kind of work looks exactly as before, and every job you have keeps
>   its one kind.
>
> **Say if you want any of these changed** (the choices I made where your words left
> room):
>
> 1. A kind is on a job once; three crowns are "Keramička krunica" with quantity 3,
>    printed as "Keramička krunica × 3" with one amount for the three (no separate
>    column for quantity or unit price on the invoice).
> 2. If your price list has no price for one of the kinds, the job has **no price**
>    until you type it (it is then on "Poslovi bez cijene"), instead of a sum of the
>    kinds that do have one.
> 3. Adding or removing a kind later does **not** change the job's price by itself:
>    open "Promijeni cijenu" and type the amounts. Until you do, an invoice and its
>    purchase order print one line for the whole job, naming all its kinds.
> 4. A kind for which a stage was already finished cannot be removed from the job.
> 5. The kind chosen on a finished stage cannot be corrected afterwards (there is no
>    screen for it). Say if you need one.
> 6. Three crowns are ONE line on the purchase order too ("Keramička krunica × 3"),
>    as on the invoice, not three lines.
> 7. A laboratory on the free tier types one price for the whole job, as before.
>
> **Live since 2027-01-02** (pushed, its migration applied): **"Preuzmi izjavu"**, the
> declaration on your form.
>
> - On "Financije" → "Računi", every R1 invoice made from jobs has "Preuzmi izjavu"
>   beside "Preuzmi račun" (that is the new name of "Preuzmi PDF").
> - The press opens the number: one more than the last one you used (1 the first
>   time). Confirm it or type another; the next declaration goes on from what you
>   typed. Pressing again on the same invoice shows its number, and you can correct it.
> - The PDF is your form filled in: the number, the clinic's name, the purchase
>   order's number (the patient's name while the clinic has made no purchase order),
>   your laboratory's name and address as on the invoice, one row per job with the
>   work type and each material with its LOT, X on "DA" in every row, the patient at
>   the bottom.
>
> **Say if you want any of these changed** (the choices I made where your words left
> room):
>
> 1. **The sheet is not stored in the application**, only its number. Every press
>    draws it again from today's data. Keep the PDF you download: the regulation
>    asks the laboratory to keep the statement for 10 years (15 for implantable
>    devices). Say if the application should keep each declaration as it was made.
> 2. "(Mjesto, datum)" and "(Ime i prezime i potpis)" stay empty, to be written by
>    hand. Say if the date (which day: today's, the invoice's, the delivery's?) and
>    a town should be printed.
> 3. You said you "will explain in a bit" about the purchase order's number. For now
>    it is the number of the "narudžbenica" the doctor makes from the invoice, so a
>    declaration downloaded before the doctor made it shows the patient's name there.
> 4. A number can be used twice (so that you can start from 1 each year); nothing
>    warns you.
> 5. The materials of a job are everything that was entered on it and not taken
>    back, also from a stage that was repeated after a correction.
> 6. The heading of the form also asks for the material's manufacturer ("ime
>    proizvođača"); you asked for name and LOT, so that is what is printed.
> 7. Only you get the declaration: the accountant and the clinic do not (it names
>    the patient). Say if the clinic should be able to download it too.
> 8. The doctor's page "Računi" still says "Preuzmi PDF"; you spoke of your own
>    page.
>
> **Live since 2027-01-02** (you said "yes push it and apply the migrations"): your
> six requests of 2027-01-01. The three migrations are applied (46 in all) and the code
> is on GitHub and Vercel. **Yours to try on the live application**, because nothing
> was clicked there. On the live demo no employee has the right to create jobs yet:
> give it on "Korisnici" ("Dopusti kreiranje poslova"); `ana@lab.test` has it only on
> this computer (`npm run local`).
>
> - **A job is called by its patient** on the owner's, the employees' and the doctors'
>   screens, and the first column of "Poslovi" is "Pacijent". Sign in as
>   `zaposlenik@lab.test` and look at "Svi poslovi".
> - **The invoice's PDF** says the work type alone in a line.
> - **"Može kreirati poslove"**: "Korisnici" → "Pozovi korisnika" → "Zaposlenik" shows
>   the box; an employee with the right has "Novi posao" in the menu.
> - **The employees' "Kalendar"**: in the menu of every employee, right under "Svi
>   poslovi"; on a phone, the link at the top of the page "Svi poslovi" (2027-01-02:
>   moved there from "Moji poslovi").
> - **"Posao skraćeno"**: open a job as the owner; the button is in the box "Pregled".
>   The sheet no longer shows the job's number (2027-01-02); the
>   number is still in the file's name.
> - **The owner takes a job**: on a job with a free stage, "Preuzmi"; "Dodijeli" names
>   you first in its list.
>
> **Say if you want any of these changed** (they are the choices I made where your words
> left room):
>
> 1. The job's number is still shown, small, beside the patient's name. Without it two
>    jobs of one patient look the same, and a partner laboratory's job without a
>    patient has no name.
> 2. An employee sees the patient's NAME only, never the reference or the description
>    of the case; the accountant still sees no patient, and no invoice names one.
> 3. The purchase order a clinic makes still lists work type, job number and doctor:
>    you spoke of the invoice. Say the word and it changes too.
> 4. Beside the box in the invitation there is a switch on "Korisnici" ("Dopusti
>    kreiranje poslova"), for an employee who already has an account.
> 5. "Posao skraćeno" leaves out "Predložak" and "Trenutna faza", because you said the
>    phases are irrelevant there.
>
> **The authenticator for clinic people** (2027-01-01: "clinic people should also have
> authenticator"; live).
>
> - Every doctor, and every contact person of a partner laboratory, signs in with the
>   password and a code from an authenticator app, as you and the laboratories' owners
>   do. A new doctor sets it up right after accepting the invitation.
> - **The accounts that exist today have no device.** Each is asked to set one up at
>   its next sign-in, and **whoever signs in first with
>   its password holds the device**. That holds for the demo's doctors on the live
>   application too (`doktor@lab.test` and the others): if several people use one of
>   them with the shared demo password, only the first gets in afterwards. Tell me if
>   you would rather give each tester an account of their own.
> - **A doctor who has lost the phone writes to you.** You make sure it is that doctor
>   (a call to the number you have), then run `npm run owner:reset-second-step` on this
>   computer and type the doctor's e-mail address twice. The doctor signs in with the
>   password and sets a new device up. A laboratory's owner cannot do it. Tell each
>   doctor to add a second device under "Profil" → "Uređaji za prijavu".
> - The employee and the accountant still sign in with the password alone. Say so if
>   you want them asked for a code as well.
> - A button for you on "Korisnici" ("Poništi drugi korak") in place of the command is
>   possible; it would need the server's secret key in one more place of the
>   application, which is yours to decide.
>
> **The doctor's page "Računi"** (2027-01-01; live). In the doctor's menu,
> below "Ordinacija" (on a phone: from "Profil"). It lists the clinic's invoices from
> every laboratory, each with "Preuzmi PDF". An invoice made in the application has
> "Kreiraj narudžbenicu", and "Preuzmi narudžbenicu" once the order exists. **Three
> kinds have no order button**, because an order copies the invoice's lines and these
> have none or do not count: an invoice a laboratory uploaded as a finished PDF, a cash
> record from before, and a cancelled invoice. Say so if an uploaded PDF should get an
> order too (it would name the invoice and its amount, with no lines). The clinic's
> logo for its orders moved to this page; the debt and the obračuni stay on
> "Ordinacija".
>
> **A doctor's list of jobs** now reads "JOB-0001 | Laboratorij | Pacijent" on the
> first line, the status below, then the work type and the two days.
>
> **The free tier for partner laboratories** (2027-01-01; live since that evening).
>
> How you use it:
>
> - **To open a partner laboratory:** "Laboratoriji" → "Novi laboratorij" → "Paket":
>   "Partnerski laboratorij (besplatni paket)". You type its name and its person, and
>   the person gets the invitation, as with every laboratory. The list marks it
>   "Besplatni paket".
> - **To unlock it:** "Otključaj puni paket" beside the laboratory. Its jobs, its
>   clinics and its owner stay; employees, stages, materials, finances and invoices
>   open. **It cannot be taken back** (a full laboratory holds invoices and payments
>   that a free one cannot), and the button asks first.
> - **What its owner sees:** the menu of a full laboratory, with a lock on Materijali,
>   Financije, Zaposlenici, Brze napomene, Korisnici and the tab "Predlošci". A locked
>   item cannot be pressed. The page "Puni paket" says what the full tier adds, and
>   "Zatraži puni paket" there opens a message to your contact address.
> - **What it works with:** clinics (by code, or added by hand), work types, inquiries,
>   jobs with the files and the patient, messages with the clinic, corrections,
>   delivery. A job has four statuses (Prihvaćeno, U izradi, Završeno, Isporučeno) and
>   a price typed every time, on "Novi posao" and on "Prihvati upit".
> - **No "Upiši uplatu"**, as you said: a free laboratory records no payment, no
>   obračun and no invoice, also not by a script. So the clinic reads the price on the
>   job, and nothing of a free laboratory is counted under what the clinic owes.
> - Its person signs in in two steps, like every owner.
> - **To try it on your computer:** `npm run local`, then sign in as
>   `besplatni@lab.test` (the free laboratory's owner; the window prints the address
>   that shows its code) and as `uzorak@lab.test` (the doctor of its clinic, who reads
>   the prices). As `admin@lab.test`, "Laboratoriji" has the "Paket" choice and
>   "Otključaj puni paket".
>
> **Not built yet, and it needs your yes first: ordering with the same login.** You
> answered that a partner laboratory keeps ordering work from other laboratories.
> Today the two are different accounts: a laboratory that RECEIVES work is opened on
> "Laboratoriji" (free or full), a laboratory that only ORDERS is opened on
> "Ordinacije" as "Partnerski laboratorij". One login for both means that the owner
> switches between "the laboratory" and "ordering"; it changes the four functions
> every permission in the database rests on, so it gets the whole audit and a
> rehearsal before it goes live. Say "yes" and it is the next thing built.
>
> Still open (nothing waits for them):
>
> 1. **Limits.** Does the free tier have any (jobs a month, the size of stored files)?
>    There are none now.
> 2. **Who pays.** You wrote that dentists pay for the platform too. Should the
>    application know who pays (to limit something), or do you keep that outside the
>    application for now? It is outside now.
> 3. **A clinic added by hand.** A free laboratory can add a clinic itself ("Nova
>    ordinacija") and register jobs for it, like a full one. Say if a free laboratory
>    should work with clinics by code only.
>
> **A question about invoices** (nothing waits for it):
>
> - **An R1 for a job still in production names a day of delivery** ("Datum isporuke"),
>   like every invoice: today, unless you type an earlier day. A later day is refused.
>   For work you have not delivered yet that date is not true. Should such an invoice be
>   allowed a day of delivery in the future, or carry no day of delivery at all? Ask
>   your accountant what an invoice issued before delivery must say.
>
> **Questions about laboratories and clinics** (nothing waits for them):
>
> - **The code has eight letters and digits, not six digits** as in your example. A
>   program can try a million six-digit codes; eight characters cannot be guessed, and
>   an account that types five wrong codes waits an hour. Say if you want it shorter
>   all the same.
> - **Typing a code connects at once**, as you answered: the other side is told and
>   does not confirm. Whoever holds your code can connect to you, so a code is given
>   only to those you want to work with, and "Zamijeni kod" replaces it. Do you want
>   the other side to confirm instead?
> - Nobody can change whether a clinic that works by code is an "ordinacija" or a
>   "partnerski laboratorij". Should you, as administrator?
> - A dentist who is rejected reads "Laboratorij nije odobrio vašu registraciju. Ako
>   mislite da je to greška, javite se laboratoriju." With several laboratories it is
>   you who rejects. Should it say "Vaša registracija nije odobrena" and name your
>   contact address?
> - Changes that belong to no laboratory (a clinic you add, a dentist's own profile)
>   are written to the audit log, but once there are two laboratories no owner reads
>   them, and the administrator has no page for the log. Do you want one?
> - One e-mail address is one account in one laboratory: somebody who works in two
>   laboratories needs two addresses. Is that acceptable?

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
      **Waiting now:** nothing; all eighteen are applied (2026-12-29).
- [ ] Create the owner account: `npm run setup:owner`. **Only in the real project**, never
      in `gkbahrrcbdfhziwlznpr`, which is the demo project and has its own demo owner.
- [ ] Run `npm run dev`, open http://localhost:3000 and sign in. **Worked if:** you land on
      the owner's home page.

## 4. Vercel (the public address)

- [ ] Import the GitHub repository into Vercel.
- [ ] Add the three variables from `.env.example` under Settings, Environment Variables.
- [ ] **For the demo only, with the partner laboratories:** add `DEMO_VIEWER` with the
      value `on` and `DEMO_URL` with the value `/demo`, then redeploy. `DEMO_URL` shows a
      partner laboratory the button "Demo"; `DEMO_VIEWER` opens the page `/demo`, which
      lets anybody in as a visitor who reads everything of that database and can change
      nothing. **Never set `DEMO_VIEWER` for the laboratory's real project.** There, set
      only `DEMO_URL` to the full address of the demo site's page
      (`https://…/demo`): the button then opens the demo in a new tab.
      **Worked if:** signed in as `partner@lab.test`, "Demo" then "Uđi u demo" shows the
      owner's home with a yellow line "Demo: podaci su izmišljeni i ništa se ne može
      mijenjati.", and adding a clinic there answers "Ovo je demo: ovdje se ništa ne može
      mijenjati." If the page says "Demo se trenutačno ne može otvoriti", the database
      did not confirm that the visitor is read-only: tell Claude, do not work around it.
- [ ] **Know this about the demo site:** the other demo accounts (`vlasnik@lab.test` and
      the rest) can change the demo's data, and their password is the one in this
      project's files. A partner who is only given the button cannot; somebody who is
      given those logins can. Before the demo site is shown to people outside, decide
      whether those accounts get another password (ask Claude: it is a change to the demo
      script).
- [x] Choose a European region for the functions, close to the database. **Done in the
      code on 2026-12-30** (`vercel.json` says Frankfurt, where the database is); it
      takes effect with the first deploy after that. It was the main reason the
      application felt slow: the server's code ran in Washington, and every question to
      the database crossed the ocean.
- [ ] **After that deploy, check the speed** (2026-12-30). Sign in on the Vercel address
      and click through the menu. **Worked if:** a thin bar runs along the top the
      moment you click, and the page is there well within half a second. To see where
      the code runs: Vercel, the project, Settings, Functions: "Function Region" should
      say Frankfurt (fra1). If it is still slow, say which page and on which device.
- [ ] Deploy. Put the address Vercel gives you into Supabase as the Site URL (step 3).
- [ ] **Worked if:** you can sign in on the Vercel address, and "Zaboravili ste lozinku?"
      sends an e-mail whose link opens the app.
- [ ] **Files on a phone** (Phase 3). Open the Vercel address on an iPhone and on an Android
      phone, on mobile data, and on an invented job: take a photo with the camera and add
      it, add several photos from the library at once, add an STL file of the size you
      really get. Switch to flight mode for a few seconds during the STL upload.
      **Worked if:** every file arrives and can be downloaded again. Use invented or empty
      objects only, no patient.
- [ ] **A dentist's inquiry on a phone** (Phase 4). Sign in as a dentist on a phone and send
      an invented inquiry with "Novi upit": three short steps, then add a photo taken with
      the camera on the inquiry's page. Half-way through the form close the browser and
      open it again. **Worked if:** the form continues where you stopped, the inquiry gets
      a number, and you (as the owner) find it under "Poslovi", "Upiti".
- [ ] **Materials on a phone** (Phase 6). As the owner add an invented material under
      "Više", "Materijali", and receive a LOT of it; attach a photo of any piece of paper
      as the "invoice". As an employee take a job, press "Završi fazu", choose that
      material and LOT and type a quantity with a decimal comma. **Worked if:** the stage
      is completed, the material's page shows less on the shelf, and its history names the
      job.

## 5. Resend (sending e-mail)

Supabase's built-in sender is for testing only. Real users need a real sender for password
resets and e-mail confirmation (BUILD_PHASES D28).

- [ ] Create a Resend account and add the domain you will send from.
- [ ] Add the DNS records Resend shows to your domain, and wait until it says "verified".
- [ ] Create SMTP credentials (or an API key) in Resend.
- [ ] In Supabase, Authentication settings, switch on custom SMTP and enter them, with a
      sender such as `no-reply@your-domain`.
- [ ] **Worked if:** a password-reset e-mail arrives in an ordinary inbox, not in spam.

**The application now sends e-mail itself: invoices from "Računi" (2026-12-30).** You
said "we will connect resend later", so the button "Pošalji e-poštom" is hidden until
these are done:

- [ ] In Resend, create an **API key** with the right to send (this is a different thing
      from the SMTP credentials above; the same verified domain serves both).
- [ ] In Vercel, Settings, Environment Variables, add `RESEND_API_KEY` (the key; mark it
      "Sensitive") and `EMAIL_FROM` (the sender, for example
      `Dentalni laboratorij <racuni@your-domain.hr>`, on the verified domain), then
      redeploy. Never paste the key into a chat or commit it.
- [ ] Choose a sender address that somebody reads: when a clinic or the accountant
      answers the e-mail, the answer goes to that address.
- [ ] **Worked if:** on "Financije", "Računi" each invoice has a box "Odaberi za slanje
      e-poštom"; tick one, press "Pošalji 1 račun e-poštom", type your own address,
      "Pošalji". The e-mail arrives with the PDF attached, and the invoice then says
      "Poslano" with the day and the address.
- Limits: 20 invoices and 25 MB in one message; one address per message.
- What Resend receives: the address you typed, the text of the message and the PDFs of
  the chosen invoices. An invoice names the clinic and the work, never a patient. Add
  this to what you agree with Resend about data (section 8).

**Invitations are e-mailed too, once the two values above are set (2027-01-01).** You
asked for the invitation to go to the person's mail when you enter their details. The
same `RESEND_API_KEY` and `EMAIL_FROM` switch it on, for every invitation: a
laboratory's owner, a clinic's or a partner laboratory's first person, an employee, an
accountant, a renewed invitation.

- [ ] In Vercel, Settings, Environment Variables, check that "Automatically expose
      System Environment Variables" is on (it is by default): the link in the message
      starts with your production address, which the application reads from there.
- [ ] When the application gets a domain of its own, add `SITE_URL` (for example
      `https://your-domain.hr`) in the same place, so the links carry that name.
- [ ] **Worked if:** you invite yourself at a second address of your own (for example
      as an employee of the demo laboratory), the dialog says "Pozivnica je poslana
      na …", the message arrives, and its link opens "Dobro došli" on your website.
      Then revoke that invitation.
- The message says only that the person is invited, the link and the day it ends. It
  names no laboratory, no clinic and nobody.
- What Resend receives: the invited person's address and that text. The link is the
  invitation: whoever reads the message can accept it, once, until it ends.
- If sending fails, the dialog says "Poruka s pozivnicom nije poslana" and shows the
  link to copy; the invitation itself is made and valid.

The app sends no notification e-mails. If a later phase adds that, a line will be added
here.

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
      is possible but changes one of the build rules (how download links are made). Phase
      4 was built without that change, as you asked to come back to it later: a dentist's
      own uploads cannot be hidden from the clinic anyway, so this still concerns only the
      files **you** share and then stop sharing.
- [ ] **New in Phase 3: which kinds of file do you really receive?** Accepted now: STL;
      photos (JPG, PNG, WebP, HEIC); as attachments also PDF, PLY, OBJ, 3MF, DICOM, ZIP,
      Word, Excel and text. Anything else is refused.
- [ ] **Q2** Should a dentist see the jobs of colleagues in the same clinic? Default: yes.
      Built in since Phase 4: a dentist's list shows the whole clinic's jobs, with "Samo
      moji" to narrow it.
- [ ] **New in Phase 4: may a dentist change a colleague's inquiry?** Today any dentist of
      the clinic may correct an inquiry a colleague sent, answer the laboratory's question
      about it and add files, until you accept it (it follows from Q2). The notifications
      go only to the dentist named on the inquiry. The other choice: only the dentist who
      sent it.
- [ ] **New in Phase 4: when may a dentist add files?** Today only while the inquiry is
      waiting for your answer. Once you accept it, the dentist sees the files but cannot
      add more; photographs for a correction come with Phase 7. Say if dentists should be
      able to add files to a job in production.
- [ ] **New in Phase 4: may you correct an inquiry before accepting it?** Today you cannot:
      it is the dentist's text until you accept. You can ask the dentist to correct it
      ("Zatraži podatke"), and after accepting you edit the job as any other. When
      accepting you choose the template, the expected date, the priority and the
      instruction for the laboratory.
- [ ] **New in Phase 4: a dentist's unfinished inquiry is kept on that device only.** What
      a dentist has typed and not sent is kept in the browser, so a closed page loses
      nothing; it is removed when the inquiry is sent, when the dentist logs out, and
      after 30 days. It does not follow the dentist to another device, and files are added
      after sending. The other choice is keeping drafts in the database (more work, and
      drafts with patient names would then sit on the server).
- [ ] **New in Phase 4: files from dentists are not checked for viruses.** Until now only
      you uploaded. A dentist's file is limited by its extension and its size, and nothing
      looks inside it. Your computers' own protection is what stands between a bad file
      and the laboratory. A check on upload is possible (a paid service or an own
      scanner); decide by Phase 10.
- [ ] **Q4** Can every employee do every stage? What are the real production templates?
      Default: yes; the examples from the specification. Built in since Phase 5: every
      employee can take every production stage.
- [ ] **New in Phase 5: do you work on stages yourself?** Today a stage is given only to an
      employee. You can complete any stage from the job card ("Završi fazu", with a note),
      but you have no "Moji poslovi" and cannot press "Preuzmi". If you also work at the
      bench, say so: the choices are a second account for you as an employee, or letting
      the owner be given stages.
- [ ] **New in Phase 5: which ready-made sentences does the laboratory want?** "Brze
      napomene" (under "Više" on a phone) is empty until you add sentences; an employee
      then adds one to a note with a single tap. The three reasons offered for taking a
      stage from a colleague are fixed for now: "Kolega nije na poslu.", "Dogovorili smo
      se.", "Posao je hitan." Say if you want others, or a list you edit yourself.
- [ ] **New in Phase 5: may an employee take a job from a colleague without asking you?**
      Today yes (the specification says so): the employee gives a reason, the colleague is
      told, and it is in "Povijest dodjela". You are not told. The other choice: only you
      move a stage from one person to another.
- [ ] **New in Phase 5: what may employees see of each other?** Today an employee sees, on
      every job in production: who works on it, the notes colleagues left on finished
      stages, and who had which stage and why. They see your name too, and the names of
      former employees in the history. They never see patients, files or prices.
- [ ] **New in Phase 5: what do you want to be told about?** Today you get no notification
      when a stage is taken, completed or taken over, or when a job is done; you see it on
      the job card. An overview of production comes in Phase 8. Say which of these should
      also reach you as a notification.
- [x] **New in Phase 5: a template with "Odobrenje prototipa" cannot be finished yet.**
      Solved in Phase 7: at that stage you press "Prototip je spreman", and the dentist
      approves or asks for a correction.
- [ ] **Q5** May a LOT entered by an employee be used before you review it? Are expired LOTs
      blocked? Default: yes; yes. Built in since Phase 6: such a LOT can be used at once and
      appears under "Unosi za pregled"; an expired LOT cannot be chosen unless you allow it
      for that LOT.
- [ ] **New in Phase 6: are your prices with VAT or without?** When you receive material
      you type the price **for one unit** (1 g, 1 ml, 1 piece), not the total of the
      invoice. The app does not ask about VAT; it only says to enter all prices the same
      way. Say which way you want, and whether you would rather type the invoice total and
      let the app divide.
- [ ] **New in Phase 6: which units and which materials?** A material's unit is one of: kom,
      g, kg, mg, ml, l, cm, m, pak. It cannot be changed once a quantity was entered, and
      the app does not convert (bought by the kilogram, used by the gram: enter grams). Say
      if a unit is missing. The list of materials starts empty: the laboratory's real
      materials, each with its unit and its smallest sensible stock, are yours to enter or
      to send.
- [ ] **New in Phase 6: may an employee add to a LOT you registered?** Today an employee who
      types the number of a LOT that exists adds the quantity to it (a second package of
      the same LOT). You see the LOT under "Unosi za pregled". The other choice: an
      employee may only add LOTs that do not exist yet.
- [ ] **New in Phase 6: what counts towards the smallest stock?** Today everything on the
      shelf counts, LOTs past their date too, and you are told once, when a use takes a
      material below its minimum. There is no reminder before a LOT expires. Say if
      expired LOTs should not count, and if you want a reminder some days before a date.
- [ ] **New in Phase 6: should the cost of an old job follow a corrected price?** Today it
      does: the cost of a job is worked out when you open it, from what its LOTs cost now.
      Correct a mistyped price and every job that used the LOT shows the right cost. The
      other choice is to fix the cost on the day of use, so that old jobs never change.
      This matters for the profit figures of Phase 14.
- [ ] **New in Phase 6: who may see stock?** Today employees see every material and LOT and
      how much is left, never a price or a supplier. Dentists and the accountant see
      nothing of it. Say if the accountant should see purchases (Q9).
- [ ] **New in Phase 6: may an invoice be removed?** Today a document attached to a purchase
      cannot be deleted or replaced, like a job's file; a wrong one stays beside the right
      one.
- [ ] **New in Phase 7: who should be told about a message?** Today a message you send to
      a clinic notifies the dentist of that job; the other dentists of the clinic see it
      under "Poruke" without a notification. A message from a clinic notifies you. Say if
      every dentist of the clinic should be notified.
- [ ] **New in Phase 7: who should be told about an internal note?** Today a note written
      by an employee notifies you, and a note written by anybody else notifies the
      employee who has the job's current stage. The other employees see it when they open
      the job. Say if every employee should be notified, or nobody.
- [ ] **New in Phase 7: may a message be changed or deleted?** Today nobody can, you
      included: what was said stays as it was said. A mistake is corrected with another
      message.
- [ ] **New in Phase 7: may a colleague approve?** Today any dentist of the clinic can
      approve a prototype or ask for a correction on a colleague's job, the same way they
      can see each other's jobs. The other choice: only the dentist of the job.
- [ ] **New in Phase 7: may an approval be taken back?** Today it cannot: the dentist is
      asked once ("Odobrenje se ne može povući"), and the laboratory goes on at once. A
      dentist who changes their mind asks for a correction.
- [ ] **New in Phase 7: who may add internal files?** Today you, and employees while the
      job is in production. An internal file cannot be deleted. Dentists never see them.
- [ ] **New in Phase 7: should a message carry photographs?** Today a message is text
      only. A dentist who asks for a correction adds photographs in "Datoteke", which
      opens for the clinic while the request waits for you; you add files for the clinic
      in "Datoteke" and share them. Say if you want files inside the conversation itself.
- [ ] **New in Phase 7: what should a dentist see of a returned job?** Today the dentist
      reads "Korekcija je prihvaćena. Posao se nastavlja od faze …" with the name of the
      stage, and never your instruction for the employees. When you decline, the dentist
      reads your explanation. Say if the name of the stage should stay inside the
      laboratory.
- [ ] **New in Phase 8: should deadlines also be checked while nobody is looking?**
      Today the app checks the deadlines when you open it, and tells you once per job
      that a deadline is near and once that it has passed. That is enough while the
      notices are only shown inside the app. If you want them by e-mail, or at a fixed
      hour, the check has to run on a schedule: say so.
- [ ] **New in Phase 8: may a delivery be taken back?** Today "Poništi isporuku" puts a
      job you marked as delivered by mistake back to "Gotovo u laboratoriju"; the history
      keeps both entries. Say if a delivery should be final.
- [ ] **New in Phase 8: should a clinic still list its archived jobs?** Today a job you
      move to the archive leaves the dentist's list (they can no longer open it from
      there). Say if dentists should keep seeing their delivered work after you archive
      it.
- [ ] **New in Phase 8: should the dentist be told on delivery?** Today the dentist is
      told when the work is finished, when it is ready for collection and when it is
      sent, and not when you mark it as delivered.
- [ ] **New in Phase 8: do you want a notification when a job is finished?** Today you
      see it on the home page ("Čekaju isporuku" and "Nedavne aktivnosti"), without a
      notification of its own. The same holds for every completed stage (the question
      from Phase 5).
- [ ] **New in Phase 9: should the accountant see the totals at once?** Today the
      accountant's list shows the total of every invoice as soon as it opens, because
      invoices are all that the accountant has. Your own list hides the totals until you
      press "Prikaži iznose". Say if the accountant's list should hide them too.
- [ ] **New in Phase 9: what should happen to a wrongly uploaded invoice?** Today an
      invoice cannot be deleted and its PDF cannot be replaced; you can correct its
      number, dates, total and note. If you upload the wrong file, it stays in the
      accountant's list. Say if you want "Storniraj" (it stays, marked as cancelled), a
      replacement of the PDF, or a delete.
- [ ] **New in Phase 9: is PDF enough for invoices?** Other formats are refused, and one
      invoice is one file of 20 MB at most.
- [ ] **New in Phase 9: the name and the icon on the phone.** The installed application
      is called "Laboratorij" under its icon ("Dentalni laboratorij" in full), and the
      icon is a plain green placeholder. Send the laboratory's name as it should appear
      and a logo (a square picture, 512 px or more), if there is one.
- [ ] **New in Phase 9: is "Osvježi" right for a new version?** When the application is
      updated, an open one shows "Dostupna je nova verzija aplikacije." with a button
      and goes on working until the button is pressed. It never reloads by itself, so
      nobody loses a form. Say if it should reload by itself when nothing is being typed.
- [ ] **New in Phase 9: which screen do you work on?** The list of jobs is a table with
      sortable headings on a screen of 1536 px and wider (most desktop monitors) and a
      list of cards on anything narrower (most 13 and 14 inch laptops). Say what you use
      if the cards are in your way.
- [ ] **New in Phase 10: how long is a patient's data kept, and the files of a job?**
      "Postavke", "Čuvanje podataka" has two periods, both empty: the patient's name,
      reference and case description, and the files of a job (scans, photographs, the
      laboratory's own files). While a period is empty nothing expires and nothing can be
      deleted. Ask your legal adviser for both numbers (in years, counted from the day a
      job is closed) and type them in yourself. This is Q7 for these two kinds of data.
- [ ] **New in Phase 10: may anything else ever be deleted?** Today the job itself, its
      stages, the materials and LOTs used, the history, the messages, the invoices, the
      purchases and the audit log are kept without limit, also after a patient's data
      have been deleted. A patient's name that somebody typed into a message or into the
      description of a job stays there. Ask the adviser whether that is right, and tell
      Claude if a kind of record must get a period too.
- [ ] **New in Phase 10: how long are backups kept?** Data you delete stay in older
      backups until those are replaced. The usual answer is "30 daily copies"; the number
      is set at the backup storage (section 8), not in the application.
- [ ] **New in Phase 10: who keeps the backup passphrase, and who the second phone?**
      Without the passphrase no backup can be read by anybody. Without a device the owner
      cannot sign in. Each should exist in two places, with two people you trust.
- [ ] **New in Phase 10: is "one job at a time" right for deleting?** When a period has
      passed, the job is listed and you delete its patient data or its files by typing
      the job's number. There is no "delete all that have expired". Say if a year's worth
      of jobs at once is what you need.
- [ ] **New in Phase 10: should the accountant or the dentists have an export?** Only you
      have one. Everybody else sees their data on screen.
- [ ] **New in Phase 11: ask the accountant how cash is to be written down (Q10).**
      Today a payment in cash needs one of two things: the number of the invoice that
      was issued for it (outside this application), or the tick "Račun još nije izdan".
      A payment with the tick stays on your list "Gotovina bez računa" until you type
      the number. This was built without asking anybody. Show the accountant that list
      and ask whether it is what the books need.
- [ ] **New in Phase 11: by when must a job be paid (Q11)?** Today a job has a date of
      payment only if you type one on the job. Say if every job should get one by
      itself (for example 15 days after delivery), and whether a clinic can have terms
      of its own.
- [ ] **New in Phase 11: which debt is paid first (Q11)?** In the form of a payment you
      tick the jobs, and the amount runs through them in the order of the list: the
      earliest date of payment first, then the oldest job. You cannot type an amount
      per job. Say if you need to.
- [ ] **New in Phase 11: is a cancelled job still charged?** Today a job that was
      cancelled keeps its price and counts as owed until you change or remove the
      price yourself.
- [ ] **New in Phase 11: are corrections after delivery charged (Q14)?** Today a
      correction changes no price; you can change the price of the job by hand.
- [ ] **New in Phase 11: the jobs that already exist have no price.** A job made from
      now on takes the price of its clinic's list ("Ordinacije", the clinic, "Cjenik").
      Fill in the price lists first. Older jobs are on the list "Poslovi bez cijene"
      under "Financije"; nothing is owed for them until you type a price.
- [ ] **New in Phase 11: are your prices with VAT or without (Q8)?** The application
      shows what you type and adds nothing.
- [ ] **New in Phase 11: cash and bank transfer only?** There is no card and no other
      way of paying to choose.
- [ ] **New in Phase 11: do you want to be reminded of a debt?** Today an overdue amount
      is shown in the financial sections when you open them, and nowhere else: no
      notification, nothing on the lists of jobs.
- [ ] **New in Phase 11: how quickly should the figures hide?** A financial section
      closes by itself after one minute without a touch on the first page and after
      five minutes elsewhere, and at once when you leave the page.
- [ ] **New in Phase 11: should the accountant see payments (Q9)?** Today the accountant
      sees the invoices and nothing else: no price of a job, no payment, no balance.
- [ ] **New in Phase 12: may the laboratory issue invoices this way at all (Q8)?** This
      is the first thing to ask the accountant. You said: no fiscalisation, the
      accountant enters the invoices in a program of their own. The application
      therefore makes a PDF and sends it nowhere. The plan you wrote (BUILD_PHASES,
      Phase 12) warns that under the Croatian rules on fiscalisation and e-invoices such
      a PDF is "very likely not a valid invoice by itself". Claude cannot judge that, and
      nothing in the application makes it one. Until the accountant has said in writing
      how invoices are to be issued, use "Izradi račun" on the demo only.
- [ ] **New on 2026-12-29, changed on 2026-12-30: a job paid in cash without an
      invoice.** The switch "R1 račun" / "Gotovina" is gone. A job paid in cash stays on
      its obračun and you record the cash with "Upiši uplatu" there; no document is made
      for it. You and the clinic's dentists see the obračun, always; the accountant never
      does. **Ask the accountant whether a job paid in cash may go without an invoice at
      all**, and how such cash is to be shown in the books. The application only keeps
      the record; it does not make the sale right for the tax office, and Claude cannot
      judge that.
- [ ] **New on 2026-12-30: look at the "obračun" and say what to change.** Built as you
      described: "Novi obračun" (clinic, then patient, then that patient's jobs), the list
      of obračuni above the invoices with "Izradi R1" and "Upiši uplatu", the clinic sees
      its obračuni on "Ordinacija", every job needs a patient. Claude decided these by
      itself; each is easy to change, say so:
  - **An R1 is made only for a finished job.** A job still in production can be on an
    obračun and can be paid, but gets its invoice when it is done.
  - **A job needs a price to go on an obračun.** One without is listed, greyed, with a
    link to the job where the price is typed.
  - **A job that is already paid in full is not offered** for an obračun.
  - **Your list of obračuni shows the patient's name** as the page opens (you look for
    "the obračun with Ivan"). Every other list in the application shows no patient. Say
    if the name should be hidden until you open the row.
  - **Two spellings of a name are two patients**: "Ivan Horvat" and "Ivan Horvath" do
    not meet on one obračun. Capitals, č/ć/š/ž/đ and extra spaces do not matter.
  - **"Fakturirano" in the monthly result no longer includes cash jobs**: they have no
    document any more, so they are in "Naplaćeno" only.
  - **An obračun cannot be opened again by hand**: it opens by itself when an invoice
    of it is cancelled, and closes when everything is invoiced or paid.
  - **Jobs that existed before without a patient** (on a real database) keep working,
    but cannot be corrected or put on an obračun until a patient is typed. The demo has
    none.
- [ ] **New on 2026-12-29: a clinic sees what it owes.** As you asked, a dentist's page
      "Ordinacija" shows "Dugovanje prema laboratoriju": the total, each unpaid job with
      its day of payment, every invoice with its amount and what is paid, and (since
      2026-12-30) every obračun with its jobs. Two things to decide when you look at it: a job counts as owed as soon as it
      has a price, also while it is still being made (the same as on your own page of
      the clinic); and money a clinic paid in advance is not shown to it.
- [ ] **New in Phase 12: show the accountant two or three invoices from the demo.** Run
      `npm run demo`, sign in as the owner, open "Računi" and download them. Ask: is
      anything missing on the page that an invoice must have (the place of issue, the
      time, the person who issued it, the way of payment)? Is anything on it that should
      not be? This is the phase's first "Done when", and it needs the answer in writing.
- [ ] **New in Phase 12: the sentence about VAT (Q8).** The application calculates no
      VAT: an invoice's total is the sum of the prices you typed. Under "Postavke",
      "Podaci za račun", the field "Napomena o PDV-u" is printed at the bottom of every
      invoice. Ask the accountant for its exact wording, and whether a total without a
      separate VAT amount is right for your laboratory.
- [ ] **New in Phase 12: the number of an invoice.** Today: one series for the
      laboratory, 1, 2, 3 and so on, starting again each January, written `12/2027`.
      You can choose `12-2027`, `2027-12`, `12/1/1` or `12` instead. Ask the accountant
      which shape your invoices must have, and with which number the series should start
      if you have already issued invoices this year elsewhere (today it always starts at
      1; say so and Claude adds a starting number).
- [ ] **New in Phase 12: a wrong invoice is cancelled, never corrected.** "Storniraj"
      marks the invoice, keeps it on every list and frees its jobs for a new one. No
      separate cancellation document is made. Ask the accountant whether that is how a
      wrong invoice is to be put right.
- [ ] **New in Phase 12: an invoice always carries today's date.** You cannot make an
      invoice dated yesterday. Say if you need to.
- [ ] **New in Phase 12: when is an invoice made?** Today you press "Izradi račun"
      yourself, for one clinic and the finished jobs you tick: one job or a whole month.
      Nothing is invoiced by itself when a job is finished. Say if you want a reminder
      of finished jobs that are on no invoice.
- [ ] **New in Phase 12: is one download of a month what the accountant needs (Q9)?**
      On the accountant's page "Mjesec izdavanja" and "Preuzmi sve s popisa" give one
      ZIP file: every PDF of the month and a list for Excel. Let the accountant try it
      without help: that is the phase's second "Done when". Ask which columns the list
      should have, and whether the accountant's program can read a file instead.
- [ ] **New in Phase 12: should a clinic see its invoices?** Off for every clinic. On a
      clinic's page, "Dopusti ordinaciji da vidi račune" shows its dentists the list and
      the PDFs, without amounts on the page and without payments. Say if they should
      also see what is paid.
- [ ] **New in Phase 12: should the accountant see what is paid (Q9)?** Today only you
      see it.
- [ ] **New in Phase 12: do you want overdue invoices announced?** Your first page says
      how many invoices are past their day of payment, without an amount. Nobody gets a
      notification and no clinic gets a reminder.
- [ ] **New in Phase 14: what do you type into "Plaća" (Q12)?** The application does
      not know whether it is the net pay, the gross pay or everything an employee costs
      the laboratory. "Mjesečni rezultat" subtracts exactly that figure, so for the
      result to be worth reading it should be the whole cost. Say which you want, and
      whether the field should be named accordingly (or split into two).
- [ ] **New in Phase 14: is "radno vrijeme" a number of hours in the month?** That is
      how it is built (for example 168). If you meant something else (days, a
      timetable, full time or half time), say so.
- [ ] **New in Phase 14: your own pay, and people without an account.** Only employees
      with an account can be given a salary. Your own pay and, for example, a cleaner
      or a student are not in the result. Should they be?
- [ ] **New in Phase 14: overheads are not in the result.** Rent, electricity, the
      accountant: SRS 20 and BUILD_PHASES leave them out, and the page says so. The
      result is therefore better than the truth. Is that what you want to look at?
- [ ] **New in Phase 14: check one month by hand.** Open "Mjesečni rezultat" for a
      month you know well and compare each column with your own figures. The page
      lists what is counted in which month; say where your accountant counts
      differently (for example materials when bought, not when used).
- [x] **The template of the declaration (Phase 13).** Received on 2027-01-02
      ("Pravilnik o medicinskim proizvodima - Izjava.pdf") and built on it; see the
      top of this file for what is open about it.
- [ ] **Q6** Who confirms the declaration's text and what is printed on it (a
      regulatory adviser)? The form is yours; what the application fills in is what
      you said on 2027-01-02. (Phase 13)
- [ ] **Q7** How long is each kind of record kept? Which products count as implantable?
- [ ] **Q8** Is the laboratory in the VAT system? What issues e-invoices today? (Phase 12)
- [ ] **Q9** What exactly does the accountant need, and in which format? (Phases 11, 12)
- [ ] **Q10** How are cash payments documented today? (Phase 11)
- [ ] **Q11** Payment terms, and which debt is settled first? (Phase 11)
- [ ] **Q12** Are salaries entered as gross or as total employer cost? (Phase 14)
- [ ] **Q14** Are corrections after delivery normal? Are they charged?
- [ ] **Q15** Is a Croatian interface right for everyone, dentists included?

- [ ] **New (2026-12-29): is the purchase order ("narudžbenica") what the dentists'
      accountants need?** It is made from the invoice: the clinic at the top, your
      laboratory as "Dobavljač", the invoice's lines and total, "Račun dobavljača" with
      the invoice's number, a number of the clinic's own (`N-1/2027`) and as its date the
      day you received the first of those jobs. Show one to a dentist's accountant and
      say what should be different (the date, the number, a signature line, VAT).
- [ ] **New (2026-12-29): one invoice is one patient's.** Two jobs count as one patient's
      when the patient's name is written the same (capitals and č/c do not matter). A
      job with no patient entered goes on an invoice by itself. If one patient is
      written in two ways, correct the name on the job first.
- [ ] **New (2026-12-29): every clinic now sees its invoices** on the dentist's page,
      from the start. Switch it off for a clinic on that clinic's page ("Računi za
      ordinaciju") if you do not want that.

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
- [ ] Phase 4: P79 to P99. Four to read first:
  - **P80** A dentist's draft is kept in the browser of that device (see section 6).
  - **P83** Any dentist of a clinic may correct a colleague's inquiry (see section 6).
  - **P86** You cannot change an inquiry before accepting it (see section 6).
  - **P88** A dentist adds files only until the inquiry is accepted (see section 6).
- [ ] Phase 5: P100 to P123. Five to read first:
  - **P102** After completing a stage an employee can also keep the next one ("Nastavljam
    ja"), besides leaving it free or handing it to a colleague.
  - **P104** You can complete a stage in an employee's place; the job shows that you did.
  - **P105** Only employees are given stages (see section 6).
  - **P114** Employee screens show no start time and no duration of a stage, only the day
    it was completed. Your job card shows start and end.
  - **P121** A stage stays with an employee whose account you switch off, until you move
    it or a colleague takes it over.
- [ ] Phase 6: P124 to P151. Six to read first:
  - **P126** "Završi fazu" cannot be sent without saying what was used: a material, or the
    tick "Nije korišten materijal".
  - **P130** You type the price for one unit, and the app does not know about VAT (see
    section 6).
  - **P131** The cost of a job follows a corrected price (see section 6).
  - **P133** An employee can add quantity to a LOT that exists (see section 6).
  - **P135** Allowing an expired LOT holds for that LOT until you take the tick away, not
    for one use.
  - **P138** A wrong entry is never edited: "Storniraj" adds the opposite entry and both
    stay in the history.

- [ ] Phase 7: P152 to P174. Six to read first:
  - **P152** Messages to the doctor and notes to the employees are written in two separate
    boxes with two buttons, "Pošalji doktoru" and "Pošalji zaposlenicima". There is no
    switch between them, on purpose.
  - **P156** A message cannot be changed or deleted (see section 6).
  - **P160** Any dentist of the clinic can approve, and an approval cannot be taken back
    (see section 6).
  - **P161** When you enter an approval or a correction for a dentist, you must say how
    the dentist told you; the record says it is the dentist's decision, entered by you.
  - **P163** While any correction request of a job is unanswered, nobody can work on that
    job, even if you already returned another request of the same job to production.
  - **P164** Returning a job to an earlier stage never reopens finished stages: new ones
    are made ("Krug 2") and the unfinished old ones are marked "Zamijenjena".

- [ ] Phase 8: P175 to P197. Six to read first:
  - **P175** "Isporučeno" is not a fifth status: a delivered job stays GOTOVO, and its
    delivery says where it is.
  - **P180** A job can go to the archive once it is delivered (or was rejected or
    cancelled). Nothing on an archived job can be changed until you take it back out.
  - **P183** Deadlines are checked when you open the app, not at a fixed hour (see
    section 6).
  - **P185** The home page has three numbers the specification does not list:
    corrections waiting for your decision, jobs waiting for delivery, unread
    conversations.
  - **P189** The search needs every word you type to be found on the job; a date finds
    jobs received, due or finished on that day.
  - **P191** No list, board or calendar shows a patient's name. The search finds a job
    by the patient; the name is on the job card.

- [ ] Phase 9: P199 to P219. Six to read first:
  - **P201** An invoice is never deleted and its PDF never replaced (see section 6).
  - **P203** The accountant sees totals at once; your list hides them until you ask.
  - **P207** The installed application keeps nothing of the laboratory on the phone, and
    therefore does not work without a connection.
  - **P214** Every demo account has the same password, written in the code. A project
    with the demo in it must never receive real data.
  - **P217** The table of jobs starts at 1536 px (see section 6).
  - **P218** Phase 10 was started although three checks of Phase 9 are yours to do
    (section 9).
- [ ] Phase 10: P220 to P252. Eight to read first:
  - **P223** Until you set up your phone, your password alone is enough to do so: set it
    up on the day your account is created.
  - **P224** There are no recovery codes. A second device is your spare; if both are
    lost, somebody with the server's secret key resets the second step.
  - **P227** Nobody can read a backup without the passphrase, you included.
  - **P235** Nothing is deleted by itself, and deleting is one job at a time.
  - **P240** Everything but the patient's data and the files is kept without limit.
  - **P242** The security policy allows inline scripts, because of how the pages are
    built; everything from other addresses is refused.
  - **P246** After five wrong passwords an account waits up to 15 minutes from that
    address. Somebody with many addresses could keep you waiting on purpose.
  - **P252** Phase 11 was started although the lines of section 8 are yours to do.
- [ ] Phase 11: P253 to P277. Six to read first:
  - **P255** A job takes its price from the clinic's list on the day it is made and
    never follows the list afterwards. Jobs made before Phase 11 have no price.
  - **P258** A payment runs through the ticked jobs in order; you do not type an amount
    per job.
  - **P260** A payment is never corrected: it is reversed, with a reason, and entered
    again. Both stay in the clinic's history.
  - **P261** How cash is written down was built without the accountant's confirmation.
  - **P264** A cancelled job stays owed until you change its price.
  - **P268** The clinic's financial page is the one you can show a dentist on your
    phone: that clinic only, and nothing of your costs.

- [ ] Phase 12: P278 to P299. Six to read first:
  - **P278** No fiscalisation, as you said. Whether a PDF made here is a valid invoice
    is for the accountant to say, before you use it for real.
  - **P281** An invoice is always dated today.
  - **P282** The number: one series, starting again each January, in a shape you choose.
  - **P284** No VAT is calculated; the note about VAT is a sentence you type once.
  - **P286** An invoice is never changed: it is cancelled with a reason and made again.
  - **P293** A clinic sees its invoices only if you switch that on for it.

- [ ] Phase 14: P300 to P326. Six to read first:
  - **P301** "Working time" is hours in a month. A guess.
  - **P302** The application does not say what "Plaća" is; the result subtracts it.
  - **P304** Only employees with an account are listed; you are not.
  - **P309, P310** What counts as invoiced and what as collected, and in which month.
  - **P311, P312** Materials count when used, at the LOT's price as it is today.
  - **P316** A month with revenue or costs and no salaries is marked "Nepotpuno".

## 8. Before any real patient data

Phase 10 is built. What it needs from you is below, in order. **Until every box of this
section is ticked, no real patient's name, photograph or scan goes into the system.**

**The real project.**

- [ ] Steps 1 to 5 above are done and their checks passed.
- [ ] Decide where the laboratory's real data live: a **separate Supabase project on a
      paid plan**, not the one that holds the demo. A paid plan gives Supabase's own daily
      database backups (a second copy, without files), a larger file limit and no pausing
      of an unused project. Check the current plans on Supabase's pricing page.
- [ ] All migrations are applied to it (Claude does it, and asks first).
- [ ] The demo accounts and all invented data are not in that project.
      `npm run demo:reset` is for a demo project only: it refuses a project that has a
      real account, and it must never be pointed at the laboratory's real database.
- [ ] On Vercel, `SUPABASE_SECRET_KEY` is set (step 4). Invitations need it, and so does
      the limit on sign-in attempts.

**Your second step (two-step sign-in).** _Switched on again on 2026-12-31._

- [ ] In the Supabase dashboard, Authentication, "Multi-factor": check that "TOTP
      (authenticator app)" is enabled. It is by default.
- [ ] Install an authenticator application on your phone. On the day your account is
      created (`npm run setup:owner`), sign in: the application shows a QR picture. Scan
      it and type the code. **Worked if:** you land on your home page, and the next
      sign-in asks for a code.
- [ ] In "Profil", "Potvrda u dva koraka", add a **second device** (another phone, or a
      password manager that makes codes) and give it to somebody you trust, or keep it
      in a safe. **Worked if:** the page lists two devices.
- [ ] Read `docs/second-step-recovery.md` once: what happens when every device is lost.

**Backups.**

- [ ] Open an account for the backups at **another provider** than Supabase (for example
      Backblaze B2, Hetzner Storage Box, Cloudflare R2 or an S3 bucket in the EU). Set it
      to keep 30 days of copies, or what your adviser says.
- [ ] Choose a passphrase of 20 characters or more. Write it down in two places that are
      not the backup storage. **Never** put it in a chat, an e-mail or git.
- [ ] Follow `docs/backup-and-restore.md`, "Setting it up": the repository's secrets
      (the database's address, the secret key, the passphrase, the storage's access), and
      the switch that turns the daily run on. Do this together with Claude the first time.
      **Worked if:** "Postavke", "Sigurnosne kopije" shows a successful copy with today's
      date, and the red notice on your first page is gone.
- [ ] **The restore drill.** Create a second, empty Supabase project, restore last night's
      backup into it as the document describes, sign in there and open a job with a file.
      Write the date into the table at the end of the document. Delete the second project
      afterwards. **This is one of the four conditions of Phase 10 and it is still open.**
- [ ] Repeat the drill once a year, and after every change of the storage or the
      passphrase.

**Error monitoring.**

- [ ] Choose a service that receives error reports (Sentry, Better Stack, or a plain
      address of your own) and tell Claude which. Then `ERROR_REPORT_URL` and
      `ERROR_REPORT_TOKEN` are set on Vercel. Until then the reports are only in Vercel's
      own log. A report never holds a patient's data.

**Retention.**

- [ ] Ask your adviser for the two periods (section 6, "New in Phase 10") and type them
      into "Postavke", "Čuvanje podataka".

**Outside the code.** None of this is in the application; your adviser or data-protection
officer prepares it.

- [ ] The record of processing activities (GDPR article 30): what data, whose, why, how
      long, who receives it.
- [ ] Data-processing agreements with everybody who stores the data for you: Supabase,
      Vercel, the backup storage, the e-mail service (Resend), and with whoever maintains
      the application.
- [ ] Agreements with the clinics: the laboratory processes their patients' data on
      their behalf.
- [ ] A privacy notice for the people who have accounts (employees, dentists, the
      accountant).
- [ ] A maintenance agreement: who applies updates, who watches the backups and the error
      reports, who holds the secret key and the passphrase, and what happens if that
      person is not available.
- [ ] A written procedure for a data breach: who is told, within 72 hours.

## 9. Phase 9: the checks only people can do

Three of the four conditions for finishing Phase 9 cannot be met by a program. They are
open until you have done them.

**Getting a demo to look at.**

- On this computer: `npm run demo` starts a local laboratory with 25 invented jobs and
  prints its accounts and three lines for `.env.local`. Put those three lines in
  `.env.local` (keep a copy of the real ones), run `npm run dev` in a second window and
  open http://localhost:3000. Stopping `npm run demo` throws everything away; starting it
  again is a clean demo.
- On a phone you need the public address. **The demo is in `gkbahrrcbdfhziwlznpr` since
  2026-12-29** (made by Claude with your yes); once Vercel serves the app with that
  project's three variables, sign in with the demo accounts. To make it clean again later,
  `npm run demo:reset` (it asks you to type the project's id). Do not run
  `npm run setup:owner` on the demo project: the demo has its own owner account.

**The checks.**

- [ ] **Install on Android** (Chrome): open the address, sign in, open "Profil", press
      "Instaliraj aplikaciju". **Worked if:** the icon is on the home screen and the
      application opens from it without the browser's address bar.
- [ ] **Install on an iPhone** (Safari): open "Profil" and follow the steps on the card
      (Share, "Add to Home Screen"). **Worked if:** the same.
- [ ] **No connection:** switch on flight mode and open the installed application.
      **Worked if:** it says "Nema veze s internetom" and "Pokušaj ponovno" opens it once
      the connection is back.
- [ ] **The eight scenarios by hand, on a phone**, with the demo accounts. Each is
      described step by step in the specification, section 26; the same steps are the
      comments at the top of the files `tests/e2e/scenario-1-…` to `scenario-8-…`.
  - [ ] 1 A dentist sends an inquiry, you accept it
  - [ ] 2 An employee takes a stage and completes it
  - [ ] 3 A prototype is sent to the dentist and approved
  - [ ] 4 A correction is asked for and returned to production
  - [ ] 5 You create a job yourself
  - [ ] 6 A job is completed, delivered and archived
  - [ ] 7 Material traceability: a LOT is received, used and found again
  - [ ] 8 Permissions: sign in as an employee, a dentist and the accountant and look for
        anything they should not see (files, patient, prices)
- [ ] **A first-time user.** Give a phone with an employee's demo account to somebody who
      has never seen the application and say only: "Preuzmi jedan posao i završi fazu."
      Watch, do not help, and write down where they stop or ask. **Worked if:** the stage
      is completed without a word from you.
- [ ] **The demo to the owner of the laboratory**, with the questions of section 6. Tell
      Claude the answers; each one may change something that is already built.
