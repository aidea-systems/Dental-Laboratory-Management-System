import { expect, test, type Browser, type Page } from "@playwright/test";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD } from "./support/env";
import { newClinicWithDentist, newEmployee, newInvoice, ownerApi } from "./support/jobs";
import {
  button,
  choice,
  choose,
  dialogNamed,
  download,
  field,
  heading,
  invented,
  NO_SCREEN,
  ownerWindow,
  shown,
  statusWith,
} from "./support/screen";

// Phase 9, D27: "the owner uploads an existing invoice PDF with basic data; the accountant
// can list, filter and download" (SRS 2.4).
//
// The list of invoices is shared by every test, and the accountant is the shared demo
// account (read here, never changed or signed out). Each test makes its own clinic and its
// own invoice numbers and looks for those. Every PDF is invented bytes.

const accountantApi = () => apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);

async function accountantWindow(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile("accountant") });
  return context.newPage();
}

/** The card of an invoice on a list. */
const invoiceCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Račun ${number}`, exact: true }) });

/** Looks for an invoice by its number, as a person would. */
async function searchInvoices(page: Page, number: string) {
  await page.getByRole("searchbox", { name: "Broj računa" }).fill(number);
  await button(page, "Traži").click();
  await expect(page).toHaveURL(/[?&]broj=/);
}

const invoiceNumber = (prefix: string, project: string) =>
  `${prefix}-${project.slice(0, 1)}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.toUpperCase();

