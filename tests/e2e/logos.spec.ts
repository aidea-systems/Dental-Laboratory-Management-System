import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, DEMO_ACCOUNTS, DEMO_PASSWORD } from "./support/env";
import {
  finishJob,
  invoiceSettings,
  newClinicJob,
  newClinicWithDentist,
  newMadeInvoice,
  newStatement,
  ownerApi,
  TEST_PATIENT,
  type OwnDentist,
} from "./support/jobs";
import {
  alertWith,
  button,
  choose,
  dialogNamed,
  download,
  freshWindow,
  ONE_PIXEL_PNG,
  ownerWindow,
  signInDentist,
  statusWith,
} from "./support/screen";

// Logos (the owner, 2026-12-30): "in owner-postavke-podaci za racun add png so user can
// input Logo of their company do the same in settings for narudzbenice (so dentist can
// create them from R1 invoice provided)". The laboratory's logo is drawn on the invoices
// made here; a clinic's own logo on the purchase orders its dentist makes.
//
// The laboratory's logo is one setting for the whole laboratory, shared by every test: a
// test puts one in place and never takes it off. Taking a logo off is tried with the
// test's own clinic. The pictures are invented: one pixel.

const logoFile = { name: "logo.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG };

/** How many pictures the first page of a PDF draws. */
async function picturesIn(bytes: Buffer): Promise<number> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true })
    .promise;
  const list = await (await document.getPage(1)).getOperatorList();
  return list.fnArray.filter((operator) => operator === pdfjs.OPS.paintImageXObject).length;
}

/** The picture of the logo on the page, once the browser has really loaded it. */
async function expectLogoShown(page: Page) {
  const picture = page.getByRole("img", { name: "Trenutačni logo" });
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
}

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
  const set = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: 150 });
  expect(set.error, "set_job_price").toBeNull();
  return job;
}

const invoiceCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Račun ${number}`, exact: true }) });

test.describe("logos", () => {
  test("the owner puts the laboratory's logo in place and the next invoice carries it", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic);
    const statement = await newStatement(owner, [job.id]);

    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/postavke/racun");
    await expect(page.getByRole("heading", { name: "Logo na računima" })).toBeVisible();
    // Another test may have put a logo there already: the button says which it is.
    const put = page.getByRole("button", { name: /^(Učitaj logo|Zamijeni logo)$/ });

    // A file that is not a PNG, whatever it is called, is refused in plain words.
    await choose(page, put, [
      { name: "logo.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.4 nije slika") },
    ]);
    await expect(alertWith(page, "Odaberite sliku u PNG formatu.")).toBeVisible();

    await choose(page, put, [logoFile]);
    await expect(statusWith(page, "Logo je spremljen.")).toBeVisible({ timeout: 60_000 });
    await expectLogoShown(page);
    await expect(alertWith(page, "Odaberite sliku u PNG formatu.")).toHaveCount(0);
    await expect(button(page, "Zamijeni logo")).toBeVisible();
    await expect(button(page, "Ukloni logo")).toBeVisible();

    // What is stored is the laboratory's: one logo that is shown, of no clinic.
    const current = await owner.from("logos").select("clinic_id, status").eq("is_current", true);
    expect(current.error).toBeNull();
    expect(current.data?.filter((logo) => logo.clinic_id === null)).toEqual([
      { clinic_id: null, status: "ready" },
    ]);

    // An invoice made now is drawn with it.
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    await page.getByRole("button", { name: `Izradi R1 obračun ${statement.number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${statement.number}`);
    await making.getByRole("checkbox", { name: new RegExp(`\\(${job.number}\\) `) }).check();
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );
    const made = await owner
      .from("invoices")
      .select("number")
      .eq("clinic_id", clinic.clinicId)
      .single();
    expect(made.error).toBeNull();
    const number = made.data?.number as string;
    const saved = await download(
      page,
      invoiceCard(page, number).getByRole("button", { name: /^Preuzmi račun/ }),
    );
    expect(saved.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await picturesIn(saved.bytes)).toBe(1);
  });

  test("a dentist puts the clinic's logo on its purchase orders, and takes it off again", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const other = await newClinicWithDentist(owner, testInfo);
    const job = await doneJob(owner, testInfo, clinic);
    await newMadeInvoice(owner, clinic.clinicId, [job.id]);

    const page = await freshWindow(browser);
    await signInDentist(page, clinic);
    await page.goto("/doktor/racuni");
    await expect(page.getByRole("heading", { name: "Logo na narudžbenicama" })).toBeVisible();
    await expect(page.getByText("Logo još nije učitan.")).toBeVisible();
    await expect(button(page, "Ukloni logo")).toHaveCount(0);

    await choose(page, button(page, "Učitaj logo"), [logoFile]);
    await expect(statusWith(page, "Logo je spremljen.")).toBeVisible({ timeout: 60_000 });
    await expectLogoShown(page);

    // The clinic's own, read by its dentist and by nobody of another clinic or role.
    const own = await clinic.api.from("logos").select("clinic_id, is_current");
    expect(own.data).toEqual([{ clinic_id: clinic.clinicId, is_current: true }]);
    expect((await other.api.from("logos").select("id")).data ?? []).toEqual([]);
    const accountant = await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);
    expect((await accountant.from("logos").select("id")).data ?? []).toEqual([]);
    const employee = await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD);
    expect((await employee.from("logos").select("id")).data ?? []).toEqual([]);
    expect((await employee.rpc("current_logo")).error).not.toBeNull();

    // "Kreiraj narudžbenicu" on the job's page draws the order with the clinic's logo.
    await page.goto(`/doktor/poslovi/${job.id}`);
    await button(page, "Kreiraj narudžbenicu").click();
    const making = page.getByRole("dialog");
    const order = await download(page, button(making, "Kreiraj narudžbenicu"));
    expect(order.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await picturesIn(order.bytes)).toBe(1);
    const year = new Date().getFullYear();
    const mine = page.getByRole("button", { name: `Preuzmi narudžbenicu N-1/${year}` });
    await expect(mine).toBeVisible();

    // The laboratory's copy of the same order has no logo: a logo is the caller's own,
    // and the laboratory's does not belong on a clinic's order.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    const copy = await download(
      ownerPage,
      ownerPage.getByRole("button", { name: `Preuzmi narudžbenicu N-1/${year}` }),
    );
    expect(copy.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await picturesIn(copy.bytes)).toBe(0);
    await ownerPage.context().close();

    // "Ukloni logo": the same order, downloaded again, is drawn without one.
    await page.goto("/doktor/racuni");
    await button(page, "Ukloni logo").click();
    await expect(statusWith(page, "Logo je uklonjen.")).toBeVisible();
    await expect(page.getByText("Logo još nije učitan.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Trenutačni logo" })).toHaveCount(0);
    await page.goto(`/doktor/poslovi/${job.id}`);
    const again = await download(page, mine);
    expect(await picturesIn(again.bytes)).toBe(0);
  });
});
