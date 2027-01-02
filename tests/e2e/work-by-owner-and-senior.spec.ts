import { expect, test } from "@playwright/test";
import { authFile, DEMO_ACCOUNTS, DEMO_CLINIC, uniqueEmail, uniqueName } from "./support/env";
import {
  completeStage,
  demoClinic,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newProductionJob,
  ownCatalogue,
  ownerApi,
  stagesOf,
  type OwnEmployee,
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
  navLink,
  rowOf,
  shown,
  signInEmployee,
  statusWith,
} from "./support/screen";

// The owner's words of 2027-01-01:
//
//   - "worker in laboratory needs to see patient name, in UI wherever its JOB-XXXX change
//     it to patient name"
//   - "when someone chooses zaposlenik in dropdown make checkbox appear on the bottom
//     'Moze kreirati poslove' ... that worker can create jobs (same as owner)"
//   - "add calendar to workers sidebar (all unfinished jobs)"
//   - "add button on screen owner-poslovi-posao thats called 'posao skraceno' that exports
//     pdf file from 'podaci' and 'pacijent' boxes"
//   - "owner can take posao himself and then finish phase"
//
// Every name here is invented; the patients do not exist.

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

test.describe("the owner works as well", () => {
  test.use({ storageState: authFile("owner") });

  test("the owner takes a free stage, and gives the next one to themself", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const me = (await owner.auth.getUser()).data.user?.id;
    const patient = uniqueName("Pacijentica Izmišljena", testInfo);
    const job = await newProductionJob(owner, testInfo, { patientName: patient });

    // The job is called by its patient, with the number beside.
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(heading(page, patient)).toBeVisible();
    await expect(heading(page, job.number)).toBeVisible();

    // One press, as an employee takes a job.
    await button(page, "Preuzmi Priprema").click();
    await expect(statusWith(page, "Posao je vaš.")).toBeVisible();
    const taken = await stagesOf(owner, job.id);
    expect(taken[0]).toMatchObject({ status: "in_progress", assignee_id: me });
    await expect(button(page, "Preuzmi Priprema")).toHaveCount(0);
    // The history of who had the stage names the owner.
    await expect(page.getByRole("main")).toContainText(DEMO_ACCOUNTS.owner.fullName);

    // The owner finishes it (the button was there before: the owner completes any stage).
    await completeStage(owner, job.stageIds[0] as string);
    await page.reload();

    // The next stage can be given to an employee or to the owner: "Dodijeli" names the
    // owner too.
    await button(page, "Dodijeli Izrada").click();
    const dialog = dialogNamed(page, "Dodijeli fazu „Izrada“");
    await chooseContaining(choice(dialog, "Zaposlenik"), `${DEMO_ACCOUNTS.owner.fullName} (vi)`);
    await button(dialog, "Dodijeli").click();
    await expect(statusWith(page, "Faza je dodijeljena.")).toBeVisible();
    const given = await stagesOf(owner, job.id);
    expect(given[1]).toMatchObject({ status: "in_progress", assignee_id: me });

    // Nobody is told about their own doing.
    const told = await owner
      .from("notifications")
      .select("type")
      .eq("job_id", job.id)
      .eq("type", "stage_assigned");
    expect(told.data ?? []).toEqual([]);
  });

  test("'Posao skraćeno' saves a PDF of the job's data and its patient", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const patient = uniqueName("Šćepić Đurđa", testInfo);
    const job = await newClinicJob(owner, testInfo, dentist, {
      patientName: patient,
      expectedDate: "2031-10-14",
      description: "Most 14–16, boja A2.",
      labInstruction: "Uputa samo za laboratorij.",
    });

    await page.goto(`/vlasnik/poslovi/${job.id}`);
    const saved = await download(page, button(page, "Posao skraćeno"));
    expect(saved.name).toBe(`Posao-${job.number}.pdf`);
    expect(saved.bytes.subarray(0, 5).toString()).toBe("%PDF-");

    const text = await pdfText(saved.bytes);
    // The two boxes: "Pregled" and "Pacijent".
    for (const part of [
      patient,
      "Izrađeno ",
      "Pregled",
      dentist.clinicName,
      "14.10.2031.",
      "Most 14–16, boja A2.",
      "Pacijent",
      "Ime pacijenta",
    ]) {
      expect(text, part).toContain(part);
    }
    // Nothing of the other boxes: no stage, no instruction for the laboratory, no money.
    // And no job number (the owner, 2027-01-02): it is in the file's name alone.
    for (const part of ["Priprema", "Kontrola", "Uputa samo za laboratorij.", "€", job.number]) {
      expect(text, part).not.toContain(part);
    }
  });
});

