import { expect, test, type Page } from "@playwright/test";
import { apiSignIn, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  addTemplate,
  addWorkType,
  invoiceSettings,
  newClinicWithDentist,
  newStatement,
  ownerApi,
} from "./support/jobs";
import {
  alertWith,
  button,
  dialogNamed,
  download,
  field,
  freshWindow,
  ownerWindow,
  signInDentist,
  statusWith,
} from "./support/screen";

// The clinic's purchase order comes before the invoice (the owner, 2027-01-02): "Dentist
// should have 'Kreiraj narudžbenicu' when he goes to Poslovi and presses on Posao. He
// should be able to select items … That narudzbenica should be downloadable for Owner …
// Then owner creates R1 for items matching narudžbenica and 'unesi uplatu' for jobs that
// are not in narudzbenica … izjava should … take narudzbenica number".
//
// One job with three kinds of work. The doctor orders the first two on the job's page; an
// order for the third is made and taken back. The owner downloads the order from the job's
// page, and on the obračun "Izradi R1" opens with the ordered lines ticked and "Upiši
// uplatu" with the other. The declaration names the order and shows the laboratory's city
// as its place. With every kind invoiced or paid the job is under "Završeni poslovi".
//
// Every name, clinic and patient is invented.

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
  return parts.join(" ");
}

/** Text without its spaces: a long name is drawn on several lines of a narrow cell. */
const squash = (text: string) => text.replace(/\s+/g, "");

const timesIn = (text: string, part: string) => text.split(squash(part)).length - 1;

