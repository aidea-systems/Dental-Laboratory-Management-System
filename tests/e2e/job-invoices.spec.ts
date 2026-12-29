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

/** A record of cash on the owner's list (the owner's decision of 2026-12-29). */
const recordCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Obračun ${number}`, exact: true }) });

const PATIENT = "Izmišljena Pacijentica";

/** A finished job of the clinic with a price: what can go on an invoice. */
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
    .select("id, number, amount, status, source, due_date, clinic_name, issuer_name")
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

test.describe("invoices made from jobs (Phase 12)", () => {
  test("the owner makes an invoice from two finished jobs; the accountant finds it and downloads the month", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const [first, second, left] = [
      await doneJob(owner, testInfo, clinic, 180),
      await doneJob(owner, testInfo, clinic, 540.5),
      await doneJob(owner, testInfo, clinic, 99),
    ];
    // A job of another patient of the same clinic: it cannot go on the same invoice.
    const elses = await doneJob(owner, testInfo, clinic, 75, "Drugi Izmišljeni");

    // The owner: "Izradi račun". No price is on the page until the owner asks.
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/racuni");
    await page.getByRole("link", { name: "Izradi račun" }).first().click();
    await expect(heading(page, "Izradi račun")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await expect(page.getByRole("main")).not.toContainText("€");

    await button(page, "Prikaži poslove za račun").click();
    const tick = (job: ClinicJob) =>
      page.getByRole("checkbox", { name: new RegExp(`^${job.number} `) });
    await expect(tick(first)).toBeVisible();
    await expect(tick(left)).not.toBeChecked();

    // Nothing ticked: said in plain words, nothing made.
    await button(page, "Izradi račun").click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Označite barem jedan posao." }),
    ).toBeVisible();

    // The jobs are grouped by patient; one invoice is one patient's (the owner's words of
    // 2026-12-29). Once a job is ticked, the other patient's jobs wait.
    await expect(page.getByRole("region", { name: `Pacijent: ${PATIENT}` })).toBeVisible();
    await expect(tick(elses)).toBeEnabled();
    await tick(first).check();
    await expect(tick(elses)).toBeDisabled();
    await expect(tick(left)).toBeEnabled();
    await tick(second).check();
    await expect(shown(page, "Ukupno: 720,50 €")).toBeVisible();
    // And the database refuses two patients on one invoice, whatever the screen allows.
    const mixed = await owner.rpc("create_invoice", {
      p_clinic_id: clinic.clinicId,
      p_job_ids: [left.id, elses.id],
      p_request_key: crypto.randomUUID(),
    });
    expect(mixed.error?.message).toBe("invoice_one_patient");
    // The settings suggest a day of payment; the delivery is today.
    await expect(field(page, "Rok plaćanja (neobavezno)")).not.toHaveValue("");
    await field(page, "Napomena na računu (neobavezno)").fill("Radovi za siječanj.");
    await button(page, "Izradi račun").click();

    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      {
        timeout: 60_000,
      },
    );
    const [made] = await invoiceOf(owner, clinic.clinicId);
    expect(made).toMatchObject({
      status: "ready",
      source: "created",
      amount: 720.5,
      clinic_name: clinic.clinicName,
      issuer_name: INVOICE_ISSUER.name,
    });
    const number = made?.number as string;
    expect(number).toMatch(/^\d+\/\d{4}$/);
    await expect(statusWith(page, `Račun ${number} je izrađen.`)).toBeVisible();

    // Its lines are the two jobs, and the jobs took the invoice's day of payment.
    const items = await owner
      .from("invoice_items")
      .select("job_id, amount, job_number")
      .eq("invoice_id", made?.id as string)
      .order("position");
    expect(items.data?.map((item) => item.job_number)).toEqual([first.number, second.number]);
    const due = await owner
      .from("job_financials")
      .select("due_date")
      .in("job_id", [first.id, second.id]);
    expect(due.data?.map((row) => row.due_date)).toEqual([made?.due_date, made?.due_date]);

    // The PDF: drawn here, stored, and it says what the invoice says. No patient.
    const saved = await download(page, button(page, "Preuzmi PDF"));
    expect(saved.name).toBe(`Racun-${number.replace("/", "-")}.pdf`);
    expect(saved.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const text = await pdfText(saved.bytes);
    for (const expected of [
      `Račun br. ${number}`,
      INVOICE_ISSUER.name,
      `OIB: ${INVOICE_ISSUER.oib}`,
      clinic.clinicName,
      first.number,
      second.number,
      clinic.dentistName,
      "720,50",
      "Radovi za siječanj.",
      INVOICE_ISSUER.footer,
    ]) {
      expect(text, expected).toContain(expected);
    }
    expect(text).not.toContain(PATIENT);
    expect(text).not.toContain(left.number);

    // On the owner's list: no amount until asked, then what was paid as well.
    await page.getByRole("link", { name: "Otvori popis računa" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/racuni$/);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const ownerCard = invoiceCard(page, number);
    await expect(ownerCard).toBeVisible();
    await expect(ownerCard).toContainText("Izrađen u aplikaciji");
    await expect(ownerCard).not.toContainText("720,50");
    // An invoice made here is never corrected, only cancelled.
    await expect(ownerCard.getByRole("button", { name: /Ispravi podatke/ })).toHaveCount(0);
    await expect(ownerCard.getByRole("button", { name: /^Storniraj/ })).toBeVisible();
    await button(page, "Prikaži iznose").click();
    await expect(ownerCard).toContainText("720,50 €");
    await expect(ownerCard).toContainText("Plaćeno 0,00 € · preostalo 720,50 €");
    await expect(ownerCard).toContainText("Neplaćeno");

    // "Poslovi na računu": closed on every row; open, the jobs with their prices, the
    // total and whose they are. Closed again, the figures are gone.
    await button(page, "Sakrij iznose").click();
    await expect(ownerCard).not.toContainText("€");
    await ownerCard.getByRole("button", { name: `Poslovi na računu račun ${number}` }).click();
    const jobsOf = ownerCard.getByRole("region", { name: `Poslovi na dokumentu ${number}` });
    await expect(jobsOf).toContainText(`Pacijent: ${PATIENT}`);
    await expect(jobsOf.getByRole("listitem")).toHaveCount(2);
    await expect(jobsOf.getByRole("listitem").nth(0)).toContainText(first.number);
    await expect(jobsOf.getByRole("listitem").nth(0)).toContainText("180,00 €");
    await expect(jobsOf.getByRole("listitem").nth(1)).toContainText(second.number);
    await expect(jobsOf.getByRole("listitem").nth(1)).toContainText("540,50 €");
    await expect(jobsOf).toContainText("Ukupno: 720,50 €");
    await expect(
      jobsOf.getByRole("link", { name: new RegExp(`^${first.number} `) }),
    ).toHaveAttribute("href", `/vlasnik/poslovi/${first.id}`);
    await ownerCard.getByRole("button", { name: `Sakrij poslove račun ${number}` }).click();
    await expect(ownerCard).not.toContainText("€");

    // On a phone nothing is wider than the screen.
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    // The accountant: the same invoice, with its amount, read only, nothing of payments.
    const accountant = await accountantWindow(browser);
    await accountant.goto("/racunovodstvo");
    await choice(accountant, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(accountant, "Traži").click();
    const card = invoiceCard(accountant, number);
    await expect(card).toBeVisible();
    await expect(card).toContainText("720,50 €");
    await expect(card).not.toContainText("Plaćeno");
    await expect(accountant.getByRole("link", { name: "Izradi račun" })).toHaveCount(0);
    await expect(accountant.getByRole("button", { name: /^Storniraj/ })).toHaveCount(0);
    const one = await download(
      accountant,
      card.getByRole("button", { name: `Preuzmi PDF račun ${number}` }),
    );
    expect(one.bytes.equals(saved.bytes)).toBe(true);

    // The month: one choice, one button, one file with the PDFs and a list for Excel.
    const month = thisMonth();
    await choice(accountant, "Mjesec izdavanja").selectOption(month);
    await expect(accountant).toHaveURL(new RegExp(`od=${month}-01`));
    await expect(invoiceCard(accountant, number)).toBeVisible();
    const bundle = await download(accountant, button(accountant, "Preuzmi sve s popisa"));
    expect(bundle.name).toBe(`racuni-${month}.zip`);
    expect(bundle.bytes.subarray(0, 2).toString()).toBe("PK");
    // Nothing in the archive is compressed, so names and contents can be read as they are.
    expect(bundle.bytes.includes(Buffer.from(`Racun-${number.replace("/", "-")}.pdf`))).toBe(true);
    expect(bundle.bytes.includes(Buffer.from("Popis računa.xlsx"))).toBe(true);
    expect(bundle.bytes.includes(saved.bytes)).toBe(true);
    await expect(statusWith(accountant, "Preuzet je 1 račun.")).toBeVisible();

    await page.context().close();
    await accountant.context().close();
  });

  // The owner's words of 2026-12-29: for one job the dentist wants an invoice (R1), which
  // the accountant sees; another is paid in cash without one, and the owner still makes a
  // document for it, for the owner alone, on which the cash is recorded.
  test("R1 or cash: the owner makes a record of a job paid in cash; the clinic always sees it, the accountant never", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const withInvoice = await doneJob(owner, testInfo, clinic, 180);
    const inCash = await doneJob(owner, testInfo, clinic, 120);
    // The owner has switched off showing this clinic its invoices.
    await owner.rpc("set_clinic_invoice_sharing", {
      p_clinic_id: clinic.clinicId,
      p_shared: false,
    });
    // Job 1: an invoice, as before.
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [withInvoice.id]);

    // Job 2: the same page, the other kind.
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/racuni/izradi");
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(page, "Prikaži poslove za račun").click();
    // The job that has its invoice is not offered again.
    await expect(
      page.getByRole("checkbox", { name: new RegExp(`^${inCash.number} `) }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: new RegExp(`^${withInvoice.number} `) }),
    ).toHaveCount(0);
    // It opens on the invoice; the other kind says who will see it.
    await expect(page.getByRole("radio", { name: "R1 račun" })).toBeChecked();
    await page.getByRole("radio", { name: "Gotovina" }).check();
    await expect(
      shown(page, /Vidite ga vi i ordinacija, a računovodstvo ga nikad ne vidi\./),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: new RegExp(`^${inCash.number} `) }).check();
    await button(page, "Izradi obračun").click();
    await expect(
      page.getByRole("status").filter({ hasText: /Obračun G-\d+\/\d{4} je izrađen\./ }),
    ).toBeVisible({ timeout: 60_000 });

    const rows = await owner
      .from("invoices")
      .select("id, number, kind, status, source, amount, storage_path, bucket")
      .eq("clinic_id", clinic.clinicId)
      .eq("kind", "cash");
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
    const record = rows.data?.[0];
    expect(record).toMatchObject({ status: "ready", source: "created", amount: 120 });
    const number = record?.number as string;
    expect(number).toMatch(/^G-\d+\/\d{4}$/);
    // The invoice kept the invoices' own numbers.
    expect(invoice.number).toMatch(/^\d+\/\d{4}$/);

    // Its PDF says that it is not an invoice, and carries no sentence about VAT.
    const saved = await download(page, button(page, "Preuzmi PDF"));
    expect(saved.name).toBe(`Obracun-${number.replace("/", "-")}.pdf`);
    const text = await pdfText(saved.bytes);
    for (const expected of [
      `Obračun br. ${number}`,
      "Ovo nije račun.",
      clinic.clinicName,
      inCash.number,
      "120,00",
    ]) {
      expect(text, expected).toContain(expected);
    }
    expect(text).not.toContain("Račun br.");
    expect(text).not.toContain(INVOICE_ISSUER.footer);
    expect(text).not.toContain(PATIENT);

    // The owner's list holds both, each named for what it is.
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const recordRow = recordCard(page, number);
    await expect(recordRow).toBeVisible();
    await expect(recordRow).toContainText("Gotovina");
    await expect(invoiceCard(page, invoice.number)).toContainText("R1");
    await expect(invoiceCard(page, invoice.number)).not.toContainText("Gotovina");
    // On a phone nothing is wider than the screen.
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    // The cash arrives: "Upiši uplatu" on the record opens the form of a payment with what
    // the record says. Nothing of money was on the page before the button was pressed.
    await expect(page.getByRole("main")).not.toContainText("120,00");
    await recordRow.getByRole("button", { name: `Upiši uplatu račun ${number}` }).click();
    const dialog = dialogNamed(page, `Uplata za ${number}`);
    await expect(field(dialog, "Iznos (€)")).toHaveValue("120,00");
    await expect(choice(dialog, "Način plaćanja")).toHaveValue("cash");
    await expect(field(dialog, "Broj računa")).toHaveValue(number);
    // Only the record's own job is offered, and it is ticked.
    await expect(
      dialog.getByRole("checkbox", { name: new RegExp(`^${inCash.number} `) }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("checkbox", { name: new RegExp(`^${withInvoice.number} `) }),
    ).toHaveCount(0);
    await button(dialog, "Spremi uplatu").click();
    await expect(statusWith(page, "Uplata je zabilježena.")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const paid = await owner
      .from("payments")
      .select("amount, method, invoice_number, payment_allocations(job_id, amount)")
      .eq("clinic_id", clinic.clinicId);
    expect(paid.error).toBeNull();
    expect(paid.data).toEqual([
      {
        amount: 120,
        method: "cash",
        invoice_number: number,
        payment_allocations: [{ job_id: inCash.id, amount: 120 }],
      },
    ]);
    // Every payment of the clinic is one press away, also from an invoice.
    await expect(
      recordRow.getByRole("link", { name: `Uplate ordinacije ${clinic.clinicName}` }),
    ).toHaveAttribute("href", `/vlasnik/ordinacije/${clinic.clinicId}/financije`);

    await button(page, "Prikaži iznose").click();
    await expect(recordRow).toContainText("Plaćeno 120,00 € · preostalo 0,00 €");
    await expect(invoiceCard(page, invoice.number)).toContainText(
      "Plaćeno 0,00 € · preostalo 180,00 €",
    );
    // Paid in full: the button says so and opens no form.
    await recordRow.getByRole("button", { name: `Upiši uplatu račun ${number}` }).click();
    await expect(statusWith(page, "Sve s ovog dokumenta je već plaćeno.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The invoice's form opens on the invoice: no way of payment chosen for the owner.
    await invoiceCard(page, invoice.number)
      .getByRole("button", { name: `Upiši uplatu račun ${invoice.number}` })
      .click();
    const forInvoice = dialogNamed(page, `Uplata za ${invoice.number}`);
    await expect(field(forInvoice, "Iznos (€)")).toHaveValue("180,00");
    await expect(choice(forInvoice, "Način plaćanja")).toHaveValue("");
    await button(forInvoice, "Odustani").click();

    // The accountant: the invoice, and nothing of the record, on screen or with a script.
    const accountant = await accountantWindow(browser);
    await accountant.goto("/racunovodstvo");
    await choice(accountant, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(accountant, "Traži").click();
    await expect(invoiceCard(accountant, invoice.number)).toBeVisible();
    await expect(accountant.getByRole("main")).not.toContainText("Obračun G-");
    await expect(accountant.getByRole("main")).not.toContainText(number);
    const books = await accountantApi();
    const seen = await books.from("invoices").select("number").eq("clinic_id", clinic.clinicId);
    expect(seen.data).toEqual([{ number: invoice.number }]);
    const bytes = await books.storage
      .from(record?.bucket as string)
      .download(record?.storage_path as string);
    expect(bytes.data, "the accountant downloads the record's PDF").toBeNull();
    expect(bytes.error).not.toBeNull();

    // The clinic always sees its record of cash, also while its invoices are not shown
    // to it: on the dentist's page, with its PDF, and nothing of the invoice.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await dentistPage.goto("/doktor/ordinacija");
    const documents = dentistPage.getByRole("region", { name: "Računi" });
    await expect(documents).toContainText(`Obračun ${number}`);
    await expect(documents).toContainText("Gotovina");
    await expect(documents).not.toContainText(`Račun ${invoice.number}`);
    // The clinic sees the amount and what has been paid of it (the owner's words of
    // 2026-12-29): the cash was collected, so the record is paid.
    await expect(documents).toContainText("Iznos 120,00 €");
    await expect(documents).toContainText("Plaćeno 120,00 € · preostalo 0,00 €");
    // And what it still owes, in total and job by job: the job of the invoice, which
    // nobody has paid. The paid job is not on that list.
    const debt = dentistPage.getByRole("region", { name: "Dugovanje prema laboratoriju" });
    await expect(debt).toContainText("Ukupno za platiti: 180,00 €");
    await expect(
      debt.getByRole("link", { name: new RegExp(`^${withInvoice.number} `) }),
    ).toBeVisible();
    await expect(debt).toContainText("Za platiti 180,00 €");
    await expect(debt).not.toContainText(inCash.number);
    const owed = await clinic.api.rpc("clinic_debt");
    expect(owed.error).toBeNull();
    expect(
      (owed.data as { job_id: string; outstanding: number }[]).map((row) => [
        row.job_id,
        row.outstanding,
      ]),
    ).toEqual([[withInvoice.id, 180]]);
    // Nothing of the payments themselves is the clinic's to read.
    expect((await clinic.api.from("payments").select("id")).data ?? []).toEqual([]);
    expect((await clinic.api.from("job_financials").select("job_id")).data ?? []).toEqual([]);
    // On a phone nothing is wider than the screen.
    const dentistWidth = await dentistPage.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(dentistWidth.page).toBeLessThanOrEqual(dentistWidth.screen);
    const theirs = await download(
      dentistPage,
      documents.getByRole("button", { name: `Preuzmi PDF račun ${number}` }),
    );
    expect(theirs.bytes.equals(saved.bytes)).toBe(true);
    const own = await clinic.api.rpc("clinic_invoices");
    expect(own.error).toBeNull();
    expect(
      (own.data as { number: string; kind: string }[]).map((row) => [row.number, row.kind]),
    ).toEqual([[number, "cash"]]);
    const refused = await clinic.api.rpc("clinic_invoice_file", { p_invoice_id: invoice.id });
    expect(refused.error?.message).toBe("invoice_not_found");
    expect((await clinic.api.from("invoices").select("id")).data ?? []).toEqual([]);
    await dentistPage.context().close();

    await page.context().close();
    await accountant.context().close();
  });

  test("an invoice is cancelled, never changed: it stays on both lists, its job keeps its price while invoiced and can be invoiced again", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 200);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id]);

    // While the job is on an invoice its price cannot change, and it is offered for no other.
    const locked = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: 250 });
    expect(locked.error?.message).toBe("job_invoiced");
    const offered = await owner.rpc("invoiceable_jobs", { p_clinic_id: clinic.clinicId });
    expect(offered.data).toEqual([]);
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

    // The job's card says which invoice it is on, inside the closed section.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    const finance = section(page, "Financije posla");
    await expect(finance).not.toContainText(invoice.number);
    await finance.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(finance.getByText(new RegExp(`^Račun ${invoice.number} · `))).toBeVisible();
    await expect(finance.getByRole("link", { name: "Izradi račun" })).toHaveCount(0);

    // "Storniraj" asks for a reason.
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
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

    // The job is free again: its card offers a new invoice, with the job ticked.
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await section(page, "Financije posla")
      .getByRole("button", { name: "Prikaži financije" })
      .click();
    await section(page, "Financije posla").getByRole("link", { name: "Izradi račun" }).click();
    await expect(heading(page, "Izradi račun")).toBeVisible();
    await expect(choice(page, "Ordinacija")).toHaveValue(clinic.clinicId);
    await button(page, "Prikaži poslove za račun").click();
    await expect(page.getByRole("checkbox", { name: new RegExp(`^${job.number} `) })).toBeChecked();
    await button(page, "Izradi račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      {
        timeout: 60_000,
      },
    );
    const invoices = await invoiceOf(owner, clinic.clinicId);
    expect(invoices).toHaveLength(2);
    // The cancelled number is not used again.
    expect(invoices[0]?.number).not.toBe(invoice.number);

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
    await expect(card.getByRole("button", { name: /^Preuzmi PDF/ })).toHaveCount(0);
    await card.getByRole("button", { name: `Dovrši račun ${invoice.number}` }).click();
    await expect(statusWith(page, "Račun je dovršen i sada je na popisu.")).toBeVisible({
      timeout: 60_000,
    });
    await expect(card).not.toContainText("PDF nije spremljen");

    expect(await accountantRows()).toBe(1);
    const saved = await download(
      page,
      card.getByRole("button", { name: `Preuzmi PDF račun ${invoice.number}` }),
    );
    const text = await pdfText(saved.bytes);
    expect(text).toContain(`Račun br. ${invoice.number}`);
    expect(text).toContain(job.number);
    expect(text).toContain("310,00");

    await page.context().close();
  });

  // The owner's words of 2026-12-29: an invoice is downloadable from the dentist's side,
  // and "Kreiraj narudžbenicu" makes the clinic's purchase order for it.
  test("a clinic sees its own invoices and makes a purchase order for one; never another clinic's, and not once the owner switches it off", async ({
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
    await dentistPage.goto("/doktor/ordinacija");
    const list = dentistPage.getByRole("region", { name: "Računi" });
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

    // "Kreiraj narudžbenicu": one press makes the order and saves its PDF.
    const year = new Date().getFullYear();
    await expect(list).not.toContainText("Narudžbenica");
    const order = await download(
      dentistPage,
      list.getByRole("button", { name: `Kreiraj narudžbenicu za račun ${invoice.number}` }),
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
    // From then on the invoice carries its order, which is downloaded again, the same.
    await expect(list).toContainText(`Narudžbenica N-1/${year}`);
    await expect(
      list.getByRole("button", { name: `Kreiraj narudžbenicu za račun ${invoice.number}` }),
    ).toHaveCount(0);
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
    const foreignMade = await other.api.rpc("create_clinic_order", { p_invoice_id: invoice.id });
    expect(foreignMade.error?.message).toBe("invoice_not_found");

    // The owner switches it off, on the clinic's page: gone from the dentist's page.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    const sharing = section(page, "Računi za ordinaciju");
    await expect(sharing).toContainText("Ordinacija vidi svoje račune.");
    await button(sharing, "Prestani prikazivati račune ordinaciji").click();
    await expect(statusWith(page, "Ordinacija više ne vidi račune.")).toBeVisible();
    await dentistPage.reload();
    await expect(heading(dentistPage, clinic.clinicName)).toBeVisible();
    await expect(dentistPage.getByRole("region", { name: "Računi" })).toHaveCount(0);
    expect((await clinic.api.rpc("clinic_invoices")).data).toEqual([]);
    const refused = await clinic.api.rpc("clinic_invoice_file", { p_invoice_id: invoice.id });
    expect(refused.error?.message).toBe("invoice_not_found");

    // And on again.
    await button(sharing, "Dopusti ordinaciji da vidi račune").click();
    await expect(statusWith(page, "Ordinacija sada vidi svoje račune.")).toBeVisible();
    await dentistPage.reload();
    await expect(dentistPage.getByRole("region", { name: "Računi" })).toContainText(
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
    await expect(shown(page, "OIB ima točno 11 znamenki. Provjerite ga.")).toBeVisible();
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

  test("nobody but the owner makes or cancels an invoice or reads its lines", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic, 60);
    const spare = await doneJob(owner, testInfo, clinic, 70);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [job.id]);
    const employee = await newEmployee(owner, testInfo, "Ena");

    const others: [string, SupabaseClient][] = [
      ["accountant", await accountantApi()],
      ["employee", employee.api],
      ["dentist", clinic.api],
    ];
    for (const [who, api] of others) {
      const made = await api.rpc("create_invoice", {
        p_clinic_id: clinic.clinicId,
        p_job_ids: [spare.id],
        p_request_key: crypto.randomUUID(),
      });
      expect(made.error, `${who}: create_invoice`).not.toBeNull();
      const cancelled = await api.rpc("void_invoice", {
        p_invoice_id: invoice.id,
        p_reason: "Ne smije.",
      });
      expect(cancelled.error, `${who}: void_invoice`).not.toBeNull();
      const settings = await api.rpc("set_invoice_settings", {
        p_issuer_name: "Netko drugi",
        p_issuer_address: "Negdje",
        p_issuer_oib: INVOICE_ISSUER.oib,
      });
      expect(settings.error, `${who}: set_invoice_settings`).not.toBeNull();
      for (const table of ["invoice_items", "invoice_settings"] as const) {
        const rows = await api.from(table).select("*");
        expect(rows.data ?? [], `${who}: ${table}`).toEqual([]);
      }
      const document = await api.rpc("invoice_document", { p_invoice_id: invoice.id });
      expect(document.error, `${who}: invoice_document`).not.toBeNull();
      const offered = await api.rpc("invoiceable_jobs", { p_clinic_id: clinic.clinicId });
      expect(offered.error, `${who}: invoiceable_jobs`).not.toBeNull();
    }
    // Nothing was made or cancelled by any of them.
    const invoices = await invoiceOf(owner, clinic.clinicId);
    expect(invoices).toHaveLength(1);
    const state = await owner.from("invoices").select("voided_at").eq("id", invoice.id).single();
    expect(state.data?.voided_at).toBeNull();
    const kept = await owner.from("invoice_settings").select("issuer_name").single();
    expect(kept.data?.issuer_name).toBe(INVOICE_ISSUER.name);

    // The accountant has no page for making an invoice.
    const accountant = await accountantWindow(browser);
    await accountant.goto("/vlasnik/racuni/izradi");
    await expect(accountant).toHaveURL(/\/racunovodstvo$/);
    await accountant.context().close();
  });
});
