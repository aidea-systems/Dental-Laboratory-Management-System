import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  apiClient,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  uniqueName,
} from "./support/env";
import { addTemplate, demoClinic, ownCatalogue, ownerApi, TEST_PATIENT } from "./support/jobs";
import { rowOf, searchJobs, shownJobNumber } from "./support/screen";

// Phase 2: templates and jobs. Every "Done when" item of the phase has a test here:
//   - a job is created in under a minute with only the required fields;
//   - changing a template does not change existing jobs, and the reverse;
//   - 20 jobs created at once get 20 consecutive numbers;
//   - an employee API request cannot return patient data.
// The permission and numbering tests go around the application, straight to the API, the
// way a hand-written script would.
//
// All clinics, people and patients are invented.

const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const choice = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });
/** A stage's name. The field offers names already in use, which makes it a combo box. */
const stageName = (scope: Page | Locator, number: number) =>
  scope.getByRole("combobox", { name: "Naziv faze " + number, exact: true });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

/**
 * Text on the page that is on screen. Next.js keeps the pages visited earlier in the
 * document, hidden, and they hold the same words (a status, a clinic name).
 */
const shown = (page: Page, text: string | RegExp, exact = true) =>
  page.getByRole("main").getByText(text, { exact }).filter({ visible: true });

const JOB_NUMBER = /^JOB-\d{4,}$/;
const JOB_CARD_URL = /\/vlasnik\/poslovi\/[0-9a-f-]{36}$/;
const NO_SCREEN = "No screen involved: once is enough";

/** Chooses the option whose text contains `text` (a template is listed with its stage count). */
async function chooseContaining(select: Locator, text: string) {
  const value = await select.locator("option", { hasText: text }).first().getAttribute("value");
  expect(value, `an option containing "${text}"`).toBeTruthy();
  await select.selectOption(value as string);
}

/** The stages shown on a job card, as "name: status" (and the kind, when it is an approval). */
async function stagesOnCard(page: Page): Promise<string[]> {
  const list = page.getByRole("main").locator("ol").filter({ visible: true }).first();
  await expect(list).toBeVisible();
  const rows = await list.getByRole("listitem").all();
  return Promise.all(
    rows.map(async (row) =>
      (await row.locator("p").first().locator("> span").allInnerTexts()).join(": "),
    ),
  );
}

/** The number at the end of JOB-0012. */
const serial = (number: string) => Number(number.slice(4));

