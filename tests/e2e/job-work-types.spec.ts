import { expect, test, type Locator, type Page } from "@playwright/test";
import { uniqueName } from "./support/env";
import {
  addTemplate,
  addWorkType,
  demoClinic,
  invoiceSettings,
  newClinicWithDentist,
  newEmployee,
  newMaterial,
  newProductionJob,
  newStatement,
  oldInvoiceOrder,
  ownCatalogue,
  ownerApi,
} from "./support/jobs";
import {
  button,
  choice,
  chooseContaining,
  dialogNamed,
  download,
  field,
  freshWindow,
  heading,
  ownerWindow,
  section,
  shown,
  signInDentist,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Several kinds of work on one job (the owner, 2027-01-02: "1 patient can need multiple
// vrsta radova … all that items should be on 1 job"). The owner, a doctor and an employee
// who may create jobs each choose several, with a quantity per kind. The job's price is
// the sum of its kinds, and the owner can type it kind by kind. On "Završi fazu" the
// person says which kind the stage was for, or "Sve vrste radova"; the invoice then has a
// line per kind and the declaration a row per kind with the materials of its stages. A
// job of one kind asks nothing new anywhere.
//
// Every name, clinic and patient is invented.

/** The row of one kind in the list "Vrste radova" of a form. */
const kindRow = (scope: Page | Locator, number: number) =>
  scope.getByRole("group", { name: `Vrsta rada ${number}`, exact: true });

/** Chooses a kind in a row of the list, and its quantity when it is not one. */
async function chooseKind(scope: Page | Locator, number: number, name: string, quantity?: string) {
  const row = kindRow(scope, number);
  await choice(row, "Vrsta rada").selectOption({ label: name });
  if (quantity !== undefined) await field(row, "Količina").fill(quantity);
}

/** A job's kinds as the database holds them, in their order. */
async function kindsOf(api: Awaited<ReturnType<typeof ownerApi>>, jobId: string) {
  const rows = await api
    .from("job_work_types")
    .select("work_type_id, quantity")
    .eq("job_id", jobId)
    .order("position");
  expect(rows.error, "the kinds of the job").toBeNull();
  return rows.data ?? [];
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
  return parts.join(" ");
}

/** Text without its spaces: a long name is drawn on several lines of a narrow cell. */
const squash = (text: string) => text.replace(/\s+/g, "");
const timesIn = (squashed: string, value: string) => squashed.split(squash(value)).length - 1;

const card = (page: Page, title: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

test.describe("several kinds of work on one job", () => {
  test("the owner registers one job with three kinds, prices it kind by kind, each stage says its kind, and the invoice and the declaration follow", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(360_000);
    const owner = await ownerApi();
    await invoiceSettings(owner);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const implant = uniqueName("Implantat", testInfo);
    const crown = uniqueName("Keramička krunica", testInfo);
    const denture = uniqueName("Proteza", testInfo);
    const templateName = uniqueName("Predložak", testInfo);
    const [implantId, crownId, dentureId] = await Promise.all([
      addWorkType(owner, implant),
      addWorkType(owner, crown),
      addWorkType(owner, denture),
      addTemplate(owner, templateName, ["Modelacija", "Završna obrada"]),
    ]);
    const listed = await owner.rpc("save_clinic_prices", {
      p_clinic_id: clinic.clinicId,
      p_prices: [
        { work_type_id: implantId, price: "500.00" },
        { work_type_id: crownId, price: "120.00" },
        { work_type_id: dentureId, price: "300.00" },
      ],
    });
    expect(listed.error, "save_clinic_prices").toBeNull();
    // One material for the stage done for the crowns, one for the stage of the whole job.
    const ceramic = await newMaterial(owner, testInfo);
    const wax = await newMaterial(owner, testInfo);
    const employee = await newEmployee(owner, testInfo, "Vesna");
    const patient = uniqueName("Pacijent Probni", testInfo);
    const label = `${implant}, ${crown} × 3, ${denture}`;

    // "Novi posao": three kinds, the second three times.
    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/poslovi");
    await page.getByRole("link", { name: "Novi posao" }).click();
    await expect(heading(page, "Novi posao")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await choice(page, "Doktor").selectOption({ label: clinic.dentistName });
    // A job starts with one row and nothing to remove.
    await expect(page.getByRole("group", { name: /^Vrsta rada \d+$/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Ukloni/ })).toHaveCount(0);
    await chooseKind(page, 1, implant);
    await button(page, "Dodaj vrstu rada").click();
    // A kind is on a job once: what the first row has is not offered in the second.
    await expect(
      choice(kindRow(page, 2), "Vrsta rada").locator("option", { hasText: implant }),
    ).toHaveCount(0);
    await chooseKind(page, 2, crown, "0");
    await button(page, "Dodaj vrstu rada").click();
    await chooseKind(page, 3, denture);
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await field(page, "Ime pacijenta").fill(patient);
    await page.getByRole("button", { name: "Izradi posao" }).click();
    // The quantity is a whole number from 1: said under the rows, and the rows stay.
    await expect(shown(page, "Količina je cijeli broj od 1 do 999.")).toBeVisible();
    await expect(choice(kindRow(page, 3), "Vrsta rada").locator("option:checked")).toHaveText(
      denture,
    );
    await field(kindRow(page, 2), "Količina").fill("3");
    await page.getByRole("button", { name: "Izradi posao" }).click();

    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/[0-9a-f-]{36}$/);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").at(-1) as string;
    // One job, called by all its kinds.
    await expect(shown(page, label)).toBeVisible();
    expect(await kindsOf(owner, jobId)).toEqual([
      { work_type_id: implantId, quantity: 1 },
      { work_type_id: crownId, quantity: 3 },
      { work_type_id: dentureId, quantity: 1 },
    ]);
    const stages = await owner
      .from("job_stages")
      .select("id, name")
      .eq("job_id", jobId)
      .order("sequence");
    expect(stages.data?.map((stage) => stage.name)).toEqual(["Modelacija", "Završna obrada"]);
    const [firstStage, lastStage] = (stages.data ?? []).map((stage) => stage.id as string);

    // The price is the list's, kind by kind: 500 + 3 × 120 + 300.
    const money = section(page, "Financije posla");
    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(money).toContainText("1.160,00 €");
    const byKind = money.getByRole("list", { name: "Cijena po vrstama radova" });
    await expect(byKind.getByRole("listitem")).toHaveCount(3);
    await expect(byKind.getByRole("listitem").filter({ hasText: `${crown} × 3` })).toContainText(
      "360,00 €",
    );

    // "Promijeni cijenu" has a field per kind; the job's price is their sum.
    await money.getByRole("button", { name: "Promijeni cijenu" }).click();
    const price = dialogNamed(page, `Cijena posla ${patient}`);
    const amount = (kind: string) => field(price, `${kind} (€) (neobavezno)`);
    await expect(price.getByRole("textbox", { name: /^Cijena \(€\)/ })).toHaveCount(0);
    await expect(amount(implant)).toHaveValue("500,00");
    await expect(amount(`${crown} × 3`)).toHaveValue("360,00");
    await expect(amount(denture)).toHaveValue("300,00");
    await amount(`${crown} × 3`).fill("300");
    await amount(denture).fill("");
    await button(price, "Spremi").click();
    // Some kinds with an amount and some without: the sum would not be the job's price.
    await expect(
      price.getByText("Upišite iznos i za ovu vrstu rada ili ostavite sve prazno."),
    ).toBeVisible();
    await amount(denture).fill("300");
    await button(price, "Spremi").click();
    await expect(statusWith(page, "Cijena je spremljena.")).toBeVisible();
    await expect(money).toContainText("1.100,00 €");
    await expect(money).toContainText("Upisana ručno");
    await expect(byKind.getByRole("listitem").filter({ hasText: `${crown} × 3` })).toContainText(
      "300,00 €",
    );
    const stored = await owner
      .from("job_financials")
      .select("price, price_lines")
      .eq("job_id", jobId)
      .single();
    expect(stored.data?.price).toBe(1100);
    expect(stored.data?.price_lines).toEqual([
      { work_type_id: implantId, amount: 500 },
      { work_type_id: crownId, amount: 300 },
      { work_type_id: dentureId, amount: 300 },
    ]);

    // An employee does the first stage, for the crowns, with ceramics.
    const taken = await employee.api.rpc("take_stage", { p_stage_id: firstStage as string });
    expect(taken.error, "take_stage").toBeNull();
    const work = await freshWindow(browser);
    await signInEmployee(work, employee);
    await work.goto(`/zaposlenik/poslovi/${jobId}`);
    await expect(shown(work, label).first()).toBeVisible();
    await work.getByRole("link", { name: "Završi fazu", exact: true }).click();
    await expect(heading(work, "Završi fazu")).toBeVisible();
    await field(work, "Napomena").fill("Krunice pečene.");
    await button(work, "Dodaj materijal").click();
    const used = work.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(used, "Materijal"), ceramic.name);
    await chooseContaining(choice(used, "LOT"), ceramic.lotNumber);
    await field(used, "Količina (g)").fill("1");
    // The form asks which kind the stage was for, and does not go on without an answer.
    const stageKind = choice(work, "Vrsta rada ove faze");
    await expect(stageKind.locator("option")).toHaveText([
      "Odaberite vrstu rada",
      implant,
      crown,
      denture,
      "Sve vrste radova",
    ]);
    await button(work, "Završi fazu").click();
    await expect(
      shown(work, "Odaberite vrstu rada ove faze ili „Sve vrste radova“."),
    ).toBeVisible();
    await stageKind.selectOption({ label: crown });
    await button(work, "Završi fazu").click();
    await expect(statusWith(work, "Faza je završena.")).toBeVisible();
    const firstDone = await owner
      .from("job_stages")
      .select("status, work_type_id")
      .eq("id", firstStage as string)
      .single();
    expect(firstDone.data).toEqual({ status: "completed", work_type_id: crownId });
    // The stage says which kind it was done for, to the employee and to the owner.
    await work.goto(`/zaposlenik/poslovi/${jobId}`);
    await expect(shown(work, `Vrsta rada: ${crown}`)).toBeVisible();
    await work.context().close();

    // The owner does the last stage, for the whole job, with wax.
    await page.reload();
    await expect(shown(page, `Vrsta rada: ${crown}`)).toBeVisible();
    await button(page, "Završi fazu Završna obrada").click();
    const finishing = dialogNamed(page, "Završi fazu „Završna obrada“");
    await field(finishing, "Napomena").fill("Sve pregledano.");
    await button(finishing, "Dodaj materijal").click();
    const usedLast = finishing.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(usedLast, "Materijal"), wax.name);
    await chooseContaining(choice(usedLast, "LOT"), wax.lotNumber);
    await field(usedLast, "Količina (g)").fill("1");
    await button(finishing, "Završi fazu").click();
    await expect(
      finishing.getByText("Odaberite vrstu rada ove faze ili „Sve vrste radova“."),
    ).toBeVisible();
    await choice(finishing, "Vrsta rada ove faze").selectOption({ label: "Sve vrste radova" });
    await button(finishing, "Završi fazu").click();
    await expect(statusWith(page, "Posao je gotov.")).toBeVisible();
    const lastDone = await owner
      .from("job_stages")
      .select("status, work_type_id")
      .eq("id", lastStage as string)
      .single();
    expect(lastDone.data).toEqual({ status: "completed", work_type_id: null });

    // The invoice, made on screen from the job's obračun: a line per kind.
    const statement = await newStatement(owner, [jobId]);
    await page.goto(`/vlasnik/racuni?ordinacija=${clinic.clinicId}`);
    const row = card(page, `Obračun ${statement.number}`);
    await row.getByRole("button", { name: `Izradi R1 obračun ${statement.number}` }).click();
    const making = dialogNamed(page, `R1 račun iz obračuna ${statement.number}`);
    await expect(making.getByText("Ukupno: 1.100,00 €")).toBeVisible();
    await button(making, "Izradi R1 račun").click();
    await expect(page.getByRole("status").filter({ hasText: /Račun .+ je izrađen\./ })).toBeVisible(
      { timeout: 60_000 },
    );
    const made = await owner
      .from("invoices")
      .select("id, number, amount")
      .eq("clinic_id", clinic.clinicId)
      .single();
    expect(made.data?.amount).toBe(1100);
    const invoiceNumber = made.data?.number as string;
    const invoice = card(page, `Račun ${invoiceNumber}`);
    const saved = await download(
      page,
      invoice.getByRole("button", { name: `Preuzmi račun ${invoiceNumber}` }),
    );
    const printed = squash(await pdfText(saved.bytes));
    for (const part of [implant, `${crown} × 3`, denture, "500,00", "300,00", "1.100,00"]) {
      expect(printed, part).toContain(squash(part));
    }
    // Three lines, not the one line that names all the kinds together.
    expect(printed).not.toContain(squash(`${implant}, ${crown}`));
    expect(timesIn(printed, "300,00")).toBe(2);

    // The declaration: a row per kind. The ceramics are beside the crowns alone; the wax
    // of the stage done for the whole job is beside every kind.
    await invoice.getByRole("button", { name: `Preuzmi izjavu uz račun ${invoiceNumber}` }).click();
    const numbering = dialogNamed(page, `Izjava uz račun ${invoiceNumber}`);
    await field(numbering, "Redni broj izjave").fill(
      String(100_000 + Math.floor(Math.random() * 700_000)),
    );
    const sheet = await download(page, button(numbering, "Preuzmi izjavu"));
    const words = await pdfText(sheet.bytes);
    const declared = squash(words);
    for (const part of [implant, `${crown} × 3`, denture]) {
      expect(declared, part).toContain(squash(part));
    }
    expect(timesIn(declared, `${ceramic.name}, LOT ${ceramic.lotNumber}`)).toBe(1);
    expect(timesIn(declared, `${wax.name}, LOT ${wax.lotNumber}`)).toBe(3);
    // "DA" is marked on each of the three rows.
    expect(words.split(" ").filter((word) => word === "X")).toHaveLength(3);

    // A purchase order the clinic made from that invoice (as it was done until
    // 2027-01-02): a line per kind as well, each with the job and the doctor, and the
    // same amounts.
    await oldInvoiceOrder(made.data?.id as string);
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinic);
    await dentistPage.goto("/doktor/racuni");
    const invoices = dentistPage.getByRole("region", { name: "Računi", exact: true });
    const order = await download(
      dentistPage,
      invoices.getByRole("button", { name: `Preuzmi narudžbenicu za račun ${invoiceNumber}` }),
    );
    const ordered = squash(await pdfText(order.bytes));
    const numbered = await owner.from("jobs").select("number").eq("id", jobId).single();
    const jobNumber = numbered.data?.number as string;
    for (const kind of [implant, `${crown} × 3`, denture]) {
      const line = `${kind}, posao ${jobNumber}, ${clinic.dentistName}`;
      expect(timesIn(ordered, line), line).toBe(1);
    }
    expect(ordered).not.toContain(squash(`${implant}, ${crown}`));
    expect(timesIn(ordered, "500,00")).toBe(1);
    expect(timesIn(ordered, "300,00")).toBe(2);
    expect(ordered).toContain(squash("1.100,00"));
    expect(ordered).not.toContain(squash(patient));

    await dentistPage.context().close();
    await page.context().close();
  });

  test("a doctor sends an inquiry for two kinds of work and changes them while it is open", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const crown = uniqueName("Keramička krunica", testInfo);
    const denture = uniqueName("Proteza", testInfo);
    const [crownId, dentureId] = await Promise.all([
      addWorkType(owner, crown),
      addWorkType(owner, denture),
    ]);
    const patient = uniqueName("Pacijent Probni", testInfo);

    const page = await freshWindow(browser);
    await signInDentist(page, dentist);
    await page.getByRole("main").getByRole("link", { name: "Novi upit" }).first().click();
    await expect(heading(page, "Novi upit")).toBeVisible();
    await chooseKind(page, 1, crown);
    await button(page, "Dodaj vrstu rada").click();
    await chooseKind(page, 2, denture, "2");
    await button(page, "Dalje").click();
    await field(page, "Ime pacijenta").fill(patient);
    await button(page, "Dalje").click();
    // The last step reads back every kind with its quantity.
    await expect(shown(page, "Korak 3 od 3")).toBeVisible();
    await expect(shown(page, `${crown}, ${denture} × 2`)).toBeVisible();
    await button(page, "Pošalji upit").click();

    await expect(page).toHaveURL(/\/doktor\/poslovi\/[0-9a-f-]{36}$/);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").at(-1) as string;
    await expect(shown(page, `${crown}, ${denture} × 2`).first()).toBeVisible();
    expect(await kindsOf(owner, jobId)).toEqual([
      { work_type_id: crownId, quantity: 1 },
      { work_type_id: dentureId, quantity: 2 },
    ]);

    // "Uredi upit" holds the same rows: the first kind is taken off.
    await button(page, "Uredi upit").click();
    const edit = dialogNamed(page, `Uredi upit ${patient}`);
    await expect(choice(kindRow(edit, 2), "Vrsta rada").locator("option:checked")).toHaveText(
      denture,
    );
    await expect(field(kindRow(edit, 2), "Količina")).toHaveValue("2");
    await button(edit, "Ukloni Vrsta rada 1").click();
    await expect(edit.getByRole("group", { name: /^Vrsta rada \d+$/ })).toHaveCount(1);
    await button(edit, "Spremi").click();
    await expect(edit).toHaveCount(0);
    await expect(shown(page, `${denture} × 2`).first()).toBeVisible();
    expect(await kindsOf(owner, jobId)).toEqual([{ work_type_id: dentureId, quantity: 2 }]);
    const first = await owner.from("jobs").select("work_type_id").eq("id", jobId).single();
    expect(first.data?.work_type_id).toBe(dentureId);

    // The laboratory reads the inquiry with its kinds.
    const lab = await ownerWindow(browser);
    await lab.goto(`/vlasnik/poslovi/${jobId}`);
    await expect(shown(lab, `${denture} × 2`).first()).toBeVisible();
    await lab.context().close();
    await page.context().close();
  });

  test("an employee who may create jobs chooses several kinds too, and a job of one kind asks nothing on 'Završi fazu'", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const { dentistName, clinicName } = await demoClinicNamed(owner);
    const { workTypeName, workTypeId, templateName } = await ownCatalogue(owner, testInfo);
    const second = uniqueName("Proteza", testInfo);
    const secondId = await addWorkType(owner, second);
    const senior = await newEmployee(owner, testInfo, "Senka");
    const allowed = await owner.rpc("set_job_creation", {
      p_profile_id: senior.id,
      p_allowed: true,
    });
    expect(allowed.error, "set_job_creation").toBeNull();
    const patient = uniqueName("Pacijent Probni", testInfo);

    const page = await freshWindow(browser);
    await signInEmployee(page, senior);
    await page.goto("/zaposlenik/novi-posao");
    await expect(heading(page, "Novi posao")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: clinicName });
    await choice(page, "Doktor").selectOption({ label: dentistName });
    await chooseKind(page, 1, workTypeName);
    await button(page, "Dodaj vrstu rada").click();
    await chooseKind(page, 2, second, "4");
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await field(page, "Ime pacijenta").fill(patient);
    await page.getByRole("button", { name: "Izradi posao" }).click();
    await expect(page).toHaveURL(/\/zaposlenik\/poslovi\/[0-9a-f-]{36}$/);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").pop() as string;
    await expect(shown(page, `${workTypeName}, ${second} × 4`).first()).toBeVisible();
    expect(await kindsOf(owner, jobId)).toEqual([
      { work_type_id: workTypeId, quantity: 1 },
      { work_type_id: secondId, quantity: 4 },
    ]);

    // A job of one kind: the form is the one it always was.
    const plain = await newProductionJob(owner, testInfo);
    const taken = await senior.api.rpc("take_stage", { p_stage_id: plain.stageIds[0] as string });
    expect(taken.error, "take_stage").toBeNull();
    await page.goto(`/zaposlenik/poslovi/${plain.id}/zavrsi`);
    await expect(heading(page, "Završi fazu")).toBeVisible();
    await expect(choice(page, "Vrsta rada ove faze")).toHaveCount(0);
    await field(page, "Napomena").fill("Gotovo, bez primjedbi.");
    await page.getByRole("checkbox", { name: "Nije korišten materijal" }).check();
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    const done = await owner
      .from("job_stages")
      .select("status, work_type_id")
      .eq("id", plain.stageIds[0] as string)
      .single();
    expect(done.data).toEqual({ status: "completed", work_type_id: null });

    await page.context().close();
  });
});

/** The shared demo clinic with its name, for a form that lists clinics. */
async function demoClinicNamed(owner: Awaited<ReturnType<typeof ownerApi>>) {
  const place = await demoClinic(owner);
  const clinic = await owner.from("clinics").select("name").eq("id", place.clinicId).single();
  expect(clinic.error, "the demo clinic").toBeNull();
  return { ...place, clinicName: clinic.data?.name as string };
}
