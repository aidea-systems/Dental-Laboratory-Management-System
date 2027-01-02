import { expect, test, type Browser, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, usesLiteStack } from "./support/env";
import {
  ageInvoice,
  finishJob,
  INVOICE_ISSUER,
  invoiceSettings,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newMadeInvoice,
  oldInvoiceOrder,
  newStatement,
  ownerApi,
  type ClinicJob,
  type OwnDentist,
} from "./support/jobs";
import {
  button,
  choice,
  dialogNamed,
  download,
  field,
  freshWindow,
  heading,
  NO_SCREEN,
  ownerWindow,
  section,
  shown,
  signInDentist,
  statusWith,
} from "./support/screen";

// Phase 12: an invoice made from finished jobs (SRS 18.3), the accountant's list and month
// (SRS 18.9), a clinic's own invoices, and the warning about invoices that are overdue.
//
// The owner's decision of 2026-12-28: no fiscalisation. The owner makes the invoice when a
// job is done and the accountant sees it; nothing is sent anywhere.
//
// The owner's decisions of 2026-12-30: the jobs of one patient with one dentist go on an
// "obračun" first (a number, on screen only). An R1 invoice is made from an obračun, for
// the jobs the dentist wants one for; the rest is paid without one. The clinic sees its
// obračuni, the accountant never does.
//
// "Done when" 2: the accountant can find and download a full month without help. The first
// test does exactly that on the accountant's screen.
//
// The list of invoices, the counter of invoice numbers and the laboratory's details are
// shared by every test: each test makes a clinic and jobs of its own, reads the number
// its invoice got, and enters the same details as every other test. Every name is invented.

const accountantApi = () => apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);

async function accountantWindow(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile("accountant") });
  return context.newPage();
}

const invoiceCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Račun ${number}`, exact: true }) });

/** An obračun on the owner's list, above the invoices. */
const statementCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Obračun ${number}`, exact: true }) });

const PATIENT = "Izmišljena Pacijentica";

/** A finished job of the clinic with a price: what can go on an obračun and on an invoice. */
async function doneJob(
  owner: SupabaseClient,
  testInfo: Parameters<typeof newClinicJob>[1],
  clinic: OwnDentist,
  price: number,
  patientName = PATIENT,
): Promise<ClinicJob> {
  const job = await newClinicJob(owner, testInfo, clinic, {
    stageNames: ["Izrada"],
    patientName,
  });
  await finishJob(owner, job);
  const set = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: price });
  expect(set.error, "set_job_price").toBeNull();
  return job;
}

async function invoiceOf(owner: SupabaseClient, clinicId: string) {
  const { data, error } = await owner
    .from("invoices")
    .select(
      "id, number, kind, amount, status, source, due_date, clinic_name, issuer_name, statement_id",
    )
    .eq("clinic_id", clinicId)
    .order("created_at", { ascending: false });
  expect(error).toBeNull();
  return data ?? [];
}

/** The words of a PDF, read back from its bytes. */
async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true })
    .promise;
  const parts: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    for (const item of content.items) if ("str" in item) parts.push(item.str);
  }
  return parts.join(" ").replace(/\s+/g, " ");
}

/** The month of today in Zagreb: `2027-01`. */
const thisMonth = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date()).slice(0, 7);

const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());