test.describe("a senior employee creates jobs", () => {
  test("the checkbox is offered for an employee only, and the invited person gets the right", async ({
    browser,
  }, testInfo) => {
    const email = uniqueEmail("seniorka", testInfo);
    const name = uniqueName("Zaposlenica Starija", testInfo);
    const password = "Zaposlenik-proba-1";

    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const owner = await ownerContext.newPage();
    await owner.goto("/vlasnik/korisnici");
    await owner.getByRole("button", { name: "Pozovi korisnika" }).click();
    const form = owner.getByRole("dialog", { name: "Pozovi korisnika" });

    // The box is there for "Zaposlenik" and gone for "Računovodstvo".
    await choice(form, "Uloga").selectOption({ label: "Računovodstvo" });
    await expect(form.getByRole("checkbox", { name: "Može kreirati poslove" })).toHaveCount(0);
    await choice(form, "Uloga").selectOption({ label: "Zaposlenik" });
    const box = form.getByRole("checkbox", { name: "Može kreirati poslove" });
    await expect(box).not.toBeChecked();
    await box.check();

    await form.getByLabel("Ime i prezime").fill(name);
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    const linkDialog = owner.getByRole("dialog", { name: "Pozivnica je spremna" });
    const link = await linkDialog.getByLabel("Poveznica").inputValue();
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();

    // The invited person accepts, and "Novi posao" is in their menu.
    const invited = await freshWindow(browser);
    await invited.goto(link);
    await invited.getByLabel("Lozinka", { exact: true }).fill(password);
    await invited.getByLabel("Ponovite lozinku").fill(password);
    await invited.getByRole("button", { name: "Izradi račun" }).click();
    await expect(invited).toHaveURL(/\/zaposlenik$/);
    await expect(
      invited
        .getByRole("main")
        .getByRole("link", { name: /Novi posao/ })
        .or(navLink(invited, "Novi posao"))
        .first(),
    ).toBeVisible();

    // The owner's list says so.
    await owner.reload();
    const row = owner.getByRole("listitem").filter({ hasText: email }).first();
    await expect(row).toContainText("Može kreirati poslove");

    await ownerContext.close();
    await invited.context().close();
  });

  test("an employee with the right opens a job on the owner's form; without it there is no such page", async ({
    browser,
  }, testInfo) => {
    const owner = await ownerApi();
    const { dentistName } = await demoClinic(owner);
    const { workTypeName, templateName } = await ownCatalogue(owner, testInfo);
    const senior: OwnEmployee = await newEmployee(owner, testInfo, "Senka");
    const patient = uniqueName("Pacijent Izmišljeni", testInfo);

    // Without the right: no item in the menu, no page, and the database refuses.
    const page = await freshWindow(browser);
    await signInEmployee(page, senior);
    await expect(navLink(page, "Novi posao")).toHaveCount(0);
    await page.goto("/zaposlenik/novi-posao");
    await expect(page.getByText("Stranica ne postoji")).toBeVisible();
    const lists = await senior.api.rpc("job_form_options");
    expect(lists.error?.message).toBe("not_allowed");

    // The owner's switch on "Korisnici".
    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto("/vlasnik/korisnici");
    await button(ownerPage, `Dopusti kreiranje poslova ${senior.name}`).click();
    await expect(statusWith(ownerPage, "Zaposlenik sada može kreirati poslove.")).toBeVisible();

    // The same form as the owner's "Novi posao".
    await page.goto("/zaposlenik/novi-posao");
    await expect(heading(page, "Novi posao")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: DEMO_CLINIC });
    await choice(page, "Doktor").selectOption({ label: dentistName });
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await field(page, "Ime pacijenta").fill(patient);
    await page.getByRole("button", { name: "Izradi posao" }).click();

    // The new job opens as the employee's own page of it, called by its patient.
    await expect(page).toHaveURL(/\/zaposlenik\/poslovi\/[0-9a-f-]{36}$/);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").pop() as string;
    const made = await owner.from("jobs").select("status, created_by").eq("id", jobId).single();
    expect(made.data).toEqual({ status: "started", created_by: senior.id });

    // The right is taken away: the page is gone and the database refuses again.
    await button(ownerPage, `Ukloni kreiranje poslova ${senior.name}`).click();
    await expect(statusWith(ownerPage, "Zaposlenik više ne može kreirati poslove.")).toBeVisible();
    await page.goto("/zaposlenik/novi-posao");
    await expect(page.getByText("Stranica ne postoji")).toBeVisible();
    expect((await senior.api.rpc("job_form_options")).error?.message).toBe("not_allowed");

    await ownerContext.close();
    await page.context().close();
  });
});