const card = (page: Page, title: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

/** A job on the doctor's list: its row is a link that holds the job's number. */
const listed = (page: Page, number: string) =>
  page.getByRole("main").getByRole("link").filter({ hasText: number });

test.describe("a purchase order made from a job", () => {
  test("the doctor orders kinds of work on the job's page; the owner downloads the order, invoices what was ordered, takes cash for the rest, and the declaration names the order", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(420_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const other = await newClinicWithDentist(owner, testInfo);
    const first = uniqueName("Most na četiri implantata", testInfo);
    const second = uniqueName("Most na pet implantata", testInfo);
    const third = uniqueName("Most na šest implantata", testInfo);
    const [firstId, secondId, thirdId, templateId] = await Promise.all([
      addWorkType(owner, first),
      addWorkType(owner, second),
      addWorkType(owner, third),
      addTemplate(owner, uniqueName("Predložak", testInfo), ["Prvi rad", "Drugi rad", "Treći rad"]),
    ]);
    const priced = await owner.rpc("save_clinic_prices", {
      p_clinic_id: clinic.clinicId,
      p_prices: [
        { work_type_id: firstId, price: "3000.00" },
        { work_type_id: secondId, price: "2500.00" },
        { work_type_id: thirdId, price: "2200.00" },
      ],
    });
    expect(priced.error, "save_clinic_prices").toBeNull();
    const patient = uniqueName("Pacijent Probni", testInfo);
    const created = await owner.rpc("create_job", {
      p_clinic_id: clinic.clinicId,
      p_dentist_id: clinic.dentistId,
      p_work_type_id: firstId,
      p_work_types: [
        { work_type_id: firstId, quantity: 1 },
        { work_type_id: secondId, quantity: 2 },
        { work_type_id: thirdId, quantity: 1 },
      ],
      p_template_id: templateId,
      p_patient_name: patient,
    });
    expect(created.error, "create_job").toBeNull();
    const jobId = created.data as string;
    const numbered = await owner.from("jobs").select("number").eq("id", jobId).single();
    const jobNumber = numbered.data?.number as string;
    const year = new Date().getFullYear();
    const orderOne = `N-1/${year}`;
    const orderTwo = `N-2/${year}`;

    // The doctor's list: the job is among the open ones, and not under "Završeni poslovi".
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await expect(listed(dentistPage, jobNumber)).toBeVisible();
    await dentistPage.getByRole("link", { name: "Završeni poslovi" }).click();
    await expect(dentistPage.getByText("Još nema završenih poslova.")).toBeVisible();
    await expect(listed(dentistPage, jobNumber)).toHaveCount(0);

    // "Kreiraj narudžbenicu" on the job's page: the three kinds, none ticked. Nothing
    // ticked is refused in the dialog.
    await dentistPage.goto(`/doktor/poslovi/${jobId}`);
    await expect(dentistPage.getByText("Za ovaj posao još nema narudžbenice.")).toBeVisible();
    await button(dentistPage, "Kreiraj narudžbenicu").click();
    const making = dentistPage.getByRole("dialog");
    await expect(making.getByRole("checkbox")).toHaveCount(3);
    const tick = (kind: string) => making.getByRole("checkbox", { name: new RegExp(kind) });
    for (const kind of [first, second, third]) await expect(tick(kind)).not.toBeChecked();
    await button(making, "Kreiraj narudžbenicu").click();
    await expect(alertWith(making, "Označite barem jednu vrstu rada.")).toBeVisible();

    // The first two kinds: the order is made and its PDF saved. Items and quantities; no
    // price, and nothing of the patient.
    await tick(first).check();
    await tick(second).check();
    const order = await download(dentistPage, button(making, "Kreiraj narudžbenicu"));
    expect(order.name).toBe(`Narudzbenica-N-1-${year}.pdf`);
    const ordered = squash(await pdfText(order.bytes));
    for (const part of [
      `Narudžbenica br. ${orderOne}`,
      clinic.clinicName,
      "DOBAVLJAČ",
      "Vrsta rada",
      "Količina",
      first,
      second,
      jobNumber,
      clinic.dentistName,
    ]) {
      expect(ordered, part).toContain(squash(part));
    }
    for (const part of [third, patient, "€", "Ukupno", "3.000", "2.500"]) {
      expect(ordered, part).not.toContain(squash(part));
    }
    await expect(statusWith(dentistPage, `Narudžbenica ${orderOne} je izrađena.`)).toBeVisible();
    await expect(making).toHaveCount(0);
    const orders = dentistPage.getByRole("main").getByRole("listitem");
    const orderRow = (number: string) => orders.filter({ hasText: `Narudžbenica ${number}` });
    await expect(orderRow(orderOne)).toContainText(`${first}, ${second} × 2`);

    // The next order is offered the kind that is left; it is made and taken back.
    await button(dentistPage, "Kreiraj narudžbenicu").click();
    await expect(making.getByRole("checkbox")).toHaveCount(1);
    await expect(tick(third)).toBeChecked();
    await download(dentistPage, button(making, "Kreiraj narudžbenicu"));
    await expect(orderRow(orderTwo)).toContainText(third);
    await expect(
      dentistPage.getByText("Sve vrste radova ovog posla već su na narudžbenici."),
    ).toBeVisible();
    await expect(button(dentistPage, "Kreiraj narudžbenicu")).toHaveCount(0);
    await dentistPage.getByRole("button", { name: `Poništi narudžbenicu ${orderTwo}` }).click();
    const asking = dialogNamed(dentistPage, `Poništiti narudžbenicu ${orderTwo}?`);
    await asking.getByRole("button", { name: "Poništi narudžbenicu", exact: true }).click();
    await expect(statusWith(dentistPage, "Narudžbenica je poništena.")).toBeVisible();
    await expect(orderRow(orderTwo)).toContainText("Poništena");
    await expect(
      dentistPage.getByRole("button", { name: `Preuzmi narudžbenicu ${orderTwo}` }),
    ).toHaveCount(0);
    // Its kind is free again.
    await expect(button(dentistPage, "Kreiraj narudžbenicu")).toBeVisible();

    // The table itself stays closed to the clinic, and another clinic's doctor reaches
    // nothing of these orders; neither do an employee and the accountant.
    expect((await clinic.api.from("purchase_orders").select("id")).data ?? []).toEqual([]);
    const own = await clinic.api.rpc("job_orders", { p_job_id: jobId });
    const ownRows = (own.data ?? []) as { order_id: string; number: string; cancelled: boolean }[];
    expect(ownRows.map((found) => `${found.number} ${found.cancelled}`)).toEqual([
      `${orderOne} false`,
      `${orderTwo} true`,
    ]);
    const orderId = ownRows[0]?.order_id as string;
    expect((await other.api.rpc("job_orders", { p_job_id: jobId })).data).toEqual([]);
    expect(
      (await other.api.rpc("job_order_document", { p_order_id: orderId })).error?.message,
    ).toBe("order_not_found");
    expect(
      (await other.api.rpc("create_job_order", { p_job_id: jobId, p_work_type_ids: [thirdId] }))
        .error?.message,
    ).toBe("job_not_found");
    expect((await other.api.rpc("cancel_job_order", { p_order_id: orderId })).error?.message).toBe(
      "order_not_found",
    );
    for (const account of [DEMO_ACCOUNTS.employee, DEMO_ACCOUNTS.accountant]) {
      const api = await apiSignIn(account.email, DEMO_PASSWORD);
      expect((await api.rpc("job_orders", { p_job_id: jobId })).error).not.toBeNull();
      expect((await api.rpc("job_order_document", { p_order_id: orderId })).error).not.toBeNull();
      expect((await api.from("purchase_orders").select("id")).data ?? []).toEqual([]);
    }

    // The owner: the job's page lists the orders beside the files, and the one that
    // stands is downloaded. The laboratory makes none and takes none back.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${jobId}`);
    const seen = page.getByRole("main").getByRole("listitem");
    await expect(seen.filter({ hasText: `Narudžbenica ${orderOne}` })).toContainText(
      `${first}, ${second} × 2`,
    );
    await expect(seen.filter({ hasText: `Narudžbenica ${orderTwo}` })).toContainText("Poništena");
    await expect(page.getByRole("button", { name: /Kreiraj narudžbenicu/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Poništi narudžbenicu/ })).toHaveCount(0);
    const copy = await download(
      page,
      page.getByRole("button", { name: `Preuzmi narudžbenicu ${orderOne}` }),
    );
    expect(copy.name).toBe(order.name);
    const copied = squash(await pdfText(copy.bytes));
    for (const part of [`Narudžbenica br. ${orderOne}`, clinic.clinicName, first, second]) {
      expect(copied, part).toContain(squash(part));
    }
    expect(copied).not.toContain(squash(patient));

    // The obračun: each line says which order holds it.
    const statement = await newStatement(owner, [jobId]);
    const number = statement.number;
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const row = card(page, `Obračun ${number}`);
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    const lines = row.getByRole("region", { name: `Poslovi na obračunu ${number}` });
    const line = (kind: string) => lines.getByRole("listitem").filter({ hasText: kind });
    await expect(line(first)).toContainText(`Narudžbenica ${orderOne}`);
    await expect(line(second)).toContainText(`Narudžbenica ${orderOne}`);
    await expect(line(third)).not.toContainText("Narudžbenica");
    await row.getByRole("button", { name: `Sakrij poslove obračun ${number}` }).click();

    // "Izradi R1" opens with what was ordered ticked; the owner can still tick the rest.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    const invoicing = dialogNamed(page, `R1 račun iz obračuna ${number}`);
    const onInvoice = (kind: string) => invoicing.getByRole("checkbox", { name: new RegExp(kind) });
    await expect(onInvoice(first)).toBeChecked();
    await expect(onInvoice(second)).toBeChecked();
    await expect(onInvoice(third)).not.toBeChecked();
    await expect(
      invoicing.getByText("Označeno je ono što je na narudžbenici naručitelja."),
    ).toBeVisible();
    await button(invoicing, "Odustani").click();

    // "Upiši uplatu" opens with the other line ticked and its amount: the doctor pays
    // that kind in cash.
    await row.getByRole("button", { name: `Upiši uplatu obračun ${number}` }).click();
    const paying = dialogNamed(page, `Uplata za obračun ${number}`);
    const paid = (kind: string) => paying.getByRole("checkbox", { name: new RegExp(kind) });
    await expect(paid(third)).toBeChecked();
    await expect(paid(first)).not.toBeChecked();
    await expect(paid(second)).not.toBeChecked();
    await expect(field(paying, "Iznos (€)")).toHaveValue("2200,00");
    await expect(paying).toContainText("Označeno je ono što nije na narudžbenici naručitelja");
    await button(paying, "Spremi uplatu").click();
    await expect(statusWith(page, "Uplata je zabilježena.")).toBeVisible();
    await expect(paying).toHaveCount(0);

    // The invoice for the two kinds that were ordered.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    await expect(invoicing.getByRole("checkbox")).toHaveCount(2);
    await expect(onInvoice(first)).toBeChecked();
    await expect(onInvoice(second)).toBeChecked();
    await button(invoicing, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );
    const made = await owner
      .from("invoices")
      .select("id, number, amount")
      .eq("clinic_id", clinic.clinicId)
      .single();
    expect(made.error).toBeNull();
    expect(made.data?.amount).toBe(8000);
    const invoiceNumber = made.data?.number as string;

    // The declaration: its work order is the order's number, so the patient is on it
    // once, at the bottom. The place is shown, not typed: the laboratory's city.
    const invoice = card(page, `Račun ${invoiceNumber}`);
    await invoice.getByRole("button", { name: `Preuzmi izjavu uz račun ${invoiceNumber}` }).click();
    const numbering = dialogNamed(page, `Izjava uz račun ${invoiceNumber}`);
    await expect(numbering.getByText("Mjesto: Zagreb")).toBeVisible();
    await expect(numbering.getByRole("textbox", { name: "Mjesto" })).toHaveCount(0);
    await field(numbering, "Redni broj izjave").fill(
      String(100_000 + Math.floor(Math.random() * 700_000)),
    );
    await field(numbering, "Datum").fill("24.12.2026.");
    const sheet = await download(page, button(numbering, "Preuzmi izjavu"));
    const declared = squash(await pdfText(sheet.bytes));
    for (const part of [orderOne, first, second, "Zagreb, 24.12.2026.", patient]) {
      expect(declared, part).toContain(squash(part));
    }
    expect(timesIn(declared, patient)).toBe(1);
    expect(declared).not.toContain(squash(third));

    // The doctor: an order whose kinds are on an invoice is not taken back, the invoices'
    // page makes no order any more, and the job is under "Završeni poslovi" alone.
    await dentistPage.goto(`/doktor/poslovi/${jobId}`);
    await dentistPage.getByRole("button", { name: `Poništi narudžbenicu ${orderOne}` }).click();
    await dialogNamed(dentistPage, `Poništiti narudžbenicu ${orderOne}?`)
      .getByRole("button", { name: "Poništi narudžbenicu", exact: true })
      .click();
    await expect(
      alertWith(dentistPage, `već izdao račun ${invoiceNumber}, pa je ne možete poništiti`),
    ).toBeVisible();
    await dentistPage.goto("/doktor/racuni");
    const invoices = dentistPage.getByRole("region", { name: "Računi", exact: true });
    await expect(invoices).toContainText(`Račun ${invoiceNumber}`);
    await expect(dentistPage.getByRole("button", { name: /Kreiraj narudžbenicu/ })).toHaveCount(0);
    await dentistPage.goto("/doktor");
    await expect(dentistPage.getByRole("link", { name: "Završeni poslovi" })).toBeVisible();
    await expect(listed(dentistPage, jobNumber)).toHaveCount(0);
    await dentistPage.getByRole("link", { name: "Samo moji" }).click();
    await expect(dentistPage).toHaveURL(/moji=1/);
    await expect(listed(dentistPage, jobNumber)).toHaveCount(0);
    await dentistPage.getByRole("link", { name: "Završeni poslovi" }).click();
    await expect(dentistPage).toHaveURL(/zavrseni=1/);
    await expect(listed(dentistPage, jobNumber)).toBeVisible();
    await expect(listed(dentistPage, jobNumber)).toContainText(patient);

    await dentistPage.context().close();
    await page.context().close();
  });
});
