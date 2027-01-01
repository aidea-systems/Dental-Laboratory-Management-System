import { expect, test, type Page } from "@playwright/test";
import { ADMIN_AUTH_FILE, uniqueEmail, uniqueName } from "./support/env";
import {
  addWorkType,
  newClinicWithDentist,
  newLaboratory,
  signInLaboratoryOwner,
  TEST_PATIENT,
} from "./support/jobs";
import {
  alertWith,
  button,
  choice,
  dialogNamed,
  field,
  freshWindow,
  heading,
  rowOf,
  section,
  shown,
  signInDentist,
  statusWith,
} from "./support/screen";

// The free tier (the owner of the platform, 2027-01-01): a partner laboratory is a
// laboratory whose tier is "free". Its owner has the menu of a full laboratory with the
// paid parts locked, registers a job with a price typed every time, and moves it through
// four statuses. It records no payment. The system administrator opens such a laboratory
// and unlocks it; its jobs and its owner stay.
//
// Every test makes a laboratory of its own (`newLaboratory(…, { tier: "free" })`), with
// its own clinic, doctor and work type. All names are invented.

const JOB_CARD_URL = /\/vlasnik\/poslovi\/[0-9a-f-]{36}$/;
const LOCKED_PAGE = /\/vlasnik\/paket$/;
const FREE_TITLE = "Vaš laboratorij koristi besplatni paket";

/** The fact of a card: its label and its value. */
const fact = (page: Page, label: string) =>
  page.getByRole("main").locator("dl > div").filter({ hasText: label }).filter({ visible: true });

/** The step of "Status rada" the job is at. */
const currentStep = (page: Page) => section(page, "Status rada").locator('li[aria-current="step"]');

/** What the menu and the lists of pages draw in place of a link. */
const locked = (page: Page, name: string) =>
  page.locator('[data-locked="true"]').filter({ hasText: name }).filter({ visible: true });