test.describe("obračuni and the invoices made from them (Phase 12)", () => {
  // The owner's words of 2026-12-30: a patient has three jobs with one dentist. The owner
  // puts them on an "obračun"; the dentist wants an invoice for two and pays the third in
  // cash. "Izradi R1" makes the invoice for the two, "Upiši uplatu" records the cash for
  // the third, and the obračun is closed.
  test("an obračun of a patient's three jobs: an R1 for two, cash for the third; the clinic sees it, the accountant sees the invoice only", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(360_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const [first, second, third] = [
      await doneJob(owner, testInfo, clinic, 180),
      await doneJob(owner, testInfo, clinic, 540.5),
      await doneJob(owner, testInfo, clinic, 99),
    ];
    // A job of another patient of the same clinic: it cannot go on the same obračun.
    const elses = await doneJob(owner, testInfo, clinic, 75, "Drugi Izmišljeni");
    const mixed = await owner.rpc("create_statement", {
      p_job_ids: [third.id, elses.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(mixed.error?.message).toBe("statement_one_patient");

    // The owner: "Novi obračun". Nobody's job and no price is on the page until asked for.
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/racuni");
    await page.getByRole("link", { name: "Novi obračun" }).first().click();
    await expect(heading(page, "Novi obračun")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await expect(page.getByRole("main")).not.toContainText("€");
    // (The list the owner came from names patients and is still in the page, hidden: only
    // what is shown counts here.)
    await expect(shown(page, PATIENT, false)).toHaveCount(0);

    await button(page, "Prikaži poslove").click();
    const tick = (job: ClinicJob) =>
      page.getByRole("checkbox", { name: new RegExp(`\\(${job.number}\\) `) });
    // Two patients: none is chosen for the owner, and no job is shown before one is.
    await expect(choice(page, "Pacijent")).toHaveValue("");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await button(page, "Izradi obračun").click();
    await expect(shown(page, "Odaberite pacijenta.")).toBeVisible();

    // The patient is the second filter: only that patient's jobs are offered.
    await choice(page, "Pacijent").selectOption({ label: PATIENT });
    await expect(tick(first)).toBeVisible();
    await expect(tick(third)).not.toBeChecked();
    await expect(tick(elses)).toHaveCount(0);
    await expect(shown(page, `Doktor: ${clinic.dentistName}`)).toBeVisible();

    // Nothing ticked: said in plain words, nothing made.
    await button(page, "Izradi obračun").click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Označite barem jedan posao." }),
    ).toBeVisible();

    await button(page, "Označi sve").click();
    await expect(tick(first)).toBeChecked();
    await expect(shown(page, "Ukupno: 819,50 €")).toBeVisible();
    await button(page, "Izradi obračun").click();
    await expect(
      page.getByRole("status").filter({ hasText: /Obračun O-\d+\/\d{4} je izrađen\./ }),
    ).toBeVisible({ timeout: 60_000 });

    // An obračun is a number and its jobs: no PDF, no amount, nothing of an invoice.
    const statements = await owner
      .from("statements")
      .select("id, number, dentist_id, cancelled_at, statement_jobs(job_id)")
      .eq("clinic_id", clinic.clinicId);
    expect(statements.error).toBeNull();
    expect(statements.data).toHaveLength(1);
    const statement = statements.data?.[0];
    const number = statement?.number as string;
    expect(number).toMatch(/^O-\d+\/\d{4}$/);
    expect(statement?.dentist_id).toBe(clinic.dentistId);
    expect(statement?.statement_jobs.map((row) => row.job_id).sort()).toEqual(
      [first.id, second.id, third.id].sort(),
    );
    expect(await invoiceOf(owner, clinic.clinicId)).toEqual([]);

    // On "Računi", above the invoices: whose it is and how many jobs wait, never how much.
    await page.getByRole("link", { name: "Otvori popis obračuna" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/racuni$/);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const row = statementCard(page, number);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Otvoren");
    await expect(row).toContainText(`Pacijent: ${PATIENT}`);
    await expect(row).toContainText(`${clinic.clinicName} · ${clinic.dentistName}`);
    await expect(row).toContainText("3 posla, još 3 posla za naplatu");
    await expect(page.getByRole("main")).not.toContainText("€");

    // "Poslovi na obračunu": closed as the page loads; open, each job with its price.
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    const jobsOf = row.getByRole("region", { name: `Poslovi na obračunu ${number}` });
    await expect(jobsOf.getByRole("listitem")).toHaveCount(3);
    await expect(jobsOf).toContainText("Cijena 180,00 €");
    await expect(jobsOf).toContainText("Cijena 540,50 €");
    await expect(jobsOf).toContainText("Cijena 99,00 €");
    await expect(jobsOf).toContainText("Ukupno: 819,50 €");
    await expect(jobsOf).toContainText("Preostalo: 819,50 €");
    await expect(
      jobsOf.getByRole("link", { name: new RegExp(`\\(${first.number}\\) `) }),
    ).toHaveAttribute("href", `/vlasnik/poslovi/${first.id}`);
    await row.getByRole("button", { name: `Sakrij poslove obračun ${number}` }).click();
    await expect(page.getByRole("main")).not.toContainText("€");

    // The dentist wants an invoice for two of the jobs: "Izradi R1" offers the jobs of
    // this obračun and nothing else.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${number}`);
    const offered = (job: ClinicJob) =>
      making.getByRole("checkbox", { name: new RegExp(`\\(${job.number}\\) `) });
    await expect(making.getByRole("checkbox")).toHaveCount(3);
    await expect(offered(elses)).toHaveCount(0);
    await button(making, "Izradi R1 račun").click();
    await expect(making.getByText("Označite barem jedan posao.")).toBeVisible();
    await offered(first).check();
    await offered(second).check();
    await expect(making.getByText("Ukupno: 720,50 €")).toBeVisible();
    // The settings suggest a day of payment; the delivery is today.
    await expect(field(making, "Rok plaćanja (neobavezno)")).not.toHaveValue("");
    await field(making, "Napomena na računu (neobavezno)").fill("Radovi za siječanj.");
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );

    const [made] = await invoiceOf(owner, clinic.clinicId);
    expect(made).toMatchObject({
      status: "ready",
      source: "created",
      kind: "r1",
      amount: 720.5,
      statement_id: statement?.id,
      clinic_name: clinic.clinicName,
      issuer_name: INVOICE_ISSUER.name,
    });
    const invoiceNumber = made?.number as string;
    expect(invoiceNumber).toMatch(/^\d+\/\d{4}$/);
    // Its lines are the two jobs, and the jobs took the invoice's day of payment.
    const items = await owner
      .from("invoice_items")
      .select("job_id, amount, job_number")
      .eq("invoice_id", made?.id as string)
      .order("position");
    expect(items.data?.map((item) => item.job_number).sort()).toEqual(
      [first.number, second.number].sort(),
    );
    const due = await owner
      .from("job_financials")
      .select("due_date")
      .in("job_id", [first.id, second.id]);
    expect(due.data?.map((line) => line.due_date)).toEqual([made?.due_date, made?.due_date]);

    // The invoice is on the list below, with its PDF: drawn here, and it says what the
    // invoice says. No patient, and nothing of the job that stayed on the obračun.
    const ownerCard = invoiceCard(page, invoiceNumber);
    await expect(ownerCard).toBeVisible();
    await expect(ownerCard).toContainText("Izrađen u aplikaciji");
    await expect(ownerCard).toContainText("R1");
    const saved = await download(
      page,
      ownerCard.getByRole("button", { name: `Preuzmi račun ${invoiceNumber}` }),
    );
    expect(saved.name).toBe(`Racun-${invoiceNumber.replace("/", "-")}.pdf`);
    expect(saved.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const text = await pdfText(saved.bytes);
    for (const expected of [
      `Račun br. ${invoiceNumber}`,
      INVOICE_ISSUER.name,
      `OIB: ${INVOICE_ISSUER.oib}`,
      clinic.clinicName,
      // The kind of work (`newClinicJob` calls it "Most …").
      "Most ",
      "720,50",
      "Radovi za siječanj.",
      INVOICE_ISSUER.footer,
    ]) {
      expect(text, expected).toContain(expected);
    }
    expect(text).not.toContain(PATIENT);
    // A line says the kind of work and nothing else (the owner, 2027-01-01): no job's
    // number and no doctor.
    for (const absent of [first.number, second.number, third.number, clinic.dentistName]) {
      expect(text, absent).not.toContain(absent);
    }
    expect(text).not.toContain(number);
    // An invoice made here is never corrected, only cancelled.
    await expect(ownerCard.getByRole("button", { name: /Ispravi podatke/ })).toHaveCount(0);
    await expect(ownerCard.getByRole("button", { name: /^Storniraj/ })).toBeVisible();
    await expect(ownerCard).not.toContainText("720,50");
    await button(page, "Prikaži iznose").click();
    await expect(ownerCard).toContainText("720,50 €");
    await expect(ownerCard).toContainText("Plaćeno 0,00 € · preostalo 720,50 €");
    await button(page, "Sakrij iznose").click();

    // "Poslovi na računu": the two jobs with their prices and whose they are.
    await ownerCard
      .getByRole("button", { name: `Poslovi na računu račun ${invoiceNumber}` })
      .click();
    const invoiceJobs = ownerCard.getByRole("region", {
      name: `Poslovi na dokumentu ${invoiceNumber}`,
    });
    await expect(invoiceJobs).toContainText(`Pacijent: ${PATIENT}`);
    await expect(invoiceJobs.getByRole("listitem")).toHaveCount(2);
    // Each job says how far it is: both are finished.
    await expect(invoiceJobs.getByText("Završeno", { exact: true })).toHaveCount(2);
    await expect(invoiceJobs).toContainText("Ukupno: 720,50 €");
    await ownerCard.getByRole("button", { name: `Sakrij poslove račun ${invoiceNumber}` }).click();

    // One job is left on the obračun. Its row says so, and what stands where.
    await expect(row).toContainText("3 posla, još 1 posao za naplatu");
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    await expect(jobsOf.getByText(`Na računu ${invoiceNumber}`)).toHaveCount(2);
    await expect(jobsOf.getByText("Bez računa")).toHaveCount(1);
    // A job on an invoice cannot be taken off; the one that is still untouched can.
    await expect(jobsOf.getByRole("button", { name: /^Ukloni/ })).toHaveCount(1);
    await expect(
      jobsOf.getByRole("button", { name: `Ukloni posao ${third.number} s obračuna` }),
    ).toBeVisible();
    await expect(row.getByRole("button", { name: /^Poništi obračun/ })).toHaveCount(0);
    const kept = await owner.rpc("remove_statement_job", {
      p_statement_id: statement?.id as string,
      p_job_id: first.id,
    });
    expect(kept.error?.message).toBe("statement_job_invoiced");
    await row.getByRole("button", { name: `Sakrij poslove obračun ${number}` }).click();

    // On a phone nothing is wider than the screen.
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    // The cash for the third job: "Upiši uplatu" opens the form of a payment with the
    // job that is on no invoice, what it owes, the obračun's number and "Gotovina".
    await expect(page.getByRole("main")).not.toContainText("99,00");
    await row.getByRole("button", { name: `Upiši uplatu obračun ${number}` }).click();
    const paying = dialogNamed(page, `Uplata za obračun ${number}`);
    await expect(field(paying, "Iznos (€)")).toHaveValue("99,00");
    await expect(choice(paying, "Način plaćanja")).toHaveValue("cash");
    await expect(field(paying, "Broj računa")).toHaveValue(number);
    await expect(
      paying.getByRole("checkbox", { name: new RegExp(`\\(${third.number}\\) `) }),
    ).toBeChecked();
    await expect(
      paying.getByRole("checkbox", { name: new RegExp(`\\(${first.number}\\) `) }),
    ).toHaveCount(0);
    await button(paying, "Spremi uplatu").click();
    await expect(statusWith(page, "Uplata je zabilježena.")).toBeVisible();
    await expect(paying).toHaveCount(0);
    const paid = await owner
      .from("payments")
      .select("amount, method, invoice_number, payment_allocations(job_id, amount)")
      .eq("clinic_id", clinic.clinicId);
    expect(paid.error).toBeNull();
    expect(paid.data).toEqual([
      {
        amount: 99,
        method: "cash",
        invoice_number: number,
        payment_allocations: [{ job_id: third.id, amount: 99 }],
      },
    ]);

    // Every job is on an invoice or paid: the obračun is closed. It leaves the list of
    // open ones and stays among all of them, with no button that would change it.
    await expect(row).toHaveCount(0);
    await page.getByRole("link", { name: "Prikaži sve obračune" }).click();
    await expect(page).toHaveURL(/obracuni=svi/);
    await expect(page).toHaveURL(new RegExp(`ordinacija=${clinic.clinicId}`));
    await expect(row).toContainText("Zatvoren");
    await expect(row).toContainText("3 posla");
    await expect(row).not.toContainText("za naplatu");
    await expect(row.getByRole("button", { name: /^(Izradi R1|Upiši uplatu)/ })).toHaveCount(0);
    // The invoice keeps its own "Upiši uplatu", with no way of payment chosen.
    await invoiceCard(page, invoiceNumber)
      .getByRole("button", { name: `Upiši uplatu račun ${invoiceNumber}` })
      .click();
    const forInvoice = dialogNamed(page, `Uplata za ${invoiceNumber}`);
    await expect(field(forInvoice, "Iznos (€)")).toHaveValue("720,50");
    await expect(choice(forInvoice, "Način plaćanja")).toHaveValue("");
    await button(forInvoice, "Odustani").click();

    // The accountant: the invoice, with its amount, read only; nothing of the obračun, on
    // screen or with a script.
    const accountant = await accountantWindow(browser);
    await accountant.goto("/racunovodstvo");
    await choice(accountant, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(accountant, "Traži").click();
    const card = invoiceCard(accountant, invoiceNumber);
    await expect(card).toBeVisible();
    await expect(card).toContainText("720,50 €");
    await expect(card).not.toContainText("Plaćeno");
    await expect(accountant.getByRole("main")).not.toContainText("Obračun");
    await expect(accountant.getByRole("main")).not.toContainText(number);
    await expect(accountant.getByRole("link", { name: "Novi obračun" })).toHaveCount(0);
    await expect(accountant.getByRole("button", { name: /^Storniraj/ })).toHaveCount(0);
    const books = await accountantApi();
    for (const table of ["statements", "statement_jobs"] as const) {
      expect((await books.from(table).select("*")).data ?? [], `accountant: ${table}`).toEqual([]);
    }
    expect((await books.rpc("owner_statements", { p_scope: "all" })).error).not.toBeNull();
    const one = await download(
      accountant,
      card.getByRole("button", { name: `Preuzmi račun ${invoiceNumber}` }),
    );
    expect(one.bytes.equals(saved.bytes)).toBe(true);

    // The month: one choice, one button, one file with the PDFs and a list for Excel.
    const month = thisMonth();
    await choice(accountant, "Mjesec izdavanja").selectOption(month);
    await expect(accountant).toHaveURL(new RegExp(`od=${month}-01`));
    await expect(invoiceCard(accountant, invoiceNumber)).toBeVisible();
    const bundle = await download(accountant, button(accountant, "Preuzmi sve s popisa"));
    expect(bundle.name).toBe(`racuni-${month}.zip`);
    expect(bundle.bytes.subarray(0, 2).toString()).toBe("PK");
    // Nothing in the archive is compressed, so names and contents can be read as they are.
    expect(bundle.bytes.includes(Buffer.from(`Racun-${invoiceNumber.replace("/", "-")}.pdf`))).toBe(
      true,
    );
    expect(bundle.bytes.includes(Buffer.from("Popis računa.xlsx"))).toBe(true);
    expect(bundle.bytes.includes(saved.bytes)).toBe(true);
    await expect(statusWith(accountant, "Preuzet je 1 račun.")).toBeVisible();

    // The clinic sees its obračun on "Ordinacija": the patient, each job with its price,
    // which is on the invoice and which was paid without one, and what is left to pay.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await dentistPage.goto("/doktor/ordinacija");
    const theirs = dentistPage.getByRole("region", { name: "Obračuni" });
    await expect(theirs).toContainText(`Obračun ${number}`);
    await expect(theirs).toContainText("Zatvoren");
    await expect(theirs).toContainText(`Pacijent: ${PATIENT}`);
    await expect(theirs.getByText(`Na računu ${invoiceNumber}`)).toHaveCount(2);
    await expect(theirs.getByText("Bez računa", { exact: true })).toHaveCount(1);
    await expect(theirs).toContainText("Cijena 99,00 €, plaćeno 99,00 €");
    await expect(theirs).toContainText("Ukupno: 819,50 €");
    await expect(theirs).toContainText("Plaćeno: 99,00 €");
    await expect(theirs).toContainText("Za platiti: 720,50 €");
    await expect(
      theirs.getByRole("link", { name: new RegExp(`\\(${third.number}\\) `) }),
    ).toHaveAttribute("href", `/doktor/poslovi/${third.id}`);
    // The debt is the invoice's two jobs and the other patient's job, which is on no
    // obračun yet; the job paid in cash is not owed.
    const debt = dentistPage.getByRole("region", { name: "Dugovanje prema laboratoriju" });
    await expect(debt).toContainText("Ukupno za platiti: 795,50 €");
    await expect(debt).not.toContainText(third.number);
    // The invoice is among the clinic's invoices, on their own page.
    await dentistPage.goto("/doktor/racuni");
    await expect(dentistPage.getByRole("region", { name: "Računi", exact: true })).toContainText(
      `Račun ${invoiceNumber}`,
    );
    // Nothing of the tables themselves, and nothing of the payment, is the clinic's to read.
    for (const table of ["statements", "statement_jobs", "payments", "job_financials"] as const) {
      expect((await clinic.api.from(table).select("*")).data ?? [], `dentist: ${table}`).toEqual(
        [],
      );
    }
    const own = await clinic.api.rpc("clinic_statements");
    expect(own.error).toBeNull();
    expect(
      (own.data as { number: string; job_id: string; invoiced: boolean; paid: number }[])
        .map((line) => [line.number, line.job_id, line.invoiced, line.paid])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    ).toEqual(
      [
        [number, first.id, true, 0],
        [number, second.id, true, 0],
        [number, third.id, false, 99],
      ].sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    );
    // On a phone nothing is wider than the screen.
    const dentistWidth = await dentistPage.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(dentistWidth.page).toBeLessThanOrEqual(dentistWidth.screen);
    await dentistPage.context().close();

    await page.context().close();
    await accountant.context().close();
  });

  test("an obračun holds a job still in production; jobs are added and taken off, and the whole is cancelled while nothing was made of it", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const done = await doneJob(owner, testInfo, clinic, 100);
    const spare = await doneJob(owner, testInfo, clinic, 40);
    // Still in production, with a price: it can go on an obračun and be paid, not invoiced.
    const inProduction = await newClinicJob(owner, testInfo, clinic, {
      stageNames: ["Izrada"],
      patientName: PATIENT,
    });
    const priced = await owner.rpc("set_job_price", { p_job_id: inProduction.id, p_price: 60 });
    expect(priced.error, "set_job_price").toBeNull();
    // Finished, without a price: listed, and it cannot be ticked.
    const unpriced = await newClinicJob(owner, testInfo, clinic, {
      stageNames: ["Izrada"],
      patientName: PATIENT,
    });
    await finishJob(owner, unpriced);

    // From the job's card: the clinic and the patient are chosen and the job is ticked.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${done.id}`);
    const finance = section(page, "Financije posla");
    await finance.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(finance.getByText("Posao nije ni na jednom obračunu.")).toBeVisible();
    await finance.getByRole("link", { name: "Izradi obračun" }).click();
    await expect(heading(page, "Novi obračun")).toBeVisible();
    await expect(choice(page, "Ordinacija")).toHaveValue(clinic.clinicId);
    await button(page, "Prikaži poslove").click();
    const tick = (job: ClinicJob) =>
      page.getByRole("checkbox", { name: new RegExp(`\\(${job.number}\\) `) });
    await expect(choice(page, "Pacijent")).not.toHaveValue("");
    await expect(tick(done)).toBeChecked();
    await expect(tick(spare)).not.toBeChecked();
    await expect(
      page.getByRole("checkbox", {
        name: new RegExp(`\\(${inProduction.number}\\) .+\\(u izradi\\)$`),
      }),
    ).toBeVisible();
    await expect(tick(unpriced)).toBeDisabled();
    await expect(shown(page, /^Nema cijenu, pa ne može na obračun\./)).toBeVisible();
    await tick(inProduction).check();
    await expect(shown(page, "Ukupno: 160,00 €")).toBeVisible();
    await button(page, "Izradi obračun").click();
    await expect(
      page.getByRole("status").filter({ hasText: /Obračun O-\d+\/\d{4} je izrađen\./ }),
    ).toBeVisible({ timeout: 60_000 });

    const made = await owner
      .from("statements")
      .select("id, number")
      .eq("clinic_id", clinic.clinicId)
      .single();
    expect(made.error).toBeNull();
    const number = made.data?.number as string;
    const statementId = made.data?.id as string;
    // A job is on one obračun at a time.
    const twice = await owner.rpc("create_statement", {
      p_job_ids: [done.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(twice.error?.message).toBe("job_on_statement");

    // The job's card names its obračun.
    await page.goto(`/vlasnik/poslovi/${done.id}`);
    await section(page, "Financije posla")
      .getByRole("button", { name: "Prikaži financije" })
      .click();
    await expect(
      section(page, "Financije posla").getByText(`Posao je na obračunu ${number}.`),
    ).toBeVisible();
    await expect(
      section(page, "Financije posla").getByRole("link", { name: "Izradi obračun" }),
    ).toHaveCount(0);
    await section(page, "Financije posla").getByRole("link", { name: "Otvori obračune" }).click();
    await expect(page).toHaveURL(new RegExp(`/vlasnik/racuni\\?ordinacija=${clinic.clinicId}`));

    const row = statementCard(page, number);
    await expect(row).toContainText("2 posla, još 2 posla za naplatu");
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    const jobsOf = row.getByRole("region", { name: `Poslovi na obračunu ${number}` });
    await expect(jobsOf.getByRole("listitem")).toHaveCount(2);
    // Each job says how far it is: the finished one, and the other with the stage it is at.
    await expect(jobsOf.getByText("Završeno", { exact: true })).toHaveCount(1);
    await expect(jobsOf.getByText("U izradi: Izrada", { exact: true })).toHaveCount(1);

    // "Dodaj posao": the patient's other jobs that have a price. One, so it is ticked.
    await jobsOf.getByRole("button", { name: `Dodaj posao obračun ${number}` }).click();
    const adding = dialogNamed(page, `Dodaj posao na obračun ${number}`);
    await expect(adding.getByRole("checkbox")).toHaveCount(1);
    await expect(
      adding.getByRole("checkbox", { name: new RegExp(`\\(${spare.number}\\) `) }),
    ).toBeChecked();
    await button(adding, "Dodaj na obračun").click();
    await expect(statusWith(page, "Poslovi su dodani na obračun.")).toBeVisible();
    await expect(jobsOf.getByRole("listitem")).toHaveCount(3);
    await expect(jobsOf).toContainText("Ukupno: 200,00 €");
    await expect(row).toContainText("3 posla, još 3 posla za naplatu");

    // "Ukloni": taken off again, and free for another obračun.
    await jobsOf.getByRole("button", { name: `Ukloni posao ${spare.number} s obračuna` }).click();
    await expect(statusWith(page, "Posao je uklonjen s obračuna.")).toBeVisible();
    await expect(jobsOf.getByRole("listitem")).toHaveCount(2);
    const lines = await owner
      .from("statement_jobs")
      .select("job_id, removed_at")
      .eq("statement_id", statementId);
    expect(
      lines.data
        ?.filter((line) => line.removed_at === null)
        .map((line) => line.job_id)
        .sort(),
    ).toEqual([done.id, inProduction.id].sort());
    // What was taken off stays in the records.
    expect(lines.data?.find((line) => line.job_id === spare.id)?.removed_at).not.toBeNull();

    // An invoice can be made for the job in production as well (the owner, 2027-01-01):
    // both are offered, and the one in production says so. Nothing is ticked for the owner.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${number}`);
    await expect(making.getByRole("checkbox")).toHaveCount(2);
    await expect(
      making.getByRole("checkbox", {
        name: new RegExp(`\\(${inProduction.number}\\) .+\\(u izradi\\)$`),
      }),
    ).not.toBeChecked();
    await expect(
      making.getByRole("checkbox", { name: new RegExp(`\\(${done.number}\\) `) }),
    ).not.toBeChecked();
    await button(making, "Odustani").click();
    const foreign = await owner.rpc("create_invoice", {
      p_statement_id: statementId,
      p_job_ids: [spare.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(foreign.error?.message).toBe("job_not_on_statement");

    // Nothing was made of it: the whole obračun can be cancelled, after a question.
    await jobsOf.getByRole("button", { name: `Poništi obračun obračun ${number}` }).click();
    const asking = dialogNamed(page, `Poništiti obračun ${number}?`);
    await button(asking, "Poništi obračun").click();
    await expect(statusWith(page, "Obračun je poništen.")).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByRole("link", { name: "Prikaži sve obračune" }).click();
    await expect(row).toContainText("Poništen");
    await expect(row.getByRole("button")).toHaveCount(0);
    // A cancellation is not taken back: nothing can be added to it any more, and the
    // number is not used again.
    const late = await owner.rpc("add_statement_jobs", {
      p_statement_id: statementId,
      p_job_ids: [spare.id],
    });
    expect(late.error).not.toBeNull();
    const next = await owner.rpc("create_statement", {
      p_job_ids: [done.id, inProduction.id, spare.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(next.error, "the jobs are free for a new obračun").toBeNull();
    const numbers = await owner
      .from("statements")
      .select("number, cancelled_at")
      .eq("clinic_id", clinic.clinicId)
      .order("created_at");
    expect(numbers.data).toHaveLength(2);
    expect(numbers.data?.[0]?.number).toBe(number);
    expect(numbers.data?.[1]?.number).not.toBe(number);
    expect(numbers.data?.[1]?.cancelled_at).toBeNull();

    // On a phone nothing is wider than the screen.
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    await page.context().close();
  });

  test("after the cash for the finished job, an R1 is still made for the job in production", async ({
    browser,
  }, testInfo) => {
    // The owner, 2027-01-01: "I closed 1 job … I still need the button Create R1 invoice
    // (currently button dissapears after i pay 1 job)". The job that was left was still
    // in production, and an invoice used to be for a finished job only.
    test.setTimeout(300_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const done = await doneJob(owner, testInfo, clinic, 200);
    const inProduction = await newClinicJob(owner, testInfo, clinic, {
      stageNames: ["Izrada"],
      patientName: PATIENT,
    });
    const priced = await owner.rpc("set_job_price", { p_job_id: inProduction.id, p_price: 300 });
    expect(priced.error, "set_job_price").toBeNull();
    const statement = await newStatement(owner, [done.id, inProduction.id]);
    const number = statement.number;

    // The cash for the finished job, as "Upiši uplatu" records it.
    const paid = await owner.rpc("record_payment", {
      p_clinic_id: clinic.clinicId,
      p_amount: 200,
      p_method: "cash",
      p_paid_on: today(),
      p_allocations: [{ job_id: done.id, amount: 200 }],
      p_request_key: crypto.randomUUID(),
      p_invoice_number: number,
    });
    expect(paid.error, "record_payment").toBeNull();

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const row = statementCard(page, number);
    await expect(row).toContainText("2 posla, još 1 posao za naplatu");

    // The button is still there, and offers the one job that is left: ticked, since
    // there is nothing to choose, and marked as still being made.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${number}`);
    await expect(making.getByRole("checkbox")).toHaveCount(1);
    await expect(
      making.getByRole("checkbox", {
        name: new RegExp(`\\(${inProduction.number}\\) .+\\(u izradi\\)$`),
      }),
    ).toBeChecked();
    await expect(making.getByText("Ukupno: 300,00 €")).toBeVisible();
    await expect(
      making.getByText(
        "Ono što je već na računu ili za što je nešto plaćeno ne ide na račun, pa nije ponuđeno.",
      ),
    ).toBeVisible();
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );

    // An R1 of 300 for the job, which stays in production.
    const [made] = await invoiceOf(owner, clinic.clinicId);
    expect(made).toMatchObject({
      status: "ready",
      source: "created",
      kind: "r1",
      amount: 300,
      statement_id: statement.id,
    });
    const items = await owner
      .from("invoice_items")
      .select("job_id")
      .eq("invoice_id", made?.id as string);
    expect(items.data?.map((item) => item.job_id)).toEqual([inProduction.id]);
    const job = await owner.from("jobs").select("status").eq("id", inProduction.id).single();
    expect(job.data?.status).toBe("started");

    // Under the invoice the job says how far it is.
    const card = invoiceCard(page, made?.number as string);
    await card.getByRole("button", { name: `Poslovi na računu račun ${made?.number}` }).click();
    await expect(
      card
        .getByRole("region", { name: `Poslovi na dokumentu ${made?.number}` })
        .getByText("U izradi: Izrada", { exact: true }),
    ).toBeVisible();

    // One job paid, the other on an invoice: the obračun is closed and leaves the open ones.
    await expect(row).toHaveCount(0);
  });

  test("an invoice is cancelled, never changed: it stays on both lists, its job keeps its price while invoiced and goes back to its obračun", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 200);
    const statement = await newStatement(owner, [job.id]);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id], {
      statementId: statement.id,
    });

    // While the job is on an invoice its price cannot change, and it is offered for no
    // other obračun.
    const locked = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: 250 });
    expect(locked.error?.message).toBe("job_invoiced");
    const offered = await owner.rpc("statement_candidates", { p_clinic_id: clinic.clinicId });
    expect(offered.data).toEqual([]);
    // The same job cannot be invoiced twice.
    const twice = await owner.rpc("create_invoice", {
      p_statement_id: statement.id,
      p_job_ids: [job.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(twice.error?.message).toBe("job_already_invoiced");
    // Nothing of it can be written directly, by the owner either.
    const direct = await owner
      .from("invoices")
      .update({ amount: 1 })
      .eq("id", invoice.id)
      .select("id");
    expect(direct.data ?? []).toEqual([]);
    const corrected = await owner.rpc("update_invoice", {
      p_invoice_id: invoice.id,
      p_number: `${invoice.number}-X`,
      p_issue_date: today(),
      p_amount: 1,
    });
    expect(corrected.error?.message).toBe("invoice_issued");

    // The job's card says which invoice and which obračun it is on, inside the closed
    // section.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    const finance = section(page, "Financije posla");
    await expect(finance).not.toContainText(invoice.number);
    await finance.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(finance.getByText(new RegExp(`^Račun ${invoice.number} · `))).toBeVisible();
    await expect(finance.getByText(`Posao je na obračunu ${statement.number}.`)).toBeVisible();
    await expect(finance.getByRole("link", { name: "Izradi obračun" })).toHaveCount(0);

    // Its obračun is closed: every job of it is on an invoice.
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    await expect(statementCard(page, statement.number)).toHaveCount(0);

    // "Storniraj" asks for a reason.
    const card = invoiceCard(page, invoice.number);
    await card.getByRole("button", { name: `Storniraj račun ${invoice.number}` }).click();
    const dialog = dialogNamed(page, `Storniranje računa ${invoice.number}`);
    await button(dialog, "Storniraj račun").click();
    await expect(dialog.getByText("Upišite razlog storniranja.")).toBeVisible();
    await field(dialog, "Razlog").fill("Pogrešna ordinacija.");
    await button(dialog, "Storniraj račun").click();
    await expect(statusWith(page, "Račun je storniran.")).toBeVisible();
    await expect(card).toContainText("Stornirano");
    await expect(card).toContainText("Pogrešna ordinacija.");
    await expect(card.getByRole("button", { name: /^Storniraj/ })).toHaveCount(0);

    // It cannot be cancelled twice, and the cancellation cannot be taken back.
    const again = await owner.rpc("void_invoice", { p_invoice_id: invoice.id, p_reason: "Opet." });
    expect(again.error?.message).toBe("invoice_already_voided");

    // The accountant still sees it, marked.
    const accountant = await accountantWindow(browser);
    await accountant.goto(`/racunovodstvo?ordinacija=${clinic.clinicId}`);
    await expect(invoiceCard(accountant, invoice.number)).toContainText("Stornirano");
    await accountant.context().close();

    // The job waits on its obračun again, which is open: a new invoice is made from it,
    // with the job ticked.
    const row = statementCard(page, statement.number);
    await expect(row).toContainText("Otvoren");
    await expect(row).toContainText("1 posao, još 1 posao za naplatu");
    await row.getByRole("button", { name: `Izradi R1 obračun ${statement.number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${statement.number}`);
    await expect(
      making.getByRole("checkbox", { name: new RegExp(`\\(${job.number}\\) `) }),
    ).toBeChecked();
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );
    const invoices = await invoiceOf(owner, clinic.clinicId);
    expect(invoices).toHaveLength(2);
    // The cancelled number is not used again.
    expect(invoices[0]?.number).not.toBe(invoice.number);
    expect(invoices[0]?.statement_id).toBe(statement.id);

    await page.context().close();
  });

  test("an invoice whose PDF did not arrive keeps its number, is hidden from the accountant, and is finished with one button", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 310);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id], { withPdf: false });

    const accountantRows = async () => {
      const accountant = await accountantApi();
      const rows = await accountant.from("invoices").select("id").eq("id", invoice.id);
      expect(rows.error).toBeNull();
      return rows.data?.length;
    };
    expect(await accountantRows()).toBe(0);

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const card = invoiceCard(page, invoice.number);
    await expect(card).toContainText("PDF nije spremljen");
    await expect(card.getByRole("button", { name: /^Preuzmi račun/ })).toHaveCount(0);
    await card.getByRole("button", { name: `Dovrši račun ${invoice.number}` }).click();
    await expect(statusWith(page, "Račun je dovršen i sada je na popisu.")).toBeVisible({
      timeout: 60_000,
    });
    await expect(card).not.toContainText("PDF nije spremljen");

    expect(await accountantRows()).toBe(1);
    const saved = await download(
      page,
      card.getByRole("button", { name: `Preuzmi račun ${invoice.number}` }),
    );
    const text = await pdfText(saved.bytes);
    expect(text).toContain(`Račun br. ${invoice.number}`);
    expect(text).toContain("Most ");
    expect(text).not.toContain(job.number);
    expect(text).toContain("310,00");

    await page.context().close();
  });

  // The owner's words of 2026-12-29: an invoice is downloadable from the dentist's side.
  // A purchase order is no longer made from it (2027-01-02: it is made on the job's page,
  // `orders-from-jobs.spec.ts`); one that was made that way before is still downloaded.
  test("a clinic sees its own invoices and downloads a purchase order once made for one; never another clinic's, and not once the owner switches it off", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const other = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 150);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id]);

    // Shown from the start: the invoice with its dates, its amount, what is paid, its PDF.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await dentistPage.goto("/doktor/racuni");
    await expect(heading(dentistPage, "Računi")).toBeVisible();
    const list = dentistPage.getByRole("region", { name: "Računi", exact: true });
    await expect(list).toContainText(`Račun ${invoice.number}`);
    await expect(list).toContainText("Iznos 150,00 €");
    await expect(list).toContainText("Plaćeno 0,00 € · preostalo 150,00 €");
    const saved = await download(
      dentistPage,
      list.getByRole("button", { name: `Preuzmi PDF račun ${invoice.number}` }),
    );
    expect(saved.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // Still nothing of the table itself, of its lines or of what was paid.
    expect((await clinic.api.from("invoices").select("id")).data ?? []).toEqual([]);
    expect((await clinic.api.from("invoice_items").select("id")).data ?? []).toEqual([]);
    expect((await clinic.api.from("purchase_orders").select("id")).data ?? []).toEqual([]);
    const states = await clinic.api.rpc("invoice_payment_states", {
      p_invoice_ids: [invoice.id],
    });
    expect(states.error).not.toBeNull();

    // No order is made from an invoice any more: the button is gone.
    const year = new Date().getFullYear();
    await expect(list).not.toContainText("Narudžbenica");
    await expect(list.getByRole("button", { name: /Kreiraj narudžbenicu/ })).toHaveCount(0);
    // One that was made from this invoice before is named beside it and downloaded.
    expect(await oldInvoiceOrder(invoice.id)).toBe(`N-1/${year}`);
    await dentistPage.reload();
    await expect(list).toContainText(`Narudžbenica N-1/${year}`);
    const order = await download(
      dentistPage,
      list.getByRole("button", { name: `Preuzmi narudžbenicu za račun ${invoice.number}` }),
    );
    expect(order.name).toBe(`Narudzbenica-N-1-${year}.pdf`);
    const orderText = await pdfText(order.bytes);
    expect(orderText).toContain(`Narudžbenica br. N-1/${year}`);
    expect(orderText).toContain(clinic.clinicName);
    expect(orderText).toContain("DOBAVLJAČ");
    expect(orderText).toContain(invoice.number);
    expect(orderText).toContain(job.number);
    expect(orderText).toContain("150,00 €");
    expect(orderText).not.toContain(PATIENT);
    // It is downloaded again, the same.
    const again = await download(
      dentistPage,
      list.getByRole("button", { name: `Preuzmi narudžbenicu za račun ${invoice.number}` }),
    );
    expect(again.name).toBe(order.name);
    expect(await pdfText(again.bytes)).toBe(orderText);
    const made = await owner.from("purchase_orders").select("number").eq("invoice_id", invoice.id);
    expect(made.data).toEqual([{ number: `N-1/${year}` }]);

    // The other clinic's dentist reaches none of it.
    expect((await other.api.rpc("clinic_invoices")).data).toEqual([]);
    const foreign = await other.api.rpc("clinic_invoice_file", { p_invoice_id: invoice.id });
    expect(foreign.error?.message).toBe("invoice_not_found");
    const foreignOrder = await other.api.rpc("clinic_order_document", {
      p_invoice_id: invoice.id,
    });
    expect(foreignOrder.error?.message).toBe("order_not_found");

    // The owner switches it off, on the clinic's page: gone from the dentist's page.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    const sharing = section(page, "Računi za ordinaciju");
    await expect(sharing).toContainText("Ordinacija vidi svoje račune.");
    await button(sharing, "Prestani prikazivati račune ordinaciji").click();
    await expect(statusWith(page, "Ordinacija više ne vidi račune.")).toBeVisible();
    await dentistPage.reload();
    await expect(
      list.getByText("Nijedan laboratorij s kojim radite trenutačno vam ne prikazuje račune."),
    ).toBeVisible();
    await expect(list).not.toContainText(`Račun ${invoice.number}`);
    await expect(dentistPage.getByRole("heading", { name: "Logo na narudžbenicama" })).toHaveCount(
      0,
    );
    expect((await clinic.api.rpc("clinic_invoices")).data).toEqual([]);
    const refused = await clinic.api.rpc("clinic_invoice_file", { p_invoice_id: invoice.id });
    expect(refused.error?.message).toBe("invoice_not_found");

    // And on again.
    await button(sharing, "Dopusti ordinaciji da vidi račune").click();
    await expect(statusWith(page, "Ordinacija sada vidi svoje račune.")).toBeVisible();
    await dentistPage.reload();
    await expect(dentistPage.getByRole("region", { name: "Računi", exact: true })).toContainText(
      `Račun ${invoice.number}`,
    );

    await page.context().close();
    await dentistPage.context().close();
  });

  test("an invoice past its day of payment is announced on the owner's first page and has a list of its own", async ({
    browser,
  }, testInfo) => {
    test.skip(!usesLiteStack, "Only the local stack can move an invoice into the past");
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const late = await doneJob(owner, testInfo, clinic, 120);
    const fresh = await doneJob(owner, testInfo, clinic, 80);
    const overdue = await newMadeInvoice(owner, clinic.clinicId, [late.id], { dueDate: today() });
    const current = await newMadeInvoice(owner, clinic.clinicId, [fresh.id], { dueDate: today() });
    await ageInvoice(overdue.id, 20);

    const listed = await owner.rpc("overdue_invoices");
    expect(listed.data).toContain(overdue.id);
    expect(listed.data).not.toContain(current.id);

    // The first page says how many, never how much.
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik");
    const notice = page
      .getByRole("main")
      .getByText(
        /\d+ račun\S* (je dospio i nije plaćen|su dospjela i nisu plaćena|je dospjelo i nije plaćeno)\./,
      );
    await expect(notice).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("€");
    await page.getByRole("link", { name: "Otvori dospjele račune" }).click();
    await expect(page).toHaveURL(/stanje=dospjeli/);
    await expect(shown(page, "Prikazani su samo dospjeli računi koji nisu plaćeni.")).toBeVisible();

    // Narrowed to the test's clinic, the filter stays: the late one, not the other.
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(page, "Traži").click();
    await expect(page).toHaveURL(/stanje=dospjeli/);
    await expect(invoiceCard(page, overdue.number)).toBeVisible();
    await expect(invoiceCard(page, current.number)).toHaveCount(0);
    await button(page, "Prikaži iznose").click();
    await expect(invoiceCard(page, overdue.number)).toContainText("Dospjelo");

    // Paid in full, it is overdue no longer.
    const payment = await owner.rpc("record_payment", {
      p_clinic_id: clinic.clinicId,
      p_amount: 120,
      p_method: "bank_transfer",
      p_paid_on: today(),
      p_allocations: [{ job_id: late.id, amount: "120" }],
      p_request_key: crypto.randomUUID(),
    });
    expect(payment.error, "record_payment").toBeNull();
    await page.reload();
    await expect(shown(page, "Nema računa koji odgovaraju pretrazi.")).toBeVisible();
    await page.getByRole("link", { name: "Prikaži sve račune" }).click();
    await expect(invoiceCard(page, overdue.number)).toBeVisible();
    await button(page, "Prikaži iznose").click();
    await expect(invoiceCard(page, overdue.number)).toContainText(
      "Plaćeno 120,00 € · preostalo 0,00 €",
    );

    await page.context().close();
  });

  test("the laboratory's details for invoices are checked before they are saved", async ({
    browser,
  }) => {
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/postavke");
    await page.getByRole("link", { name: /^Podaci za račun/ }).click();
    await expect(heading(page, "Podaci za račun")).toBeVisible();
    await expect(field(page, "Naziv laboratorija")).toHaveValue(INVOICE_ISSUER.name);
    // The shape of the number is chosen from examples.
    await expect(choice(page, "Oblik broja računa")).toHaveValue("{n}/{y}");
    await expect(
      choice(page, "Oblik broja računa").getByRole("option", { name: "12/2027" }),
    ).toHaveCount(1);

    await field(page, "OIB").fill("12345678901");
    await field(page, "IBAN (neobavezno)").fill("HR12");
    await button(page, "Spremi podatke za račun").click();
    await expect(shown(page, /^Ovaj broj nije ispravan OIB/)).toBeVisible();
    await expect(shown(page, /^IBAN nije ispravan\./, false)).toBeVisible();
    // What was typed is still there.
    await expect(field(page, "OIB")).toHaveValue("12345678901");

    // The same details every test uses: saved.
    await field(page, "OIB").fill(INVOICE_ISSUER.oib);
    await field(page, "IBAN (neobavezno)").fill("HR12 1001 0051 8630 0016 0");
    await button(page, "Spremi podatke za račun").click();
    await expect(statusWith(page, "Podaci za račun su spremljeni.")).toBeVisible();
    const saved = await owner.from("invoice_settings").select("issuer_oib, issuer_iban").single();
    expect(saved.data).toEqual({
      issuer_oib: INVOICE_ISSUER.oib,
      issuer_iban: INVOICE_ISSUER.iban,
    });

    await page.context().close();
  });

  test("nobody but the owner makes or changes an obračun, makes or cancels an invoice or reads its lines", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const stranger = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 60);
    const spare = await doneJob(owner, testInfo, clinic, 70);
    const free = await doneJob(owner, testInfo, clinic, 80);
    const statement = await newStatement(owner, [job.id, spare.id]);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id], {
      statementId: statement.id,
    });
    const employee = await newEmployee(owner, testInfo, "Ena");

    const others: [string, SupabaseClient][] = [
      ["accountant", await accountantApi()],
      ["employee", employee.api],
      ["dentist", clinic.api],
      ["another clinic's dentist", stranger.api],
    ];
    for (const [who, api] of others) {
      const attempts = {
        create_statement: await api.rpc("create_statement", {
          p_job_ids: [free.id],
          p_request_key: crypto.randomUUID(),
        }),
        add_statement_jobs: await api.rpc("add_statement_jobs", {
          p_statement_id: statement.id,
          p_job_ids: [free.id],
        }),
        remove_statement_job: await api.rpc("remove_statement_job", {
          p_statement_id: statement.id,
          p_job_id: spare.id,
        }),
        cancel_statement: await api.rpc("cancel_statement", { p_statement_id: statement.id }),
        create_invoice: await api.rpc("create_invoice", {
          p_statement_id: statement.id,
          p_job_ids: [spare.id],
          p_request_key: crypto.randomUUID(),
        }),
        void_invoice: await api.rpc("void_invoice", {
          p_invoice_id: invoice.id,
          p_reason: "Ne smije.",
        }),
        set_invoice_settings: await api.rpc("set_invoice_settings", {
          p_issuer_name: "Netko drugi",
          p_issuer_address: "Negdje",
          p_issuer_oib: INVOICE_ISSUER.oib,
        }),
        invoice_document: await api.rpc("invoice_document", { p_invoice_id: invoice.id }),
        statement_candidates: await api.rpc("statement_candidates", {
          p_clinic_id: clinic.clinicId,
        }),
        owner_statements: await api.rpc("owner_statements", { p_scope: "all" }),
        statement_detail: await api.rpc("statement_detail", { p_statement_id: statement.id }),
      };
      for (const [what, attempt] of Object.entries(attempts)) {
        expect(attempt.error, `${who}: ${what}`).not.toBeNull();
      }
      for (const table of [
        "invoice_items",
        "invoice_settings",
        "statements",
        "statement_jobs",
      ] as const) {
        const rows = await api.from(table).select("*");
        expect(rows.data ?? [], `${who}: ${table}`).toEqual([]);
      }
    }
    // A dentist reads the obračuni of the dentist's own clinic, and of no other.
    const own = await clinic.api.rpc("clinic_statements");
    expect((own.data as { number: string }[]).map((line) => line.number)).toEqual([
      statement.number,
      statement.number,
    ]);
    expect((await stranger.api.rpc("clinic_statements")).data).toEqual([]);
    for (const [who, api] of others.slice(0, 2)) {
      expect(
        (await api.rpc("clinic_statements")).error,
        `${who}: clinic_statements`,
      ).not.toBeNull();
    }

    // Nothing was made, changed or cancelled by any of them.
    const invoices = await invoiceOf(owner, clinic.clinicId);
    expect(invoices).toHaveLength(1);
    const state = await owner.from("invoices").select("voided_at").eq("id", invoice.id).single();
    expect(state.data?.voided_at).toBeNull();
    const kept = await owner.from("invoice_settings").select("issuer_name").single();
    expect(kept.data?.issuer_name).toBe(INVOICE_ISSUER.name);
    const standing = await owner
      .from("statements")
      .select("cancelled_at, statement_jobs(job_id, removed_at)")
      .eq("clinic_id", clinic.clinicId);
    expect(standing.data).toHaveLength(1);
    expect(standing.data?.[0]?.cancelled_at).toBeNull();
    expect(
      standing.data?.[0]?.statement_jobs
        .filter((line) => line.removed_at === null)
        .map((line) => line.job_id)
        .sort(),
    ).toEqual([job.id, spare.id].sort());

    // The accountant has no page for making an obračun.
    const accountant = await accountantWindow(browser);
    await accountant.goto("/vlasnik/racuni/izradi");
    await expect(accountant).toHaveURL(/\/racunovodstvo$/);
    await accountant.context().close();
  });
});
