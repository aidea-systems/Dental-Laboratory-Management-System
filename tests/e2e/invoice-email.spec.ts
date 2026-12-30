import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  supabaseUrl,
  uniqueEmail,
  usesLiteStack,
} from "./support/env";
import {
  finishJob,
  INVOICE_ISSUER,
  invoiceSettings,
  newClinicJob,
  newClinicWithDentist,
  newInvoice,
  newMadeInvoice,
  ownerApi,
  TEST_PATIENT,
  type OwnDentist,
} from "./support/jobs";
import { alertWith, button, dialogNamed, field, ownerWindow, statusWith } from "./support/screen";

// Invoices by e-mail (the owner, 2026-12-30): "in owner-finances-racuni you need to add
// button that lets them select invoices and then pdf of those invoices is sent to email
// address of their choosing." R1 invoices only, the PDFs as attachments of one message, a
// fixed text with the owner's note, saved addresses for a quick fill, and beside each
// invoice where it was sent, "so that owner doesnt select duplicates".
//
// Nothing is sent to anybody here: the local stack stands in for the e-mail service and
// keeps what it is handed (`/__lite/sent-emails`). Every address is invented and ends in
// `@lab.test`. The owner's list of saved addresses is shared by every test: each test
// saves an address of its own and looks only at that one.

test.skip(!usesLiteStack, "Needs the local stack's stand-in for the e-mail service");

interface KeptEmail {
  from: string;
  to: string[];
  subject: string;
  text: string;
  attachments: { filename: string; bytes: number; pdf: boolean }[];
}

/** What the stand-in was handed for this address. */
async function emailsTo(address: string): Promise<KeptEmail[]> {
  const response = await fetch(`${supabaseUrl}/__lite/sent-emails`);
  expect(response.status, "the local stack's list of e-mails").toBe(200);
  return ((await response.json()) as KeptEmail[]).filter((mail) => mail.to.includes(address));
}

const invoiceCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Račun ${number}`, exact: true }) });

const tick = (page: Page, number: string) =>
  page.getByRole("checkbox", { name: `Odaberi za slanje e-poštom račun ${number}`, exact: true });

/** "Racun-12-2027.pdf": the name an invoice's PDF has as an attachment. */
const attachmentName = (number: string) => `Racun-${number.replace(/[^0-9A-Za-z]+/g, "-")}.pdf`;

/** A finished, priced job of the clinic: what an invoice is made from. */
async function doneJob(
  owner: SupabaseClient,
  testInfo: Parameters<typeof newClinicJob>[1],
  clinic: OwnDentist,
) {
  const job = await newClinicJob(owner, testInfo, clinic, {
    stageNames: ["Izrada"],
    patientName: TEST_PATIENT,
  });
  await finishJob(owner, job);
  const set = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: 120 });
  expect(set.error, "set_job_price").toBeNull();
  return job;
}

test.describe("invoices by e-mail", () => {
  test("the owner selects invoices, sends their PDFs to an address, and sees where each one went", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const first = await newMadeInvoice(owner, clinic.clinicId, [
      (await doneJob(owner, testInfo, clinic)).id,
    ]);
    const uploaded = await newInvoice(owner, testInfo, clinic.clinicId);
    // Made, but its PDF never arrived: there is nothing to attach.
    const unfinished = await newMadeInvoice(
      owner,
      clinic.clinicId,
      [(await doneJob(owner, testInfo, clinic)).id],
      { withPdf: false },
    );
    const address = uniqueEmail("knjigovodstvo", testInfo);
    const second = uniqueEmail("ured", testInfo);

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    await expect(invoiceCard(page, first.number)).toBeVisible();
    await expect(page.getByText("Za slanje e-poštom označite račune na popisu.")).toBeVisible();
    // Only an invoice with its PDF can be chosen.
    await expect(tick(page, unfinished.number)).toHaveCount(0);
    await expect(invoiceCard(page, first.number)).not.toContainText("Poslano");

    await tick(page, first.number).check();
    await expect(button(page, "Pošalji 1 račun e-poštom")).toBeVisible();
    await tick(page, uploaded.number).check();
    await button(page, "Pošalji 2 računa e-poštom").click();

    const dialog = dialogNamed(page, "Slanje računa e-poštom");
    await expect(dialog).toContainText(`Račun ${first.number}`);
    await expect(dialog).toContainText(`Račun ${uploaded.number}`);
    await expect(dialog).not.toContainText("Već poslano");

    // An address is typed by the owner; one that is no address is refused under the field.
    await field(dialog, "E-pošta primatelja").fill("nije adresa");
    await button(dialog, "Pošalji").click();
    await expect(
      dialog.getByText("Upišite ispravnu e-poštu, na primjer ime@primjer.hr."),
    ).toBeVisible();
    expect(await emailsTo(address)).toEqual([]);

    // "Spremi adresu" keeps the typed address for the next time; an address that is none
    // is not kept.
    await button(dialog, "Spremi adresu").click();
    await expect(
      dialog.getByText("Upišite ispravnu e-poštu, na primjer ime@primjer.hr."),
    ).toBeVisible();
    await field(dialog, "E-pošta primatelja").fill(address);
    await button(dialog, "Spremi adresu").click();
    await expect(
      dialog.getByRole("status").filter({ hasText: "Adresa je spremljena." }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: `Upiši adresu ${address}`, exact: true }),
    ).toBeVisible();
    await expect(button(dialog, "Spremi adresu")).toHaveCount(0);
    await field(dialog, "Napomena u poruci (neobavezno)").fill("Izmišljena napomena uz račune.");
    await button(dialog, "Pošalji").click();
    await expect(statusWith(page, `Poslana su 2 računa na ${address}.`)).toBeVisible();
    await expect(dialog).toBeHidden();

    // One message, two PDFs, the fixed text, the note and the laboratory's name.
    const mails = await emailsTo(address);
    expect(mails).toHaveLength(1);
    const [mail] = mails as [KeptEmail];
    expect(mail.from).toContain("racuni@lab.test");
    expect(mail.to).toEqual([address]);
    const order = [first.number, uploaded.number].sort(
      (a, b) => mail.subject.indexOf(a) - mail.subject.indexOf(b),
    );
    expect(mail.subject).toBe(`Računi: ${order.join(", ")}`);
    expect(mail.text).toContain("Poštovani,");
    expect(mail.text).toContain(`u privitku vam šaljemo račune: ${order.join(", ")}.`);
    expect(mail.text).toContain("Izmišljena napomena uz račune.");
    expect(mail.text).toContain(INVOICE_ISSUER.name);
    // Nothing of a patient, a job or an amount is in the message itself.
    expect(mail.text).not.toContain(TEST_PATIENT);
    expect(mail.text).not.toContain("120");
    expect(mail.attachments.map((file) => file.filename).sort()).toEqual(
      [attachmentName(first.number), attachmentName(uploaded.number)].sort(),
    );
    expect(mail.attachments.every((file) => file.pdf && file.bytes > 0)).toBe(true);

    // The record: one message that was sent, with both invoices.
    const record = await owner
      .from("invoice_emails")
      .select("status, recipient, note, finished_at, invoice_email_items(invoice_id)")
      .eq("recipient", address);
    expect(record.error).toBeNull();
    expect(record.data).toHaveLength(1);
    expect(record.data?.[0]?.status).toBe("sent");
    expect(record.data?.[0]?.finished_at).not.toBeNull();
    expect(record.data?.[0]?.invoice_email_items.map((item) => item.invoice_id).sort()).toEqual(
      [first.id, uploaded.id].sort(),
    );

    // The list says where each one went, and the choice is gone.
    const sentTo = new RegExp(
      `Poslano \\d{2}\\.\\d{2}\\.\\d{4}\\. na ${address.replace(/\./g, "\\.")}`,
    );
    await expect(invoiceCard(page, first.number)).toContainText(sentTo);
    await expect(invoiceCard(page, uploaded.number)).toContainText(sentTo);
    await expect(tick(page, first.number)).not.toBeChecked();
    await expect(page.getByText("Za slanje e-poštom označite račune na popisu.")).toBeVisible();

    // A second time: the form warns, and the saved address is one press away.
    await tick(page, first.number).check();
    await button(page, "Pošalji 1 račun e-poštom").click();
    await expect(dialog).toContainText(`Već poslano: ${first.number}.`);
    await expect(field(dialog, "E-pošta primatelja")).toHaveValue("");
    await dialog.getByRole("button", { name: `Upiši adresu ${address}`, exact: true }).click();
    await expect(field(dialog, "E-pošta primatelja")).toHaveValue(address);
    // It is saved already: nothing offers to save it.
    await expect(button(dialog, "Spremi adresu")).toHaveCount(0);

    // The service refuses a message: the owner is told so inside the form, nothing is
    // marked as sent, and the next press is a new message that goes through.
    await field(dialog, "E-pošta primatelja").fill("odbijeno@lab.test");
    await button(dialog, "Pošalji").click();
    await expect(alertWith(dialog, "Servis za e-poštu nije prihvatio poruku.")).toBeVisible();
    await field(dialog, "E-pošta primatelja").fill(second);
    await button(dialog, "Pošalji").click();
    await expect(statusWith(page, `Poslan je 1 račun na ${second}.`)).toBeVisible();
    expect(await emailsTo(second)).toHaveLength(1);
    expect((await emailsTo(second))[0]?.subject).toBe(`Račun ${first.number}`);
    expect((await emailsTo(second))[0]?.text).toContain(
      `u privitku vam šaljemo račun ${first.number}.`,
    );
    await expect(invoiceCard(page, first.number)).toContainText(
      new RegExp(`na ${second.replace(/\./g, "\\.")} i još 1 put`),
    );
    // The refused one is in the record as failed, and counts nowhere as sent.
    const refused = await owner
      .from("invoice_emails")
      .select("status, failure, invoice_email_items!inner(invoice_id)")
      .eq("recipient", "odbijeno@lab.test")
      .eq("invoice_email_items.invoice_id", first.id);
    expect(refused.data).toHaveLength(1);
    expect(refused.data?.[0]?.status).toBe("failed");
    expect(refused.data?.[0]?.failure).toBe("refused");

    // "Ukloni" takes a saved address off the list; what was sent to it stays.
    await tick(page, uploaded.number).check();
    await button(page, "Pošalji 1 račun e-poštom").click();
    await dialog.getByRole("button", { name: `Ukloni adresu ${address}`, exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: `Upiši adresu ${address}`, exact: true }),
    ).toHaveCount(0);
    const saved = await owner.from("invoice_email_addresses").select("id").eq("email", address);
    expect(saved.data).toEqual([]);
    await button(dialog, "Odustani").click();
    await expect(invoiceCard(page, uploaded.number)).toContainText(sentTo);
  });

  test("the accountant sees nothing of it, on screen or with a script", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "One look is enough");
    test.setTimeout(180_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const invoice = await newInvoice(owner, testInfo, clinic.clinicId);
    const address = uniqueEmail("primatelj", testInfo);
    const started = await owner
      .rpc("start_invoice_email", {
        p_request_key: crypto.randomUUID(),
        p_recipient: address,
        p_invoice_ids: [invoice.id],
      })
      .single<{ id: string }>();
    expect(started.error, "start_invoice_email").toBeNull();
    const finished = await owner.rpc("finish_invoice_email", { p_email_id: started.data?.id });
    expect(finished.error, "finish_invoice_email").toBeNull();

    const context = await browser.newContext({ storageState: authFile("accountant") });
    const page = await context.newPage();
    await page.goto(`/racunovodstvo?ordinacija=${clinic.clinicId}`);
    await expect(invoiceCard(page, invoice.number)).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("Odaberi za slanje");
    await expect(page.getByRole("main")).not.toContainText("Poslano");
    await expect(page.getByRole("main")).not.toContainText(address);

    const accountant = await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);
    for (const table of ["invoice_emails", "invoice_email_items", "invoice_email_addresses"]) {
      const read = await accountant.from(table).select("*");
      expect(read.data ?? [], `the accountant reading ${table}`).toEqual([]);
    }
    const history = await accountant.rpc("invoice_email_history", {
      p_invoice_ids: [invoice.id],
    });
    expect(history.error, "the accountant asking where an invoice went").not.toBeNull();
    const sending = await accountant.rpc("start_invoice_email", {
      p_request_key: crypto.randomUUID(),
      p_recipient: address,
      p_invoice_ids: [invoice.id],
    });
    expect(sending.error, "the accountant sending an invoice").not.toBeNull();
    const dentist = await clinic.api.from("invoice_emails").select("*");
    expect(dentist.data ?? [], "a dentist reading the sent e-mails").toEqual([]);
    await context.close();
  });
});