test.describe("the owner creates and manages jobs", () => {
  test.use({ storageState: authFile("owner") });

  test("a job is created in under a minute with only the required fields", async ({
    page,
  }, testInfo) => {
    const api = await ownerApi();
    const { dentistName } = await demoClinic(api);
    const { workTypeName, templateName } = await ownCatalogue(api, testInfo);

    await page.goto("/vlasnik/poslovi");
    await expect(heading(page, "Poslovi")).toBeVisible();

    const started = Date.now();
    await page.getByRole("link", { name: "Novi posao" }).click();
    await expect(heading(page, "Novi posao")).toBeVisible();

    // Four choices, the patient and one button. Nothing else is filled in.
    await choice(page, "Ordinacija").selectOption({ label: DEMO_CLINIC });
    await choice(page, "Doktor").selectOption({ label: dentistName });
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await field(page, "Ime pacijenta").fill(TEST_PATIENT);
    await page.getByRole("button", { name: "Izradi posao" }).click();

    await expect(page).toHaveURL(JOB_CARD_URL);
    await expect(heading(page, TEST_PATIENT)).toBeVisible();
    expect(await shownJobNumber(page)).toMatch(JOB_NUMBER);
    expect(Date.now() - started, "time to create a job").toBeLessThan(60_000);

    // The job is started at once and its first stage is active (SRS 4.1, Method B).
    await expect(shown(page, "ZAPOČETO")).toBeVisible();
    await expect(shown(page, "Normalno")).toBeVisible();
    await expect(shown(page, workTypeName)).toBeVisible();
    await expect(shown(page, DEMO_CLINIC)).toBeVisible();
    expect(await stagesOnCard(page)).toEqual([
      "Priprema: Slobodna",
      "Izrada: Na čekanju",
      "Kontrola: Na čekanju",
    ]);
    await expect(shown(page, "Bez roka")).toBeVisible();
    // Twice on the page: the job's title and the patient's box.
    await expect(shown(page, TEST_PATIENT).first()).toBeVisible();

    // The history says who created it and when.
    await expect(shown(page, "Posao je izrađen.")).toBeVisible();
    const stamp = String.raw`\d{2}\.\d{2}\.\d{4}\. \d{2}:\d{2}`;
    await expect(
      shown(page, new RegExp("^" + DEMO_ACCOUNTS.owner.fullName + " · " + stamp + "$")),
    ).toBeVisible();

    // Sections that have nothing behind them yet are not shown at all. (The two
    // conversations of a job arrived in Phase 7, its finances in Phase 11.)
    for (const future of ["Dokumenti", "Račun"]) {
      await expect(page.getByRole("main").getByRole("heading", { name: future })).toHaveCount(0);
    }
    // The job's finances are there and closed: the card holds no amount as it loads.
    await expect(page.getByRole("region", { name: "Financije posla" })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("€");

    // The job is on the list, and the form starts empty the next time.
    const number = await shownJobNumber(page);
    await page.getByRole("link", { name: "Svi poslovi" }).click();
    await searchJobs(page, number);
    await expect(rowOf(page, number)).toBeVisible();
    await page.getByRole("link", { name: "Novi posao" }).click();
    await expect(choice(page, "Vrsta rada")).toHaveValue("");
    await expect(choice(page, "Predložak izrade")).toHaveValue("");
  });

  test("the form says what is missing and keeps what was chosen", async ({ page }, testInfo) => {
    const api = await ownerApi();
    const { workTypeName } = await ownCatalogue(api, testInfo);

    await page.goto("/vlasnik/poslovi/novi");
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await field(page, "Opis posla (neobavezno)").fill("Krunica 16, boja A2");
    // A day that does not exist, and a date written the American way.
    await field(page, "Rok koji traži doktor (neobavezno)").fill("31.02.2027.");
    await field(page, "Očekivani završetak (neobavezno)").fill("03/18/2027");
    await page.getByRole("button", { name: "Izradi posao" }).click();

    // The button is at the bottom of a long form and the message at the top: it is brought
    // into view, clear of the bar fixed to the top of the page.
    await expect(alertWith(page, "Provjerite označena polja.")).toBeInViewport({ ratio: 1 });
    await expect(shown(page, /^Ovo nije ispravan datum\./)).toHaveCount(2);
    await expect(field(page, "Rok koji traži doktor (neobavezno)")).toHaveValue("31.02.2027.");
    await expect(field(page, "Očekivani završetak (neobavezno)")).toHaveValue("03/18/2027");
    await expect(shown(page, "Ovo polje je obavezno.").first()).toBeVisible();
    // Every job has a patient (the owner's decision of 2026-12-30).
    await expect(
      shown(page, "Upišite ime i prezime pacijenta. Svaki posao ima pacijenta."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/novi$/);
    await expect(choice(page, "Vrsta rada").locator("option:checked")).toHaveText(workTypeName);
    await expect(field(page, "Opis posla (neobavezno)")).toHaveValue("Krunica 16, boja A2");
  });

  test("everything about a job can be entered, shown and corrected", async ({ page }, testInfo) => {
    const api = await ownerApi();
    const { dentistName } = await demoClinic(api);
    const { workTypeName, templateName } = await ownCatalogue(api, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);

    await page.goto("/vlasnik/poslovi/novi");
    await choice(page, "Ordinacija").selectOption({ label: DEMO_CLINIC });
    await choice(page, "Doktor").selectOption({ label: dentistName });
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await choice(page, "Prioritet").selectOption({ label: "Visoki prioritet" });
    // Dates are typed the Croatian way; a date that is understood is tidied on leaving the field.
    await field(page, "Rok koji traži doktor (neobavezno)").fill("20.3.2027");
    await field(page, "Očekivani završetak (neobavezno)").fill("18.03.2027.");
    await expect(field(page, "Rok koji traži doktor (neobavezno)")).toHaveValue("20.03.2027.");
    await field(page, "Opis posla (neobavezno)").fill("Most 14-16");
    await field(page, "Uputa za laboratorij (neobavezno)").fill("Paziti na boju A2");
    await field(page, "Ime pacijenta").fill(patient);
    await field(page, "Oznaka pacijenta (neobavezno)").fill("REF-17");
    await field(page, "Opis slučaja (neobavezno)").fill("Proba za tjedan dana");
    await page.getByRole("button", { name: "Izradi posao" }).click();

    await expect(page).toHaveURL(JOB_CARD_URL);
    await expect(shown(page, "Visoki prioritet")).toBeVisible();
    // Dates are written the Croatian way; the deadline is the expected date (D12).
    await expect(shown(page, "20.03.2027.")).toHaveCount(1);
    await expect(shown(page, "18.03.2027.")).toHaveCount(2);
    // (The patient is there twice: the job is called by the name.)
    for (const text of ["Most 14-16", "Paziti na boju A2", patient, "REF-17"]) {
      await expect(shown(page, text).first()).toBeVisible();
    }
    await expect(shown(page, "Proba za tjedan dana")).toBeVisible();

    // Correct it: a new priority, no expected date, another patient reference.
    await page.getByRole("button", { name: "Uredi podatke" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("combobox", { name: "Prioritet" })).toHaveValue("high");
    const expected = dialog.getByRole("textbox", { name: "Očekivani završetak (neobavezno)" });
    await expect(expected).toHaveValue("18.03.2027.");
    await expect(
      dialog.getByRole("textbox", { name: "Rok koji traži doktor (neobavezno)" }),
    ).toHaveValue("20.03.2027.");
    await dialog.getByRole("combobox", { name: "Prioritet" }).selectOption({ label: "Hitno" });
    await expected.fill("");
    await dialog.getByRole("textbox", { name: "Oznaka pacijenta (neobavezno)" }).fill("REF-18");
    await dialog.getByRole("button", { name: "Spremi" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(shown(page, "Hitno")).toBeVisible();
    await expect(shown(page, "REF-18")).toBeVisible();
    // Without an expected date the deadline is the date the dentist asked for.
    await expect(shown(page, "20.03.2027.")).toHaveCount(2);
    await expect(shown(page, "18.03.2027.")).toHaveCount(0);
    // The history names what changed, without the values.
    await expect(shown(page, "Promijenjeno: očekivani završetak, prioritet.")).toBeVisible();
    await expect(shown(page, "Promijenjeni su podaci o pacijentu.")).toBeVisible();
    await expect(shown(page, "ZAPOČETO")).toBeVisible();
  });

  test("changing a template does not change existing jobs, and the reverse", async ({
    page,
  }, testInfo) => {
    const api = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(api);
    const { workTypeId, templateId, templateName } = await ownCatalogue(api, testInfo);
    const created = await api.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
    });
    expect(created.error).toBeNull();
    const jobUrl = `/vlasnik/poslovi/${created.data}`;

    // 1. Change the template: rename the second stage and remove the third.
    await page.goto(`/vlasnik/predlosci/${templateId}`);
    await expect(heading(page, templateName)).toBeVisible();
    await stageName(page, 2).fill("Izrada u cirkonu");
    await page.getByRole("button", { name: "Ukloni fazu 3" }).click();
    await expect(stageName(page, 3)).toHaveCount(0);
    await page.getByRole("button", { name: "Spremi predložak" }).click();
    await expect(page.getByText("Promjene su spremljene.").filter({ visible: true })).toBeVisible();

    // The job made earlier still has the three stages it was created with.
    await page.goto(jobUrl);
    expect(await stagesOnCard(page)).toEqual([
      "Priprema: Slobodna",
      "Izrada: Na čekanju",
      "Kontrola: Na čekanju",
    ]);

    // 2. Change the job: drop the last stage, add two, and make one an approval stage.
    await page.getByRole("button", { name: "Uredi faze" }).click();
    const dialog = page.getByRole("dialog");
    // The stage that is already active is listed, but cannot be edited.
    await expect(dialog.getByText("1. Priprema")).toBeVisible();
    await expect(stageName(dialog, 1)).toHaveCount(0);
    await expect(stageName(dialog, 2)).toHaveValue("Izrada");
    await dialog.getByRole("button", { name: "Ukloni fazu 3" }).click();
    await dialog.getByRole("button", { name: "Dodaj fazu" }).click();
    await stageName(dialog, 3).fill("Proba kod doktora");
    await dialog
      .getByRole("combobox", { name: "Vrsta faze 3", exact: true })
      .selectOption({ label: "Odobrenje prototipa" });
    await dialog.getByRole("button", { name: "Dodaj fazu" }).click();
    await stageName(dialog, 4).fill("Poliranje");
    await dialog.getByRole("button", { name: "Pomakni fazu 4 gore" }).click();
    await dialog.getByRole("button", { name: "Spremi faze" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(shown(page, "Poliranje")).toBeVisible();
    expect(await stagesOnCard(page)).toEqual([
      "Priprema: Slobodna",
      "Izrada: Na čekanju",
      "Poliranje: Na čekanju",
      "Proba kod doktora: Na čekanju: Odobrenje prototipa",
    ]);
    await expect(shown(page, "Promijenjene su faze koje još nisu počele.")).toBeVisible();

    // The template is exactly as it was saved in step 1.
    await page.goto(`/vlasnik/predlosci/${templateId}`);
    await expect(stageName(page, 1)).toHaveValue("Priprema");
    await expect(stageName(page, 2)).toHaveValue("Izrada u cirkonu");
    await expect(stageName(page, 3)).toHaveCount(0);

    // And a job made from it now gets the template's present stages.
    const second = await api.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
    });
    expect(second.error).toBeNull();
    await page.goto(`/vlasnik/poslovi/${second.data}`);
    expect(await stagesOnCard(page)).toEqual([
      "Priprema: Slobodna",
      "Izrada u cirkonu: Na čekanju",
    ]);
  });

  test("jobs are listed by priority, then by the nearest deadline, with no deadline last", async ({
    page,
  }, testInfo) => {
    const api = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(api);
    const { workTypeId, templateId, workTypeName } = await ownCatalogue(api, testInfo);

    // Created in an order that is not the expected one.
    const wanted: [label: string, priority: string, expected: string | null][] = [
      ["normal with a deadline", "normal", "2027-01-05"],
      ["urgent without a deadline", "urgent", null],
      ["high, later", "high", "2027-06-01"],
      ["urgent, later", "urgent", "2027-04-10"],
      ["high without a deadline", "high", null],
      ["urgent, sooner", "urgent", "2027-04-02"],
      ["high, sooner", "high", "2027-05-01"],
    ];
    const numbers = new Map<string, string>();
    for (const [label, priority, expected] of wanted) {
      const created = await api.rpc("create_job", {
        p_clinic_id: clinicId,
        p_dentist_id: dentistId,
        p_work_type_id: workTypeId,
        p_template_id: templateId,
        p_patient_name: TEST_PATIENT,
        p_priority: priority,
        ...(expected ? { p_expected_date: expected } : {}),
      });
      expect(created.error, label).toBeNull();
      const job = await api.from("jobs").select("number").eq("id", created.data).single();
      numbers.set(label, job.data?.number as string);
    }

    // The list is shared by every test and comes in pages: this one looks at its own
    // type of work, which leaves the usual order as it is.
    await page.goto(`/vlasnik/poslovi?vrsta=${workTypeId}`);
    const rows = page.getByRole("main").getByRole("listitem").filter({ hasText: workTypeName });
    await expect(rows).toHaveCount(wanted.length);
    // A row begins with the patient; the job's number is beside the name.
    const listed = await Promise.all(
      (await rows.all()).map(async (row) => /JOB-\d+/.exec(await row.innerText())?.[0]),
    );

    expect(listed).toEqual(
      [
        "urgent, sooner",
        "urgent, later",
        "urgent without a deadline",
        "high, sooner",
        "high, later",
        "high without a deadline",
        "normal with a deadline",
      ].map((label) => numbers.get(label)),
    );

    // Priority is said in words, never by colour alone; "Normalno" is not repeated on every row.
    await expect(rows.first().getByText("Hitno", { exact: true })).toBeVisible();
    await expect(rows.first()).toContainText("Rok: 02.04.2027.");
    await expect(rows.nth(2).getByText("Bez roka")).toBeVisible();
    // On a card "Normalno" is left out; in the table of a wide screen (1536 px and more)
    // the column says it.
    const normal = rows.last().getByText("Normalno").filter({ visible: true });
    await expect(normal).toHaveCount(0);
    if (testInfo.project.name === "desktop") {
      await page.setViewportSize({ width: 1600, height: 900 });
      await expect(normal).toHaveCount(1);
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await expect(rows.last()).toContainText("Faza: Priprema");
  });
});

test.describe("the owner manages templates and work types", () => {
  test.use({ storageState: authFile("owner") });

  test("a template is built, reordered, saved, copied and switched off", async ({
    page,
  }, testInfo) => {
    const name = uniqueName("All-on-4", testInfo);

    await page.goto("/vlasnik/predlosci");
    await page.getByRole("link", { name: "Novi predložak" }).click();
    await expect(heading(page, "Novi predložak")).toBeVisible();

    // Saving an empty template explains what is missing.
    await page.getByRole("button", { name: "Spremi predložak" }).click();
    await expect(alertWith(page, "Provjerite označena polja.")).toBeVisible();
    await expect(alertWith(page, "Dodajte barem jednu fazu.")).toBeVisible();

    await field(page, "Naziv predloška").fill(name);
    await field(page, "Opis (neobavezno)").fill("Rad na četiri implantata");
    for (const [index, stage] of ["Priprema", "Izrada prototipa", "Odobrenje"].entries()) {
      await page.getByRole("button", { name: "Dodaj fazu" }).click();
      // The cursor is already in the new stage's name.
      await expect(stageName(page, index + 1)).toBeFocused();
      await page.keyboard.type(stage);
    }
    await choice(page, "Vrsta faze 3").selectOption({ label: "Odobrenje prototipa" });

    // Reorder: the approval moves up, then back down.
    await page.getByRole("button", { name: "Pomakni fazu 3 gore" }).click();
    await expect(stageName(page, 2)).toHaveValue("Odobrenje");
    await expect(choice(page, "Vrsta faze 2")).toHaveValue("prototype_approval");
    await expect(stageName(page, 3)).toHaveValue("Izrada prototipa");
    await page.getByRole("button", { name: "Pomakni fazu 2 dolje" }).click();
    await expect(stageName(page, 3)).toHaveValue("Odobrenje");
    await expect(page.getByRole("button", { name: "Pomakni fazu 1 gore" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Pomakni fazu 3 dolje" })).toBeDisabled();

    // A stage without a name is pointed out, and nothing typed is lost.
    await page.getByRole("button", { name: "Dodaj fazu" }).click();
    await page.getByRole("button", { name: "Spremi predložak" }).click();
    await expect(alertWith(page, "Svaka faza mora imati naziv")).toBeVisible();
    await expect(shown(page, "Upišite naziv faze.")).toHaveCount(1);
    await expect(field(page, "Naziv predloška")).toHaveValue(name);
    await expect(choice(page, "Vrsta faze 3")).toHaveValue("prototype_approval");
    await expect(stageName(page, 2)).toHaveValue("Izrada prototipa");
    await page.getByRole("button", { name: "Ukloni fazu 4" }).click();

    await page.getByRole("button", { name: "Spremi predložak" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/predlosci$/);
    const listed = page.getByRole("link", { name: new RegExp(name) });
    await expect(listed).toContainText("3 faze");
    await expect(listed).toContainText("Rad na četiri implantata");

    // "Novi predložak" starts empty the next time.
    await page.getByRole("link", { name: "Novi predložak" }).click();
    await expect(field(page, "Naziv predloška")).toHaveValue("");
    await expect(stageName(page, 1)).toHaveCount(0);
    await page.getByRole("link", { name: "Svi predlošci" }).click();

    // Open it again: everything is as it was saved.
    await listed.click();
    await expect(heading(page, name)).toBeVisible();
    await expect(stageName(page, 1)).toHaveValue("Priprema");
    await expect(stageName(page, 2)).toHaveValue("Izrada prototipa");
    await expect(stageName(page, 3)).toHaveValue("Odobrenje");
    await expect(choice(page, "Vrsta faze 3")).toHaveValue("prototype_approval");
    const originalUrl = page.url();

    // Copy it under a new name; a name that is taken is refused inside the dialog.
    await page.getByRole("button", { name: "Kopiraj" }).click();
    const dialog = page.getByRole("dialog");
    const copyName = dialog.getByRole("textbox", { name: "Naziv novog predloška" });
    await expect(copyName).toHaveValue(`${name} (kopija)`);
    await copyName.fill(name.toUpperCase());
    await dialog.getByRole("button", { name: "Izradi kopiju" }).click();
    await expect(dialog.getByText("Predložak s tim nazivom već postoji")).toBeVisible();
    await copyName.fill(`${name} brzi`);
    await dialog.getByRole("button", { name: "Izradi kopiju" }).click();

    await expect(heading(page, `${name} brzi`)).toBeVisible();
    expect(page.url()).not.toBe(originalUrl);
    await expect(stageName(page, 3)).toHaveValue("Odobrenje");
    await expect(choice(page, "Vrsta faze 3")).toHaveValue("prototype_approval");

    // Change the copy; the original stays as it was.
    await page.getByRole("button", { name: "Ukloni fazu 2" }).click();
    await page.getByRole("button", { name: "Spremi predložak" }).click();
    await expect(page.getByText("Promjene su spremljene.").filter({ visible: true })).toBeVisible();
    await page.goto(originalUrl);
    await expect(stageName(page, 2)).toHaveValue("Izrada prototipa");
    await expect(stageName(page, 3)).toHaveValue("Odobrenje");

    // Switched off: it is marked, and no longer offered for a new job.
    await page.getByRole("button", { name: "Deaktiviraj" }).click();
    await expect(shown(page, "Neaktivan")).toBeVisible();
    await page.goto("/vlasnik/poslovi/novi");
    const offered = choice(page, "Predložak izrade").locator("option");
    await expect(offered.filter({ hasText: `${name} brzi` })).toHaveCount(1);
    await expect(offered.filter({ hasText: `${name} (` })).toHaveCount(0);

    await page.goto(originalUrl);
    await page.getByRole("button", { name: "Aktiviraj" }).click();
    await expect(page.getByRole("button", { name: "Deaktiviraj" })).toBeVisible();
  });

  test("the editor suggests stage names that are already in use", async ({ page }, testInfo) => {
    const api = await ownerApi();
    const stage = uniqueName("Glodanje", testInfo);
    await addTemplate(api, uniqueName("Predložak", testInfo), [stage]);

    await page.goto("/vlasnik/predlosci/novi");
    await page.getByRole("button", { name: "Dodaj fazu" }).click();
    const listId = await stageName(page, 1).getAttribute("list");
    expect(listId).toBeTruthy();
    await expect(page.locator(`[id="${listId}"] option[value="${stage}"]`)).toHaveCount(1);
  });

  test("work types are added, renamed and switched off", async ({ page }, testInfo) => {
    const name = uniqueName("Inlay", testInfo);
    const nameField = () =>
      page.getByRole("dialog").getByRole("textbox", { name: "Naziv vrste rada" });
    const save = () => page.getByRole("dialog").getByRole("button", { name: "Spremi" }).click();

    await page.goto("/vlasnik/vrste-radova");
    await expect(heading(page, "Vrste radova")).toBeVisible();

    await page.getByRole("button", { name: "Nova vrsta rada" }).click();
    await save();
    await expect(page.getByRole("dialog").getByText("Ovo polje je obavezno.")).toBeVisible();
    await nameField().fill(name);
    await save();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const row = page.getByRole("listitem").filter({ hasText: name });
    await expect(row).toBeVisible();

    // The same name again, in other capitals, is refused where the person is looking.
    await page.getByRole("button", { name: "Nova vrsta rada" }).click();
    await nameField().fill(name.toUpperCase());
    await save();
    await expect(
      page.getByRole("dialog").getByText("Vrsta rada s tim nazivom već postoji"),
    ).toBeVisible();
    await expect(nameField()).toHaveValue(name.toUpperCase());
    await page.getByRole("dialog").getByRole("button", { name: "Odustani" }).click();

    await row.getByRole("button", { name: "Preimenuj" }).click();
    await expect(nameField()).toHaveValue(name);
    await nameField().fill(`${name} keramika`);
    await save();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const renamed = page.getByRole("listitem").filter({ hasText: `${name} keramika` });
    await expect(renamed).toBeVisible();

    // Offered for a new job while active, not after it is switched off.
    await page.goto("/vlasnik/poslovi/novi");
    await expect(choice(page, "Vrsta rada").locator("option", { hasText: name })).toHaveText(
      `${name} keramika`,
    );

    await page.goto("/vlasnik/vrste-radova");
    await renamed.getByRole("button", { name: "Deaktiviraj" }).click();
    await expect(renamed.getByText("Neaktivna", { exact: true })).toBeVisible();
    await page.goto("/vlasnik/poslovi/novi");
    await expect(choice(page, "Vrsta rada").locator("option", { hasText: name })).toHaveCount(0);

    await page.goto("/vlasnik/vrste-radova");
    await renamed.getByRole("button", { name: "Aktiviraj" }).click();
    await expect(renamed.getByRole("button", { name: "Deaktiviraj" })).toBeVisible();
  });
});

test.describe("job numbers", () => {
  test("20 jobs created at once get 20 consecutive numbers", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const api = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(api);
    const { workTypeId, templateId } = await ownCatalogue(api, testInfo);

    // Twenty separate requests at the same moment, as twenty browser tabs would send them.
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        api.rpc("create_job", {
          p_clinic_id: clinicId,
          p_dentist_id: dentistId,
          p_work_type_id: workTypeId,
          p_template_id: templateId,
          p_patient_name: TEST_PATIENT,
        }),
      ),
    );
    for (const result of results) expect(result.error).toBeNull();
    const ids = results.map((result) => result.data as string);
    expect(new Set(ids).size).toBe(20);

    const mine = await api.from("jobs").select("number").in("id", ids);
    expect(mine.error).toBeNull();
    const values = (mine.data ?? []).map((job) => {
      expect(job.number).toMatch(JOB_NUMBER);
      return serial(job.number as string);
    });
    expect(new Set(values).size, "20 different numbers").toBe(20);

    // Other tests create jobs at the same time, so these twenty need not be neighbours. What
    // must hold is that the series has no gap and no repeat anywhere between the lowest and
    // the highest of them.
    const lowest = Math.min(...values);
    const highest = Math.max(...values);
    const all = await api.from("jobs").select("number");
    expect(all.error).toBeNull();
    const between = (all.data ?? [])
      .map((job) => serial(job.number as string))
      .filter((value) => value >= lowest && value <= highest)
      .sort((a, b) => a - b);
    expect(between).toEqual(Array.from({ length: highest - lowest + 1 }, (_, i) => lowest + i));
    expect(highest - lowest, "at least the twenty of this test").toBeGreaterThanOrEqual(19);
  });

  test("a job that is refused does not use up a number, and nobody can pick one", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const api = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(api);
    const { workTypeId, templateId } = await ownCatalogue(api, testInfo);

    const refused = await api.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
      p_description: "x".repeat(4001),
    });
    expect(refused.error).not.toBeNull();

    const forged = await api.from("jobs").insert({
      number: "JOB-0000",
      clinic_id: clinicId,
      dentist_id: dentistId,
      work_type_id: workTypeId,
      status: "started",
    });
    expect(forged.error?.code).toBe("42501");
    const counter = await api.from("counters").select("*");
    expect(counter.error !== null || counter.data?.length === 0).toBe(true);

    // Every number from the first job to the latest is in use: no gaps anywhere.
    const all = await api.from("jobs").select("number");
    expect(all.error).toBeNull();
    const values = (all.data ?? [])
      .map((job) => serial(job.number as string))
      .sort((a, b) => a - b);
    expect(values.length).toBeGreaterThan(0);
    expect(values).toEqual(Array.from({ length: values.length }, (_, i) => (values[0] ?? 1) + i));
  });
});

test.describe("who can read what, asked straight from the API", () => {
  test("an employee API request cannot return patient data", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const owner = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(owner);
    const { workTypeId, templateId } = await ownCatalogue(owner, testInfo);
    const secret = uniqueName("Pacijent Tajni", testInfo);
    const instruction = uniqueName("Uputa", testInfo);

    const created = await owner.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_description: "Krunica 16",
      p_lab_instruction: instruction,
      p_patient_name: secret,
      p_patient_reference: `REF ${secret}`,
      p_case_description: `Slučaj ${secret}`,
    });
    expect(created.error).toBeNull();
    const jobId = created.data as string;
    // A later change of patient data must not leak either.
    const changed = await owner.rpc("update_job", {
      p_job_id: jobId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_priority: "urgent",
      p_description: "Krunica 16",
      p_lab_instruction: instruction,
      p_patient_name: `${secret} Drugi`,
      p_patient_reference: `REF ${secret}`,
      p_case_description: `Slučaj ${secret}`,
    });
    expect(changed.error).toBeNull();

    const employee = await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD);

    // The employee does see the job: it is in production. So the checks below are not
    // passing merely because nothing at all comes back.
    const job = await employee.from("jobs").select("*").eq("id", jobId);
    expect(job.error).toBeNull();
    expect(job.data).toHaveLength(1);
    expect(job.data?.[0]?.priority).toBe("urgent");
    expect(Object.keys(job.data?.[0] ?? {}).filter((key) => /patient|case/.test(key))).toEqual([]);
    const theirInstruction = await employee
      .from("job_lab_instructions")
      .select("instruction")
      .eq("job_id", jobId);
    expect(theirInstruction.data).toEqual([{ instruction }]);
    const theirStages = await employee.from("job_stages").select("name").eq("job_id", jobId);
    expect(theirStages.data).toHaveLength(3);

    // Every way of asking for patient data gives nothing.
    const direct = await employee.from("job_patient_data").select("*");
    expect(direct.error !== null || direct.data?.length === 0, "the table itself").toBe(true);
    const byJob = await employee.from("job_patient_data").select("*").eq("job_id", jobId);
    expect(byJob.error !== null || byJob.data?.length === 0, "by job id").toBe(true);
    const embedded = await employee.from("jobs").select("*, job_patient_data(*)").eq("id", jobId);
    expect(embedded.error).toBeNull();
    expect(embedded.data).toHaveLength(1);
    expect(JSON.stringify(embedded.data)).not.toContain(secret);
    const reverse = await employee.from("job_patient_data").select("*, jobs(*)");
    expect(reverse.error !== null || reverse.data?.length === 0, "from the other side").toBe(true);
    // The one thing of a patient an employee is given is the name, which is what the job
    // is called (the owner, 2027-01-01), from a function that returns nothing else.
    const named = await employee.rpc("job_patient_names", { p_job_ids: [jobId] });
    expect(named.data).toEqual([
      { job_id: jobId, job_number: job.data?.[0]?.number, patient_name: `${secret} Drugi` },
    ]);

    // Nothing else the employee can read carries it: not the history, not the audit log.
    for (const table of ["jobs", "job_stages", "job_events", "job_lab_instructions", "audit_log"]) {
      const everything = await employee.from(table).select("*");
      expect(JSON.stringify(everything.data ?? []), table).not.toContain(secret);
    }
    const history = await employee.from("job_events").select("type").eq("job_id", jobId);
    expect((history.data ?? []).map((event) => event.type).sort()).toEqual([
      "job.created",
      "job.updated",
    ]);
    const audit = await employee.from("audit_log").select("id");
    expect(audit.error !== null || audit.data?.length === 0, "audit log").toBe(true);

    // And the employee can neither create a job nor change one.
    const create = await employee.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
    });
    expect(create.error?.message).toBe("not_allowed");
    const update = await employee.rpc("update_job", {
      p_job_id: jobId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_priority: "normal",
    });
    expect(update.error?.message).toBe("not_allowed");
    const stages = await employee.rpc("save_job_stages", { p_job_id: jobId, p_stages: [] });
    expect(stages.error?.message).toBe("not_allowed");
    const write = await employee
      .from("job_patient_data")
      .update({ patient_name: "Upisao zaposlenik" })
      .eq("job_id", jobId);
    expect(write.error?.code).toBe("42501");
    const priority = await employee.from("jobs").update({ priority: "normal" }).eq("id", jobId);
    expect(priority.error?.code).toBe("42501");

    // The owner still sees everything, unchanged.
    const kept = await owner.from("job_patient_data").select("patient_name").eq("job_id", jobId);
    expect(kept.data).toEqual([{ patient_name: `${secret} Drugi` }]);
  });

  test("a dentist reads their clinic's jobs and patients, nothing internal to the laboratory", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const owner = await ownerApi();
    const { clinicId, dentistId } = await demoClinic(owner);
    const { workTypeId, templateId } = await ownCatalogue(owner, testInfo);
    const secret = uniqueName("Pacijent Doktorov", testInfo);
    const instruction = uniqueName("Interna uputa", testInfo);

    // One job for the dentist's clinic, one for a clinic they do not belong to.
    const created = await owner.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_lab_instruction: instruction,
      p_patient_name: secret,
    });
    expect(created.error).toBeNull();
    const otherClinic = await owner
      .from("clinics")
      .insert({ name: uniqueName("Ordinacija Druga", testInfo) })
      .select("id")
      .single();
    expect(otherClinic.error).toBeNull();
    const otherDentist = await owner
      .from("dentists")
      .insert({ clinic_id: otherClinic.data?.id, full_name: "Doktor Drugi" })
      .select("id")
      .single();
    expect(otherDentist.error).toBeNull();
    const foreign = await owner.rpc("create_job", {
      p_clinic_id: otherClinic.data?.id,
      p_dentist_id: otherDentist.data?.id,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: `${secret} Tuđi`,
    });
    expect(foreign.error).toBeNull();

    const dentist = await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);

    const own = await dentist.from("jobs").select("id, current_stage_name").eq("id", created.data);
    expect(own.data).toEqual([{ id: created.data, current_stage_name: "Priprema" }]);
    const patient = await dentist
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", created.data);
    expect(patient.data).toEqual([{ patient_name: secret }]);

    // Nothing of the other clinic, even when asked for by id.
    const theirs = await dentist.from("jobs").select("id").eq("id", foreign.data);
    expect(theirs.data).toEqual([]);
    const theirPatient = await dentist
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", foreign.data);
    expect(theirPatient.data).toEqual([]);
    const everyJob = await dentist.from("jobs").select("clinic_id");
    expect(new Set((everyJob.data ?? []).map((job) => job.clinic_id))).toEqual(new Set([clinicId]));
    const everyPatient = await dentist.from("job_patient_data").select("patient_name");
    expect(JSON.stringify(everyPatient.data ?? [])).not.toContain("Tuđi");

    // Nothing internal to the laboratory: no instruction, no stages, no history, no templates.
    for (const table of [
      "job_lab_instructions",
      "job_stages",
      "job_events",
      "production_templates",
      "template_stages",
      "audit_log",
    ]) {
      const rows = await dentist.from(table).select("*");
      expect(rows.error !== null || rows.data?.length === 0, table).toBe(true);
    }
    const everything = await dentist
      .from("jobs")
      .select("*, job_lab_instructions(*), job_stages(*)");
    expect(JSON.stringify(everything.data ?? [])).not.toContain(instruction);

    const create = await dentist.rpc("create_job", {
      p_clinic_id: clinicId,
      p_dentist_id: dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
    });
    expect(create.error?.message).toBe("not_allowed");
  });

  test("the accountant and a dentist waiting for approval read nothing about jobs", async () => {
    test.skip(test.info().project.name !== "desktop", NO_SCREEN);

    for (const account of [DEMO_ACCOUNTS.accountant, DEMO_ACCOUNTS.pending]) {
      const api = await apiSignIn(account.email, DEMO_PASSWORD);
      for (const table of [
        "work_types",
        "production_templates",
        "template_stages",
        "jobs",
        "job_patient_data",
        "job_lab_instructions",
        "job_stages",
        "job_events",
      ]) {
        const rows = await api.from(table).select("*");
        expect(rows.error !== null || rows.data?.length === 0, `${account.email}: ${table}`).toBe(
          true,
        );
      }
    }

    // Not signed in at all: refused outright.
    const anonymous = await apiClient().from("jobs").select("*");
    expect(anonymous.error).not.toBeNull();
  });
});

test.describe("other roles", () => {
  for (const role of ["employee", "dentist", "accountant"] as const) {
    test.describe(role, () => {
      test.use({ storageState: authFile(role) });

      test("cannot open the owner's job, template and work type pages", async ({ page }) => {
        for (const address of [
          "/vlasnik/poslovi",
          "/vlasnik/poslovi/novi",
          "/vlasnik/predlosci",
          "/vlasnik/predlosci/novi",
          "/vlasnik/vrste-radova",
          "/vlasnik/vise",
        ]) {
          await page.goto(address);
          await expect(page).not.toHaveURL(/\/vlasnik/);
        }
      });
    });
  }
});