test.describe("a free laboratory", () => {
  test("its owner sees the paid parts locked, and cannot open them by their address", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const laboratory = await newLaboratory(testInfo, { tier: "free" });
    await signInLaboratoryOwner(page, laboratory);

    // The column of a full laboratory, with a lock on what the free tier lacks. A locked
    // item is text: there is nothing to press.
    if (testInfo.project.name === "desktop") {
      const menu = page.getByRole("navigation", { name: "Glavni izbornik" });
      for (const name of ["Materijali", "Financije", "Zaposlenici", "Brze napomene", "Korisnici"]) {
        await expect(menu.locator('[data-locked="true"]').filter({ hasText: name })).toBeVisible();
        await expect(menu.getByRole("link", { name, exact: true })).toHaveCount(0);
        await expect(menu.getByRole("button", { name })).toHaveCount(0);
      }
      for (const name of ["Početna", "Poslovi", "Ordinacije", "Postavke", "Profil"]) {
        await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
      }
      await expect(menu.getByText("zaključano, dio punog paketa").first()).toBeAttached();
      await expect(
        shown(page, "Besplatni paket").or(page.getByText("Besplatni paket")).first(),
      ).toBeVisible();
    }

    // The first page counts no stages and no employees: the laboratory has neither.
    await expect(page.getByRole("region", { name: "Stanje poslova", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Poslovi po fazama" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Zaposlenici", exact: true })).toHaveCount(0);

    // Above the lists of jobs the board of stages is locked, the other views are not.
    await page.goto("/vlasnik/poslovi");
    const views = page.getByRole("navigation", { name: "Poslovi i upiti" });
    await expect(views.locator('[data-locked="true"]').filter({ hasText: "Faze" })).toBeVisible();
    await expect(views.getByRole("link", { name: "Faze", exact: true })).toHaveCount(0);
    await expect(views.getByRole("link", { name: "Kalendar", exact: true })).toBeVisible();

    // The list of pages a phone reaches the rest through says the same.
    await page.goto("/vlasnik/vise");
    for (const name of ["Materijali", "Financije", "Zaposlenici", "Brze napomene", "Korisnici"]) {
      await expect(locked(page, name).first()).toBeVisible();
      await expect(page.getByRole("main").getByRole("link", { name })).toHaveCount(0);
    }
    await expect(page.getByRole("main").getByRole("link", { name: /Postavke/ })).toBeVisible();

    // An address typed by hand leads to the page that says what the full tier holds.
    for (const address of [
      "/vlasnik/racuni",
      "/vlasnik/financije",
      "/vlasnik/poslovi/faze",
      "/vlasnik/materijali",
      "/vlasnik/predlosci",
      "/vlasnik/zaposlenici",
      "/vlasnik/korisnici",
      "/vlasnik/postavke/racun",
    ]) {
      await page.goto(address);
      await expect(page, address).toHaveURL(LOCKED_PAGE);
    }
    await expect(heading(page, "Puni paket")).toBeVisible();
    await expect(shown(page, FREE_TITLE)).toBeVisible();
    await expect(shown(page, "Obračuni i računi")).toBeVisible();
    const ask = page.getByRole("main").getByRole("link", { name: "Zatraži puni paket" });
    await expect(ask).toHaveAttribute("href", /^mailto:/);

    // Work types stay; the templates of stages beside them are locked.
    await page.goto("/vlasnik/vrste-radova");
    await expect(heading(page, "Vrste radova")).toBeVisible();
    await expect(locked(page, "Predlošci").first()).toBeVisible();

    // The database says the same, whatever the screen shows: nobody is invited to work
    // in a free laboratory, and it writes nothing of the paid parts.
    const employee = await laboratory.api.rpc("create_invitation", {
      p_email: uniqueEmail("radnik.partnera", testInfo),
      p_full_name: "Radnik Partnera",
      p_role: "employee",
      p_token_hash: "0".repeat(64),
    });
    expect(employee.error?.message).toBe("full_tier_required");
    const material = await laboratory.api.rpc("create_material", {
      p_name: uniqueName("Cirkon partnera", testInfo),
      p_unit: "g",
    });
    expect(material.error?.message).toBe("full_tier_required");
  });

  test("a job is registered with a typed price and goes through the four statuses; nothing records a payment", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const laboratory = await newLaboratory(testInfo, { tier: "free" });
    const workType = uniqueName("Krunica partnera", testInfo);
    await addWorkType(laboratory.api, workType);
    const clinic = await newClinicWithDentist(laboratory.api, testInfo);
    await signInLaboratoryOwner(page, laboratory);

    // "Novi posao": a price in place of the template of stages, and it is required.
    await page.goto("/vlasnik/poslovi/novi");
    await expect(choice(page, "Predložak izrade")).toHaveCount(0);
    await choice(page, "Ordinacija").selectOption({ label: clinic.clinicName });
    await choice(page, "Doktor").selectOption({ label: clinic.dentistName });
    await choice(page, "Vrsta rada").selectOption({ label: workType });
    await field(page, "Ime pacijenta").fill(TEST_PATIENT);
    await button(page, "Izradi posao").click();
    await expect(alertWith(page, "Provjerite označena polja.")).toBeVisible();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/novi$/);
    await field(page, "Cijena (€)").fill("120,50");
    await button(page, "Izradi posao").click();
    await expect(page).toHaveURL(JOB_CARD_URL);
    const jobId = page.url().split("/").pop() as string;
    const number = (await laboratory.api.from("jobs").select("number").eq("id", jobId).single())
      .data?.number as string;

    // No stages, no template, nobody to write to inside the laboratory: four statuses.
    await expect(section(page, "Status rada")).toBeVisible();
    await expect(currentStep(page)).toContainText("Prihvaćeno");
    await expect(shown(page, "Predložak izrade")).toHaveCount(0);
    await expect(button(page, "Uredi faze")).toHaveCount(0);
    await expect(shown(page, "Pošalji zaposlenicima")).toHaveCount(0);

    // "Delivered" cannot be marked before the work is finished.
    await expect(button(page, "Označi kao isporučeno")).toHaveCount(0);

    await button(page, "Započni rad").click();
    await expect(statusWith(page, "Rad je započet.")).toBeVisible();
    await expect(currentStep(page)).toContainText("U izradi");
    await expect(button(page, "Započni rad")).toHaveCount(0);

    await button(page, "Završi rad").click();
    const finish = dialogNamed(page, "Završiti rad?");
    await button(finish, "Završi rad").click();
    await expect(statusWith(page, "Rad je završen.")).toBeVisible();
    await expect(currentStep(page)).toContainText("Završeno");
    await expect(button(page, "Završi rad")).toHaveCount(0);

    // The price is the one the owner typed, behind its button; and the card holds
    // nothing of payments, invoices, obračuni or costs.
    const price = section(page, "Cijena posla");
    await button(price, "Prikaži cijenu").click();
    await expect(fact(page, "Cijena").first()).toContainText("120,50");
    await expect(button(price, "Promijeni cijenu")).toBeVisible();
    await expect(page.getByRole("button", { name: /Upiši uplatu/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Uplate" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Financije posla" })).toHaveCount(0);
    await expect(price.getByText(/Rok plaćanja|Plaćeno|Vanjski troškovi|Obračun/)).toHaveCount(0);

    // The delivery, as in every laboratory.
    await choice(page, "Način isporuke").selectOption({ label: "Vlasnik dostavlja osobno" });
    await expect(statusWith(page, "Način isporuke je spremljen.")).toBeVisible();
    await button(page, "Označi kao isporučeno").click();
    await button(
      dialogNamed(page, `Označiti posao ${number} kao isporučen?`),
      "Označi kao isporučeno",
    ).click();
    await expect(statusWith(page, "Posao je označen kao isporučen.")).toBeVisible();
    await expect(currentStep(page)).toContainText("Isporučeno");

    // The list says the status in the free tier's words.
    await page.goto("/vlasnik/poslovi?status=gotovo");
    await expect(rowOf(page, number)).toContainText("Isporučeno");

    // The database refuses a payment, whatever a script sends.
    const paid = await laboratory.api.rpc("record_payment", {
      p_clinic_id: clinic.clinicId,
      p_amount: 120.5,
      p_method: "cash",
      p_paid_on: new Date().toISOString().slice(0, 10),
      p_request_key: crypto.randomUUID(),
      p_allocations: [{ job_id: jobId, amount: 120.5 }],
      p_invoice_pending: true,
    });
    expect(paid.error?.message).toBe("full_tier_required");

    // The clinic reads the price beside the job, and owes nothing on its list: nobody
    // records a payment at a free laboratory, so nothing there can be "not paid".
    const doctor = await freshWindow(browser);
    await signInDentist(doctor, clinic);
    await doctor.goto(`/doktor/poslovi/${jobId}`);
    await expect(fact(doctor, "Cijena").first()).toContainText("120,50");
    await expect(shown(doctor, "Upisao ju je laboratorij.")).toBeVisible();
    await doctor.goto("/doktor/ordinacija");
    await expect(shown(doctor, "Nemate otvorenih dugovanja prema laboratoriju.")).toBeVisible();
    await doctor.context().close();
  });

  test("an inquiry is accepted with a price, and a correction returns the job to its one step", async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const laboratory = await newLaboratory(testInfo, { tier: "free" });
    const workTypeId = await addWorkType(laboratory.api, uniqueName("Most partnera", testInfo));
    const clinic = await newClinicWithDentist(laboratory.api, testInfo);
    const sent = await clinic.api.rpc("submit_inquiry", {
      p_work_type_id: workTypeId,
      p_patient_name: TEST_PATIENT,
    });
    expect(sent.error, "submit_inquiry").toBeNull();
    const jobId = sent.data as string;
    const number = (await clinic.api.from("jobs").select("number").eq("id", jobId).single()).data
      ?.number as string;

    await signInLaboratoryOwner(page, laboratory);
    await page.goto(`/vlasnik/poslovi/${jobId}`);
    await button(page, "Prihvati upit").click();
    const accept = dialogNamed(page, `Prihvati upit ${number}`);
    await expect(accept.getByRole("combobox", { name: "Predložak izrade" })).toHaveCount(0);
    await button(accept, "Prihvati i započni posao").click();
    await expect(accept.getByText("Upišite broj.")).toBeVisible();
    await field(accept, "Cijena (€)").fill("90");
    await button(accept, "Prihvati i započni posao").click();
    await expect(statusWith(page, "Upit je prihvaćen. Posao je započet.")).toBeVisible();
    await expect(currentStep(page)).toContainText("Prihvaćeno");
    const priced = await laboratory.api
      .from("job_financials")
      .select("price")
      .eq("job_id", jobId)
      .single();
    expect(Number(priced.data?.price)).toBe(90);

    // The work is done over the API, as the two buttons do it.
    expect((await laboratory.api.rpc("start_work", { p_job_id: jobId })).error).toBeNull();
    const step = await laboratory.api.from("job_stages").select("id").eq("job_id", jobId).single();
    const done = await laboratory.api.rpc("complete_stage", {
      p_stage_id: step.data?.id as string,
      p_note: "Rad je završen.",
      p_request_id: crypto.randomUUID(),
      p_materials: [],
    });
    expect(done.error, "complete_stage").toBeNull();

    // The clinic asks for a correction; the owner returns the job with a note, with no
    // stage to choose and nobody to give it to.
    const asked = await clinic.api.rpc("request_correction", {
      p_job_id: jobId,
      p_description: "Rub je previsok.",
      p_request_key: crypto.randomUUID(),
    });
    expect(asked.error, "request_correction").toBeNull();
    await page.reload();
    await expect(shown(page, "Korekcija čeka vašu odluku")).toBeVisible();
    await expect(
      shown(
        page,
        "Posao je u korekciji. Na vrhu stranice vratite ga u izradu ili odbijte korekciju.",
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Vrati u izradu/ }).click();
    const back = dialogNamed(page, "Vrati posao u izradu");
    await expect(back.getByRole("combobox")).toHaveCount(0);
    await field(back, "Što treba ispraviti").fill("Stanjiti rub.");
    await button(back, "Vrati u izradu").click();
    await expect(statusWith(page, "Posao je vraćen u proizvodnju.")).toBeVisible();
    await expect(currentStep(page)).toContainText("Prihvaćeno");
    await expect(button(page, "Započni rad")).toBeVisible();
  });
});