test.describe("invoices for the accountant (D27)", () => {
  test("the owner uploads an invoice with its data; the accountant finds it, filters and downloads the PDF", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const number = invoiceNumber("R", testInfo.project.name);
    const pdf = invented(`racun ${number}.pdf`, 4096, "application/pdf");

    // The owner: "Učitaj račun".
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto("/vlasnik/racuni");
    await ownerPage.getByRole("link", { name: "Učitaj račun" }).first().click();
    await expect(heading(ownerPage, "Učitaj račun")).toBeVisible();

    await choice(ownerPage, "Ordinacija").selectOption({ label: clinic.clinicName });
    await field(ownerPage, "Broj računa").fill(number);
    await field(ownerPage, "Ukupan iznos (€)").fill("1250,40");
    await field(ownerPage, "Napomena (neobavezno)").fill("Krunice, prosinac");
    await choose(ownerPage, button(ownerPage, "Odaberi PDF"), [pdf]);
    await expect(shown(ownerPage, pdf.name, false)).toBeVisible();
    await button(ownerPage, "Učitaj račun").click();

    await expect(statusWith(ownerPage, "Račun je učitan.")).toBeVisible();
    await expect(ownerPage).toHaveURL(/\/vlasnik\/racuni$/);

    // On the owner's list: the invoice, without its amount until the owner asks for it
    // (BUILD_PHASES 3.4).
    await searchInvoices(ownerPage, number);
    const ownerCard = invoiceCard(ownerPage, number);
    await expect(ownerCard).toBeVisible();
    await expect(ownerCard).toContainText(clinic.clinicName);
    await expect(ownerCard).toContainText("Krunice, prosinac");
    await expect(ownerCard).not.toContainText("1.250,40");
    await button(ownerPage, "Prikaži iznose").click();
    await expect(ownerCard).toContainText("1.250,40 €");
    await button(ownerPage, "Sakrij iznose").click();
    await expect(ownerCard).not.toContainText("1.250,40");

    // The accountant: the invoice is on the list, with its amount.
    const accountantPage = await accountantWindow(browser);
    await accountantPage.goto("/racunovodstvo");
    await expect(heading(accountantPage, "Računi")).toBeVisible();
    await searchInvoices(accountantPage, number);
    const card = invoiceCard(accountantPage, number);
    await expect(card).toBeVisible();
    await expect(card).toContainText(clinic.clinicName);
    await expect(card).toContainText("1.250,40 €");
    await expect(card).toContainText(pdf.name);
    // Read only: nothing to upload or to correct.
    await expect(accountantPage.getByRole("link", { name: "Učitaj račun" })).toHaveCount(0);
    await expect(accountantPage.getByRole("button", { name: /Ispravi podatke/ })).toHaveCount(0);
    await expect(button(accountantPage, "Prikaži iznose")).toHaveCount(0);

    // The PDF comes back byte for byte, under its own name.
    const saved = await download(
      accountantPage,
      card.getByRole("button", { name: `Preuzmi PDF račun ${number}` }),
    );
    expect(saved.name).toBe(pdf.name);
    expect(saved.bytes.equals(pdf.buffer)).toBe(true);

    // The filter by clinic keeps it; a date of issue after today leaves nothing.
    await accountantPage.goto("/racunovodstvo");
    await choice(accountantPage, "Ordinacija").selectOption({ label: clinic.clinicName });
    await button(accountantPage, "Traži").click();
    await expect(accountantPage).toHaveURL(new RegExp(`ordinacija=${clinic.clinicId}`));
    await expect(invoiceCard(accountantPage, number)).toBeVisible();
    await expect(shown(accountantPage, "1 račun")).toBeVisible();

    await field(accountantPage, "Izdan od").fill("01.01.2100.");
    await button(accountantPage, "Traži").click();
    await expect(shown(accountantPage, "Nema računa koji odgovaraju pretrazi.")).toBeVisible();
    await accountantPage.getByRole("link", { name: "Očisti pretragu" }).click();
    await expect(accountantPage).toHaveURL(/\/racunovodstvo$/);

    // On a phone nothing is wider than the screen.
    const width = await accountantPage.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    await ownerPage.context().close();
    await accountantPage.context().close();
  });

  test("the form says what is missing, refuses a file that is not a PDF and a number that is taken, and keeps what was typed", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const taken = await newInvoice(owner, testInfo, clinic.clinicId);

    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/racuni/novi");

    // Nothing filled in.
    await button(page, "Učitaj račun").click();
    await expect(shown(page, "Odaberite PDF računa pa pokušajte ponovno.")).toBeVisible();

    // A photograph is not an invoice.
    await choose(page, button(page, "Odaberi PDF"), [invented("racun.jpg", 2048, "image/jpeg")]);
    await expect(shown(page, "Račun mora biti PDF datoteka. Odaberite PDF.")).toBeVisible();

    const pdf = invented("racun.pdf", 2048, "application/pdf");
    await choose(page, button(page, "Odaberi PDF"), [pdf]);
    await button(page, "Učitaj račun").click();
    await expect(shown(page, "Odaberite ordinaciju.")).toBeVisible();
    await expect(shown(page, "Ovo polje je obavezno.").first()).toBeVisible();

    // A number that is already there, an amount typed ambiguously, a due date before the
    // date of issue: each said beside its field.
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await field(page, "Broj računa").fill(taken.number.toLowerCase());
    await field(page, "Ukupan iznos (€)").fill("1.500");
    await field(page, "Datum dospijeća (neobavezno)").fill("01.01.2020.");
    await button(page, "Učitaj račun").click();
    await expect(shown(page, /Nije jasno što znači točka u ovom broju/)).toBeVisible();
    await expect(field(page, "Ukupan iznos (€)")).toHaveValue("1.500");

    await field(page, "Ukupan iznos (€)").fill("80");
    await button(page, "Učitaj račun").click();
    await expect(shown(page, "Datum dospijeća ne može biti prije datuma izdavanja.")).toBeVisible();
    await field(page, "Datum dospijeća (neobavezno)").fill("");
    await button(page, "Učitaj račun").click();
    await expect(shown(page, "Račun s tim brojem već je učitan. Provjerite broj.")).toBeVisible();
    // What was typed and chosen is still there.
    await expect(field(page, "Broj računa")).toHaveValue(taken.number.toLowerCase());
    await expect(choice(page, "Ordinacija")).toHaveValue(clinic.clinicId);
    await expect(shown(page, "racun.pdf", false)).toBeVisible();

    // Nothing was listed by the tries that failed.
    const rows = await owner.from("invoices").select("id, status").ilike("number", taken.number);
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([{ id: taken.id, status: "ready" }]);

    // With a number of its own it goes through.
    const number = invoiceNumber("N", testInfo.project.name);
    await field(page, "Broj računa").fill(number);
    await button(page, "Učitaj račun").click();
    await expect(statusWith(page, "Račun je učitan.")).toBeVisible();
    await expect(page).toHaveURL(/\/vlasnik\/racuni$/);

    // The form is empty the next time.
    await page.getByRole("link", { name: "Učitaj račun" }).first().click();
    await expect(field(page, "Broj računa")).toHaveValue("");
    await expect(shown(page, "racun.pdf", false)).toHaveCount(0);
    await page.context().close();
  });

  test("the owner corrects the data of an invoice; the PDF stays, and the accountant sees the correction", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const invoice = await newInvoice(owner, testInfo, clinic.clinicId, { amount: "100.00" });

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?broj=${encodeURIComponent(invoice.number)}`);
    const card = invoiceCard(page, invoice.number);
    await button(page, "Prikaži iznose").click();
    await expect(card).toContainText("100,00 €");

    await card.getByRole("button", { name: `Ispravi podatke račun ${invoice.number}` }).click();
    const dialog = dialogNamed(page, `Račun ${invoice.number}: ispravak podataka`);
    await expect(field(dialog, "Ukupan iznos (€)")).toHaveValue("100,00");
    await field(dialog, "Ukupan iznos (€)").fill("abc");
    await button(dialog, "Spremi").click();
    await expect(dialog.getByText("Ovo nije ispravan broj. Upišite ga ovako: 2,5.")).toBeVisible();
    await field(dialog, "Ukupan iznos (€)").fill("112,75");
    await field(dialog, "Napomena (neobavezno)").fill("Ispravljen iznos");
    await button(dialog, "Spremi").click();
    await expect(statusWith(page, "Podaci računa su ispravljeni.")).toBeVisible();

    // The amounts are closed again after a correction, and show the new one when opened.
    await expect(card).not.toContainText("100,00");
    await button(page, "Prikaži iznose").click();
    await expect(card).toContainText("112,75 €");
    await expect(card).toContainText("Ispravljen iznos");

    // The accountant reads the corrected data and the same PDF.
    const accountant = await accountantApi();
    const read = await accountant
      .from("invoices")
      .select("amount, note, storage_path, original_name")
      .eq("id", invoice.id)
      .single();
    expect(read.error).toBeNull();
    expect(Number(read.data?.amount)).toBe(112.75);
    expect(read.data?.note).toBe("Ispravljen iznos");
    expect(read.data?.original_name).toBe(invoice.fileName);
    const file = await accountant.storage
      .from("documents")
      .download(read.data?.storage_path as string);
    expect(file.error).toBeNull();
    expect(Buffer.from(await (file.data as Blob).arrayBuffer()).equals(invoice.bytes)).toBe(true);

    // The correction is in the audit log, with who made it.
    const logged = await owner
      .from("audit_log")
      .select("action")
      .eq("entity_type", "invoices")
      .eq("entity_id", invoice.id);
    expect(logged.error).toBeNull();
    expect(logged.data?.map((row) => row.action)).toContain("invoice.corrected");
    await page.context().close();
  });

  test("the accountant reads invoices and cannot change one; an employee and another clinic's dentist get none; the clinic's own dentist gets the PDF and not the table", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const elsewhere = await newClinicWithDentist(owner, testInfo);
    const invoice = await newInvoice(owner, testInfo, clinic.clinicId);
    const employee = await newEmployee(owner, testInfo, "Ana");
    const accountant = await accountantApi();
    const path = (await owner.from("invoices").select("storage_path").eq("id", invoice.id).single())
      .data?.storage_path as string;
    expect(path).toBe(`invoices/${invoice.id}`);

    // The accountant: reads, and every write is refused or changes nothing.
    const seen = await accountant.from("invoices").select("number").eq("id", invoice.id);
    expect(seen.data).toEqual([{ number: invoice.number }]);
    const changed = await accountant
      .from("invoices")
      .update({ amount: 1 })
      .eq("id", invoice.id)
      .select("id");
    expect(changed.data ?? []).toEqual([]);
    const removed = await accountant.from("invoices").delete().eq("id", invoice.id).select("id");
    expect(removed.data ?? []).toEqual([]);
    for (const call of [
      accountant.rpc("update_invoice", {
        p_invoice_id: invoice.id,
        p_number: invoice.number,
        p_issue_date: "2026-01-01",
        p_amount: "1",
      }),
      accountant.rpc("cancel_invoice", { p_invoice_id: invoice.id }),
      accountant.rpc("start_invoice", {
        p_clinic_id: clinic.clinicId,
        p_number: "R-TUDI",
        p_issue_date: "2026-01-01",
        p_amount: "1",
        p_original_name: "racun.pdf",
        p_size_bytes: 10,
      }),
    ]) {
      expect((await call).error?.code).toBe("42501");
    }
    // The stored PDF can be neither replaced nor removed.
    const replaced = await accountant.storage
      .from("documents")
      .upload(path, Buffer.from("drugo"), { upsert: true, contentType: "application/pdf" });
    expect(replaced.error).not.toBeNull();
    await accountant.storage.from("documents").remove([path]);
    const still = await owner.storage.from("documents").download(path);
    expect(still.error).toBeNull();
    expect(Buffer.from(await (still.data as Blob).arrayBuffer()).equals(invoice.bytes)).toBe(true);
    const unchanged = await owner.from("invoices").select("amount").eq("id", invoice.id).single();
    expect(Number(unchanged.data?.amount)).toBe(Number(invoice.amount));

    // Nothing else of the laboratory, and not the owner's documents in the same bucket.
    for (const table of [
      "jobs",
      "job_patient_data",
      "job_files",
      "clinics",
      "dentists",
      "materials",
      "lot_costs",
      "material_purchases",
      "purchase_documents",
      "audit_log",
    ] as const) {
      const rows = await accountant.from(table).select("*").limit(1);
      expect(rows.data ?? [], `accountant reads ${table}`).toEqual([]);
    }

    // The clinic's own dentist: the PDF (a clinic is shown its invoices unless the owner
    // switches that off, 2026-12-29), and still nothing of the table, which holds the
    // laboratory's notes.
    expect(
      (await clinic.api.from("invoices").select("id").eq("id", invoice.id)).data ?? [],
    ).toEqual([]);
    expect((await clinic.api.storage.from("documents").download(path)).error).toBeNull();
    await owner.rpc("set_clinic_invoice_sharing", {
      p_clinic_id: clinic.clinicId,
      p_shared: false,
    });
    expect(
      (await clinic.api.storage.from("documents").createSignedUrl(path, 60)).error,
      "switched off, the clinic gets no link",
    ).not.toBeNull();

    // An employee and another clinic's dentist: no invoice, no PDF, no link to it.
    for (const [who, api] of [
      ["employee", employee.api],
      ["dentist", elsewhere.api],
    ] as const) {
      const rows = await api.from("invoices").select("id").eq("id", invoice.id);
      expect(rows.data ?? [], `${who} reads the invoice`).toEqual([]);
      const clinics = await api.rpc("invoice_clinics");
      expect(clinics.data ?? [], `${who} reads the clinics of invoices`).toEqual([]);
      expect((await api.storage.from("documents").download(path)).error, who).not.toBeNull();
      expect(
        (await api.storage.from("documents").createSignedUrl(path, 60)).error,
        who,
      ).not.toBeNull();
    }
  });

  test("an invoice whose PDF has not arrived is listed for nobody but its uploader's clean-up", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const number = invoiceNumber("P", testInfo.project.name);

    const started = await owner
      .rpc("start_invoice", {
        p_clinic_id: clinic.clinicId,
        p_number: number,
        p_issue_date: "2026-01-01",
        p_amount: "10",
        p_original_name: "racun.pdf",
        p_size_bytes: 10,
      })
      .single<{ invoice_id: string; object_path: string }>();
    expect(started.error).toBeNull();
    const id = started.data?.invoice_id as string;

    const accountant = await accountantApi();
    expect((await accountant.from("invoices").select("id").eq("id", id)).data).toEqual([]);
    expect(
      (await accountant.storage.from("documents").createSignedUrl(`invoices/${id}`, 60)).error,
    ).not.toBeNull();
    // Confirming without the bytes is refused; giving up removes it.
    expect((await owner.rpc("finish_invoice", { p_invoice_id: id })).error?.message).toBe(
      "upload_incomplete",
    );
    expect((await owner.rpc("cancel_invoice", { p_invoice_id: id })).error).toBeNull();
    expect((await owner.from("invoices").select("id").eq("id", id)).data).toEqual([]);
  });
});
