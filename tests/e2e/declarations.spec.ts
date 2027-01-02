import { expect, test, type Browser, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  completeStage,
  INVOICE_ISSUER,
  invoiceSettings,
  newClinicJob,
  newClinicWithDentist,
  newInvoice,
  newLaboratory,
  newMadeInvoice,
  newMaterial,
  ownerApi,
  signInLaboratoryOwner,
  type ClinicJob,
  type OwnDentist,
} from "./support/jobs";
import { button, dialogNamed, download, field, freshWindow, ownerWindow } from "./support/screen";

// The declaration of a product made to order (the owner, 2027-01-02): "Preuzmi izjavu"
// beside an invoice made from jobs, on the owner's "Računi". The sheet is the
// laboratory's own form filled in: its number, the clinic that ordered, the number of the
// clinic's purchase order (the patient's name while there is none), the laboratory, a
// row per job with its kind of work and the materials used with their LOT, "DA" marked
// on each, and the patient at the bottom.
//
// The number that is offered is one for the whole laboratory, shared by every test: the
// test of the numbers works in a laboratory of its own. Every name is invented.

const invoiceCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Račun ${number}`, exact: true }) });

const declarationButton = (page: Page, number: string) =>
  invoiceCard(page, number).getByRole("button", { name: `Preuzmi izjavu uz račun ${number}` });

/** The pieces of text of a PDF, as they were drawn. */
async function pdfWords(bytes: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true })
    .promise;
  const words: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    for (const item of content.items) if ("str" in item && item.str.trim()) words.push(item.str);
  }
  return words;
}

/** Text without its spaces: a long name is drawn on several lines of a narrow cell. */
const squash = (text: string) => text.replace(/\s+/g, "");

/** How often a value is on a sheet, whether it was drawn on one line or on two. */
const timesIn = (squashed: string, value: string) => squashed.split(squash(value)).length - 1;

/** Opens the number's dialog of an invoice and saves the declaration with it. */
async function saveDeclaration(page: Page, invoiceNumber: string, number?: string) {
  await declarationButton(page, invoiceNumber).click();
  const dialog = dialogNamed(page, `Izjava uz račun ${invoiceNumber}`);
  await expect(dialog).toBeVisible();
  const offered = await field(dialog, "Redni broj izjave").inputValue();
  if (number !== undefined) await field(dialog, "Redni broj izjave").fill(number);
  const saved = await download(page, button(dialog, "Preuzmi izjavu"));
  await expect(dialog).toHaveCount(0);
  return { offered, name: saved.name, words: await pdfWords(saved.bytes) };
}

/** A finished job with a price; with `lotId`, one unit of that LOT was used on it. */
async function doneJob(
  owner: SupabaseClient,
  testInfo: Parameters<typeof newClinicJob>[1],
  clinic: OwnDentist,
  patientName: string,
  lotId?: string,
): Promise<ClinicJob> {
  const job = await newClinicJob(owner, testInfo, clinic, { stageNames: ["Izrada"], patientName });
  if (lotId) {
    const completed = await owner.rpc("complete_stage", {
      p_stage_id: job.stageIds[0] as string,
      p_note: "Gotovo.",
      p_request_id: crypto.randomUUID(),
      p_materials: [{ lot_id: lotId, quantity: "1" }],
    });
    expect(completed.error, "complete_stage with a material").toBeNull();
  } else {
    await completeStage(owner, job.stageIds[0] as string);
  }
  const set = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: 120 });
  expect(set.error, "set_job_price").toBeNull();
  return job;
}

async function accountantWindow(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile("accountant") });
  return context.newPage();
}

test.describe("the declaration that goes with an invoice", () => {
  test("'Preuzmi izjavu' fills the laboratory's form from the invoice, its jobs and their materials", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const material = await newMaterial(owner, testInfo);
    const patient = uniqueName("Šćepić Đurđa", testInfo);
    // Two jobs of one patient on one invoice: material was used on the first alone.
    const crown = await doneJob(owner, testInfo, clinic, patient, material.lotId);
    const bridge = await doneJob(owner, testInfo, clinic, patient);
    const invoice = await newMadeInvoice(owner, clinic.clinicId, [crown.id, bridge.id]);
    const lines = await owner
      .from("invoice_items")
      .select("description")
      .eq("invoice_id", invoice.id)
      .order("position");
    const products = (lines.data ?? []).map((line) => line.description as string);
    expect(products).toHaveLength(2);

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    // The invoice's own button was "Preuzmi PDF".
    await expect(
      invoiceCard(page, invoice.number).getByRole("button", {
        name: `Preuzmi račun ${invoice.number}`,
      }),
    ).toBeVisible();

    // A number of the test's own: the one offered belongs to the whole laboratory.
    const number = String(100_000 + Math.floor(Math.random() * 700_000));
    const first = await saveDeclaration(page, invoice.number, number);
    expect(first.offered).toMatch(/^\d+$/);
    expect(first.name).toBe(`Izjava-${number}.pdf`);

    const text = squash(first.words.join(" "));
    for (const part of [
      "IZJAVA",
      number,
      clinic.clinicName,
      INVOICE_ISSUER.name,
      INVOICE_ISSUER.address,
      ...products,
      `${material.name}, LOT ${material.lotNumber}`,
    ]) {
      expect(text, part).toContain(squash(part));
    }
    // The patient twice: as the work order, while the clinic has made no purchase
    // order, and at the bottom.
    expect(timesIn(text, patient)).toBe(2);
    // "DA" is marked for each of the two products.
    expect(first.words.filter((word) => word === "X")).toHaveLength(2);
    // No job number, no price.
    for (const part of [crown.number, bridge.number, "€", "120"]) {
      expect(first.words.join(" "), part).not.toContain(part);
    }

    const stored = await owner.from("declarations").select("number").eq("invoice_id", invoice.id);
    expect(stored.data).toEqual([{ number: Number(number) }]);

    // The clinic makes its purchase order for the work of one of the two jobs: its
    // number is the work order from then on, and the declaration keeps its own number.
    const crownKind = await owner.from("jobs").select("work_type_id").eq("id", crown.id).single();
    const ordered = await clinic.api.rpc("create_job_order", {
      p_job_id: crown.id,
      p_work_type_ids: [crownKind.data?.work_type_id as string],
    });
    expect(ordered.error, "create_job_order").toBeNull();
    const order = await owner.from("purchase_orders").select("number").eq("job_id", crown.id);
    const orderNumber = order.data?.[0]?.number as string;
    expect(orderNumber).toMatch(/^N-\d+\/\d{4}$/);

    const second = await saveDeclaration(page, invoice.number);
    expect(second.offered).toBe(number);
    expect(second.name).toBe(`Izjava-${number}.pdf`);
    expect(second.words).toContain(orderNumber);
    expect(timesIn(squash(second.words.join(" ")), patient)).toBe(1);

    // Nobody else: the accountant's list has no such button, and neither the accountant
    // nor the clinic gets the sheet, its number or the table.
    const accountant = await accountantWindow(browser);
    await accountant.goto(`/racunovodstvo?ordinacija=${clinic.clinicId}`);
    await expect(invoiceCard(accountant, invoice.number)).toBeVisible();
    await expect(
      invoiceCard(accountant, invoice.number).getByRole("button", { name: /Preuzmi izjavu/ }),
    ).toHaveCount(0);
    const books = await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);
    for (const api of [books, clinic.api]) {
      expect(
        (await api.rpc("declaration_document", { p_invoice_id: invoice.id })).error,
      ).not.toBeNull();
      expect(
        (await api.rpc("save_declaration", { p_invoice_id: invoice.id, p_number: 1 })).error,
      ).not.toBeNull();
      expect((await api.from("declarations").select("id")).data ?? []).toEqual([]);
    }

    await accountant.context().close();
    await page.context().close();
  });

  test("the number: one more than the number used last, and the owner's to change", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    // A laboratory of the test's own: its numbers start from nothing.
    const laboratory = await newLaboratory(testInfo);
    const owner = laboratory.api;
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const jobs = [
      await doneJob(owner, testInfo, clinic, uniqueName("Prva Pacijentica", testInfo)),
      await doneJob(owner, testInfo, clinic, uniqueName("Drugi Pacijent", testInfo)),
      await doneJob(owner, testInfo, clinic, uniqueName("Treća Pacijentica", testInfo)),
    ];
    const invoices = [];
    for (const job of jobs) invoices.push(await newMadeInvoice(owner, clinic.clinicId, [job.id]));
    const [one, two, three] = invoices as [
      (typeof invoices)[number],
      (typeof invoices)[number],
      (typeof invoices)[number],
    ];
    // An invoice that was uploaded says nothing of jobs: no declaration goes with it.
    const uploaded = await newInvoice(owner, testInfo, clinic.clinicId, { amount: "100.00" });

    const page = await freshWindow(browser);
    await signInLaboratoryOwner(page, laboratory);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    await expect(invoiceCard(page, uploaded.number)).toBeVisible();
    await expect(
      invoiceCard(page, uploaded.number).getByRole("button", { name: /Preuzmi izjavu/ }),
    ).toHaveCount(0);

    // The laboratory's first declaration is offered the number 1.
    const first = await saveDeclaration(page, one.number);
    expect(first.offered).toBe("1");
    expect(first.name).toBe("Izjava-1.pdf");

    // The next one is offered 2; the owner types 40 instead.
    await declarationButton(page, two.number).click();
    const dialog = dialogNamed(page, `Izjava uz račun ${two.number}`);
    await expect(dialog).toContainText("Predložen je broj za jedan veći od zadnjeg upisanog.");
    await expect(field(dialog, "Redni broj izjave")).toHaveValue("2");
    // What is not a number is refused with a sentence, in the dialog.
    await field(dialog, "Redni broj izjave").fill("12a");
    await button(dialog, "Preuzmi izjavu").click();
    await expect(
      dialog.getByText("Upišite redni broj izjave: cijeli broj od 1 do 999999."),
    ).toBeVisible();
    await field(dialog, "Redni broj izjave").fill("40");
    const second = await download(page, button(dialog, "Preuzmi izjavu"));
    expect(second.name).toBe("Izjava-40.pdf");
    await expect(dialog).toHaveCount(0);

    // The numbers go on from the one used last.
    const third = await saveDeclaration(page, three.number);
    expect(third.offered).toBe("41");
    expect(third.name).toBe("Izjava-41.pdf");

    // A declaration that has its number opens with it, and the owner can correct it.
    await declarationButton(page, one.number).click();
    const again = dialogNamed(page, `Izjava uz račun ${one.number}`);
    await expect(again).toContainText("Ova izjava već ima svoj broj.");
    await expect(field(again, "Redni broj izjave")).toHaveValue("1");
    await field(again, "Redni broj izjave").fill("39");
    const corrected = await download(page, button(again, "Preuzmi izjavu"));
    expect(corrected.name).toBe("Izjava-39.pdf");

    const stored = await owner.from("declarations").select("invoice_id, number").order("number");
    expect(stored.data).toEqual([
      { invoice_id: one.id, number: 39 },
      { invoice_id: two.id, number: 40 },
      { invoice_id: three.id, number: 41 },
    ]);

    // A cancelled invoice has no declaration any more.
    const cancelled = await owner.rpc("void_invoice", { p_invoice_id: two.id, p_reason: "Proba" });
    expect(cancelled.error, "void_invoice").toBeNull();
    await page.reload();
    await expect(invoiceCard(page, two.number)).toContainText("Stornirano");
    await expect(
      invoiceCard(page, two.number).getByRole("button", { name: /Preuzmi izjavu/ }),
    ).toHaveCount(0);
    await expect(declarationButton(page, three.number)).toBeVisible();

    await page.context().close();
  });
});