test.describe("the system administrator and the tiers", () => {
  test("opens a free laboratory, and unlocking one opens everything while its job stays", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    // A free laboratory with a job, for the unlocking.
    const laboratory = await newLaboratory(testInfo, { tier: "free" });
    const workTypeId = await addWorkType(laboratory.api, uniqueName("Inlay partnera", testInfo));
    const clinic = await newClinicWithDentist(laboratory.api, testInfo);
    const made = await laboratory.api.rpc("create_simple_job", {
      p_clinic_id: clinic.clinicId,
      p_dentist_id: clinic.dentistId,
      p_work_type_id: workTypeId,
      p_price: 75,
      p_patient_name: TEST_PATIENT,
    });
    expect(made.error, "create_simple_job").toBeNull();
    const jobId = made.data as string;

    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH_FILE });
    const admin = await adminContext.newPage();
    await admin.goto("/admin/laboratoriji");
    const list = admin.getByRole("list", { name: "Popis laboratorija" });

    // "Novi laboratorij" asks for the tier, and the list says which a laboratory has.
    const opened = uniqueName("Laboratorij Besplatni", testInfo);
    await admin.getByRole("button", { name: "Novi laboratorij" }).click();
    const form = admin.getByRole("dialog", { name: "Novi laboratorij" });
    await expect(form.getByRole("combobox", { name: "Paket" })).toHaveValue("full");
    await form
      .getByRole("combobox", { name: "Paket" })
      .selectOption({ label: "Partnerski laboratorij (besplatni paket)" });
    await form.getByLabel("Naziv laboratorija").fill(opened);
    await form
      .getByLabel("Ime i prezime vlasnika")
      .fill(uniqueName("Vlasnik Besplatnog", testInfo));
    await form.getByLabel("E-pošta vlasnika").fill(uniqueEmail("vlasnik.besplatni", testInfo));
    await form.getByRole("button", { name: "Otvori laboratorij" }).click();
    await admin
      .getByRole("dialog", { name: "Pozivnica je spremna" })
      .getByRole("button", { name: "Gotovo" })
      .click();
    const openedRow = list.getByRole("listitem").filter({ hasText: opened });
    await expect(openedRow).toContainText("Besplatni paket");
    await expect(openedRow.getByRole("button", { name: /^Otključaj puni paket/ })).toBeVisible();

    // A full laboratory has neither the badge nor the button.
    const row = list.getByRole("listitem").filter({ hasText: laboratory.name });
    await expect(row).toContainText("Besplatni paket");

    // Unlocking asks first, and says that it cannot be taken back.
    await row.getByRole("button", { name: /^Otključaj puni paket/ }).click();
    const confirm = admin.getByRole("dialog", { name: "Otključati puni paket?" });
    await expect(confirm).toContainText(laboratory.name);
    await expect(confirm).toContainText("Ovo se ne može vratiti.");
    await confirm.getByRole("button", { name: "Otključaj", exact: true }).click();
    await expect(statusWith(admin, "Laboratorij sada ima puni paket.")).toBeVisible();
    await expect(row).not.toContainText("Besplatni paket");
    await expect(row.getByRole("button", { name: /^Otključaj puni paket/ })).toHaveCount(0);
    await adminContext.close();

    // The owner is the same person, the job is the same job, and the paid parts open.
    await signInLaboratoryOwner(page, laboratory);
    await page.goto("/vlasnik/racuni");
    await expect(page).toHaveURL(/\/vlasnik\/racuni$/);
    await expect(heading(page, "Računi")).toBeVisible();
    await page.goto("/vlasnik/vise");
    await expect(page.locator('[data-locked="true"]').filter({ visible: true })).toHaveCount(0);
    await page.goto("/vlasnik/paket");
    await expect(shown(page, "Vaš laboratorij ima puni paket")).toBeVisible();

    await page.goto(`/vlasnik/poslovi/${jobId}`);
    await expect(section(page, "Status rada")).toHaveCount(0);
    const finance = section(page, "Financije posla");
    await button(finance, "Prikaži financije").click();
    await expect(fact(page, "Cijena").first()).toContainText("75,00");

    // And the laboratory can have employees from now on.
    const employee = await laboratory.api.rpc("create_invitation", {
      p_email: uniqueEmail("radnik.otkljucani", testInfo),
      p_full_name: "Radnik Otključanog",
      p_role: "employee",
      p_token_hash: crypto.randomUUID().replaceAll("-", "").padEnd(64, "0"),
    });
    expect(employee.error, "an employee's invitation after unlocking").toBeNull();
  });
});
