import { expect, test, type Page } from "@playwright/test";
import { uniqueName } from "./support/env";
import {
  addTemplate,
  addWorkType,
  invoiceSettings,
  newClinicWithDentist,
  newMaterial,
  newStatement,
  ownerApi,
} from "./support/jobs";
import {
  button,
  choice,
  dialogNamed,
  download,
  field,
  freshWindow,
  ownerWindow,
  signInDentist,
  statusWith,
} from "./support/screen";

// Money by kind of work (the owner, 2027-01-02: "obracun o-3 should have 3 lines for
// vrste radova … dentist says okay create invoice for allon4 and allon5 but allon6 i
// will pay in cash"). One job with three kinds is three lines of its obračun. The owner
// records the cash for the third kind, "Izradi R1" then offers the two that are not
// paid, and the invoice, the clinic's purchase order and the declaration hold those two
// alone. The declaration gets its place and its day, both the owner's to change.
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

const card = (page: Page, title: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

/** Today in Zagreb as the interface writes a day: `02.01.2027.`. */
function todayShown(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("day")}.${part("month")}.${part("year")}.`;
}

test.describe("money by kind of work", () => {
  test("one kind is paid in cash, the other two go on an R1, and the purchase order and the declaration hold those two", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(360_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const first = uniqueName("Most na četiri implantata", testInfo);
    const second = uniqueName("Most na pet implantata", testInfo);
    const third = uniqueName("Most na šest implantata", testInfo);
    const [firstId, secondId, thirdId, templateId] = await Promise.all([
      addWorkType(owner, first),
      addWorkType(owner, second),
      addWorkType(owner, third),
      addTemplate(owner, uniqueName("Predložak", testInfo), ["Prvi rad", "Drugi rad", "Treći rad"]),
    ]);
    const listed = await owner.rpc("save_clinic_prices", {
      p_clinic_id: clinic.clinicId,
      p_prices: [
        { work_type_id: firstId, price: "3000.00" },
        { work_type_id: secondId, price: "2500.00" },
        { work_type_id: thirdId, price: "2200.00" },
      ],
    });
    expect(listed.error, "save_clinic_prices").toBeNull();
    // What the first kind is made of, and what the third is.
    const zirconia = await newMaterial(owner, testInfo);
    const titanium = await newMaterial(owner, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);

    // One job with the three kinds, each of its stages done for one of them.
    const created = await owner.rpc("create_job", {
      p_clinic_id: clinic.clinicId,
      p_dentist_id: clinic.dentistId,
      p_work_type_id: firstId,
      p_work_types: [
        { work_type_id: firstId, quantity: 1 },
        { work_type_id: secondId, quantity: 1 },
        { work_type_id: thirdId, quantity: 1 },
      ],
      p_template_id: templateId,
      p_priority: "urgent",
      p_patient_name: patient,
    });
    expect(created.error, "create_job").toBeNull();
    const jobId = created.data as string;
    const [numbered, stages] = await Promise.all([
      owner.from("jobs").select("number").eq("id", jobId).single(),
      owner.from("job_stages").select("id").eq("job_id", jobId).order("sequence"),
    ]);
    const jobNumber = numbered.data?.number as string;
    const stageIds = (stages.data ?? []).map((stage) => stage.id as string);
    expect(stageIds).toHaveLength(3);
    for (const [stageId, workTypeId, lotId] of [
      [stageIds[0], firstId, zirconia.lotId],
      [stageIds[1], secondId, null],
      [stageIds[2], thirdId, titanium.lotId],
    ] as const) {
      const done = await owner.rpc("complete_stage", {
        p_stage_id: stageId as string,
        p_note: "Gotovo.",
        p_request_id: crypto.randomUUID(),
        p_materials: lotId ? [{ lot_id: lotId, quantity: "1" }] : [],
        p_work_type_id: workTypeId,
      });
      expect(done.error, "complete_stage").toBeNull();
    }
    const statement = await newStatement(owner, [jobId]);
    const number = statement.number;

    // The obračun: one job, three lines, each kind with its own price.
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const row = card(page, `Obračun ${number}`);
    await expect(row).toContainText("1 posao");
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    const lines = row.getByRole("region", { name: `Poslovi na obračunu ${number}` });
    await expect(lines.getByRole("listitem")).toHaveCount(3);
    const line = (kind: string) => lines.getByRole("listitem").filter({ hasText: kind });
    await expect(line(first)).toContainText("Cijena 3.000,00 €");
    await expect(line(second)).toContainText("Cijena 2.500,00 €");
    await expect(line(third)).toContainText("Cijena 2.200,00 €");
    await expect(lines.getByText("Bez računa")).toHaveCount(3);
    await expect(lines).toContainText("Ukupno: 7.700,00 €");
    // The one line that named all the kinds together is gone.
    await expect(lines).not.toContainText(`${first}, ${second}`);
    await row.getByRole("button", { name: `Sakrij poslove obračun ${number}` }).click();

    // "Upiši uplatu": every line is offered and ticked. The doctor pays the third kind in
    // cash: the owner leaves that one ticked and types its amount.
    await row.getByRole("button", { name: `Upiši uplatu obračun ${number}` }).click();
    const paying = dialogNamed(page, `Uplata za obračun ${number}`);
    await expect(field(paying, "Iznos (€)")).toHaveValue("7700,00");
    await expect(choice(paying, "Način plaćanja")).toHaveValue("cash");
    const tick = (kind: string) => paying.getByRole("checkbox", { name: new RegExp(kind) });
    for (const kind of [first, second, third]) await expect(tick(kind)).toBeChecked();
    await tick(first).uncheck();
    await tick(second).uncheck();
    await field(paying, "Iznos (€)").fill("2200");
    await button(paying, "Spremi uplatu").click();
    await expect(statusWith(page, "Uplata je zabilježena.")).toBeVisible();
    await expect(paying).toHaveCount(0);
    const paid = await owner
      .from("payments")
      .select("amount, method, payment_allocations(job_id, work_type_id, amount)")
      .eq("clinic_id", clinic.clinicId);
    expect(paid.error).toBeNull();
    expect(paid.data).toEqual([
      {
        amount: 2200,
        method: "cash",
        payment_allocations: [{ job_id: jobId, work_type_id: thirdId, amount: 2200 }],
      },
    ]);

    // The owner sees that the third kind is paid, and the other two are not.
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    await expect(line(third)).toContainText("plaćeno 2.200,00 €");
    await expect(line(third).getByText("Plaćen", { exact: true })).toBeVisible();
    await expect(line(first)).not.toContainText("plaćeno");
    await expect(line(second)).not.toContainText("plaćeno");
    await expect(lines).toContainText("Preostalo: 5.500,00 €");
    await row.getByRole("button", { name: `Sakrij poslove obračun ${number}` }).click();

    // "Izradi R1" is still there and offers what is not paid: the first two kinds.
    await row.getByRole("button", { name: `Izradi R1 obračun ${number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${number}`);
    await expect(making.getByRole("checkbox")).toHaveCount(2);
    await expect(making.getByRole("checkbox", { name: new RegExp(first) })).toBeChecked();
    await expect(making.getByRole("checkbox", { name: new RegExp(second) })).toBeChecked();
    await expect(making.getByRole("checkbox", { name: new RegExp(third) })).toHaveCount(0);
    await expect(making.getByText("Ukupno: 5.500,00 €")).toBeVisible();
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );
    const made = await owner
      .from("invoices")
      .select("id, number, amount")
      .eq("clinic_id", clinic.clinicId)
      .single();
    expect(made.error).toBeNull();
    expect(made.data?.amount).toBe(5500);
    const invoiceNumber = made.data?.number as string;

    // The invoice: the two kinds, each on its line; nothing of the third.
    const invoice = card(page, `Račun ${invoiceNumber}`);
    const saved = await download(
      page,
      invoice.getByRole("button", { name: `Preuzmi račun ${invoiceNumber}` }),
    );
    const printed = squash(await pdfText(saved.bytes));
    for (const part of [first, second, "3.000,00", "2.500,00", "5.500,00"]) {
      expect(printed, part).toContain(squash(part));
    }
    expect(printed).not.toContain(squash(third));
    expect(printed).not.toContain(squash("2.200,00"));

    // "Poslovi na računu": a line per kind that is on it.
    await invoice.getByRole("button", { name: `Poslovi na računu račun ${invoiceNumber}` }).click();
    const invoiceLines = invoice.getByRole("region", {
      name: `Poslovi na dokumentu ${invoiceNumber}`,
    });
    await expect(invoiceLines.getByRole("listitem")).toHaveCount(2);
    await expect(invoiceLines).toContainText(first);
    await expect(invoiceLines).toContainText(second);
    await expect(invoiceLines).not.toContainText(third);
    await expect(invoiceLines).toContainText("Ukupno: 5.500,00 €");
    await invoice.getByRole("button", { name: `Sakrij poslove račun ${invoiceNumber}` }).click();

    // The invoice is not paid by the cash of the kind that is not on it, and its own
    // "Upiši uplatu" offers its two kinds.
    await invoice.getByRole("button", { name: `Upiši uplatu račun ${invoiceNumber}` }).click();
    const forInvoice = dialogNamed(page, `Uplata za ${invoiceNumber}`);
    await expect(field(forInvoice, "Iznos (€)")).toHaveValue("5500,00");
    await expect(forInvoice.getByRole("checkbox", { name: new RegExp(first) })).toBeChecked();
    await expect(forInvoice.getByRole("checkbox", { name: new RegExp(second) })).toBeChecked();
    await expect(forInvoice.getByRole("checkbox", { name: new RegExp(third) })).toHaveCount(0);
    await button(forInvoice, "Odustani").click();

    // The declaration: the place is the city of the laboratory's address and the day is
    // today; the owner changes both. Its rows are the two kinds of the invoice with what
    // each was made of; the third kind and its material are not on it.
    const declare = invoice.getByRole("button", {
      name: `Preuzmi izjavu uz račun ${invoiceNumber}`,
    });
    await declare.click();
    const numbering = dialogNamed(page, `Izjava uz račun ${invoiceNumber}`);
    await expect(field(numbering, "Mjesto")).toHaveValue("Zagreb");
    await expect(field(numbering, "Datum")).toHaveValue(todayShown());
    await field(numbering, "Redni broj izjave").fill(
      String(100_000 + Math.floor(Math.random() * 700_000)),
    );
    // Neither is left out.
    await field(numbering, "Mjesto").fill("");
    await button(numbering, "Preuzmi izjavu").click();
    await expect(numbering.getByText("Upišite mjesto.")).toBeVisible();
    await field(numbering, "Mjesto").fill("Split");
    await field(numbering, "Datum").fill("24.12.2026.");
    const sheet = await download(page, button(numbering, "Preuzmi izjavu"));
    const words = await pdfText(sheet.bytes);
    const declared = squash(words);
    for (const part of [
      first,
      second,
      `${zirconia.name}, LOT ${zirconia.lotNumber}`,
      "Split, 24.12.2026.",
      patient,
    ]) {
      expect(declared, part).toContain(squash(part));
    }
    expect(declared).not.toContain(squash(third));
    expect(declared).not.toContain(squash(titanium.lotNumber));
    // "DA" is marked on each of the two rows.
    expect(words.split(" ").filter((word) => word === "X")).toHaveLength(2);

    // The declaration is opened again: it has what was saved, and that can be changed.
    await declare.click();
    await expect(field(numbering, "Mjesto")).toHaveValue("Split");
    await expect(field(numbering, "Datum")).toHaveValue("24.12.2026.");
    await field(numbering, "Mjesto").fill("Zadar");
    const again = await download(page, button(numbering, "Preuzmi izjavu"));
    expect(squash(await pdfText(again.bytes))).toContain(squash("Zadar, 24.12.2026."));
    const kept = await owner
      .from("declarations")
      .select("place, issued_on")
      .eq("invoice_id", made.data?.id as string)
      .single();
    expect(kept.data).toEqual({ place: "Zadar", issued_on: "2026-12-24" });

    // Two kinds on an invoice and one paid: the obračun is closed.
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}&obracuni=svi`);
    await expect(row).toContainText("Zatvoren");
    await expect(row.getByRole("button", { name: /^(Izradi R1|Upiši uplatu)/ })).toHaveCount(0);
    await row.getByRole("button", { name: `Poslovi na obračunu obračun ${number}` }).click();
    await expect(lines.getByText(`Na računu ${invoiceNumber}`)).toHaveCount(2);
    await expect(lines.getByText("Bez računa")).toHaveCount(1);

    // The clinic reads the same three lines, and its purchase order for the invoice has
    // the two kinds of the invoice.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await dentistPage.goto("/doktor/ordinacija");
    const own = dentistPage
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: dentistPage.getByRole("heading", { name: `Obračun ${number}` }) });
    await expect(own).toContainText("Zatvoren");
    for (const kind of [first, second, third]) await expect(own).toContainText(kind);
    await expect(own.getByText(`Na računu ${invoiceNumber}`)).toHaveCount(2);
    await expect(
      own.getByRole("listitem").filter({ hasText: third }).getByText("plaćeno 2.200,00 €"),
    ).toBeVisible();
    await dentistPage.goto("/doktor/racuni");
    const invoices = dentistPage.getByRole("region", { name: "Računi", exact: true });
    const order = await download(
      dentistPage,
      invoices.getByRole("button", { name: `Kreiraj narudžbenicu za račun ${invoiceNumber}` }),
    );
    const ordered = squash(await pdfText(order.bytes));
    for (const kind of [first, second]) {
      expect(ordered).toContain(squash(`${kind}, posao ${jobNumber}, ${clinic.dentistName}`));
    }
    expect(ordered).not.toContain(squash(third));
    expect(ordered).toContain(squash("5.500,00"));

    await dentistPage.context().close();
    await page.context().close();
  });
});