test.describe("the employees' calendar", () => {
  test("every job in production is on its day, called by its patient, with no time of day", async ({
    browser,
  }, testInfo) => {
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const patient = uniqueName("Pacijent Kalendarski", testInfo);
    // A month of this test's own kind: far ahead, where the other tests put nothing.
    const job = await newClinicJob(owner, testInfo, dentist, {
      patientName: patient,
      expectedDate: "2033-03-16",
    });
    const finished = await newClinicJob(owner, testInfo, dentist, {
      patientName: uniqueName("Pacijent Gotovi", testInfo),
      expectedDate: "2033-03-17",
      stageNames: ["Jedina"],
    });
    await completeStage(owner, finished.stageIds[0] as string);
    const employee = await newEmployee(owner, testInfo, "Kata");

    const page = await freshWindow(browser);
    await signInEmployee(page, employee);
    // The calendar belongs with "Svi poslovi" (the owner, 2027-01-02): right under it in
    // the side menu on a desktop, and a link at the top of that page, which is the way
    // to it on a phone. "Moji poslovi" has no link to it.
    const cardLink = page.getByRole("main").getByRole("link", { name: /^Kalendar/ });
    await expect(cardLink).toHaveCount(0);
    await navLink(page, "Svi poslovi").click();
    await expect(heading(page, "Svi poslovi")).toBeVisible();
    if (testInfo.project.name === "desktop") await navLink(page, "Kalendar").click();
    else await cardLink.click();
    await expect(page).toHaveURL(/\/zaposlenik\/kalendar$/);
    await expect(heading(page, "Kalendar")).toBeVisible();
    // On a phone "Svi poslovi" stays the current item of the bar.
    if (testInfo.project.name === "mobile") {
      await expect(navLink(page, "Svi poslovi")).toHaveAttribute("aria-current", "page");
    }

    await page.goto("/zaposlenik/kalendar?mjesec=2033-03");
    const link = rowOf(page, job.number).filter({ visible: true }).first();
    await expect(link).toContainText(patient);
    // A finished job is on no list of an employee's.
    await expect(rowOf(page, finished.number)).toHaveCount(0);
    // Days only: nothing on an employee's screen counts time (SRS 7.3).
    await expect(page.getByRole("main")).not.toContainText(/\d{1,2}:\d{2}/);

    await link.click();
    await expect(page).toHaveURL(new RegExp(`/zaposlenik/poslovi/${job.id}$`));
    await expect(heading(page, patient)).toBeVisible();
    // The name alone: no box of the patient on an employee's page.
    await expect(shown(page, "Ime pacijenta")).toHaveCount(0);

    await page.context().close();
  });
});
