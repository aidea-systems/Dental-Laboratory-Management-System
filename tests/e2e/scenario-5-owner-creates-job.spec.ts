import { expect, test } from "@playwright/test";
import { authFile, uniqueName } from "./support/env";
import { newClinicWithDentist, ownCatalogue, ownerApi } from "./support/jobs";
import {
  button,
  choice,
  choose,
  chooseContaining,
  field,
  heading,
  invented,
  JOB_NUMBER,
  ONE_PIXEL_PNG,
  rowOf,
  searchJobs,
  section,
  shown,
  signInDentist,
  shownJobNumber,
} from "./support/screen";

// Phase 4, SRS 26.2, Scenario 5 ("Direct Owner Job Creation"): the owner hears of a job by
// e-mail or telephone, enters it, uploads the files and chooses a template; the job is
// ZAPOČETO at once, without ever having been an inquiry.
//
// The clinic, the dentist, the patient and the files are invented.

test.describe("scenario 5: the owner creates a job directly", () => {
  test.use({ storageState: authFile("owner") });

  test("the job is ZAPOČETO at once, with its files, and the clinic sees it without having sent anything", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeName, templateName } = await ownCatalogue(api, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);

    // 2. The owner creates the job by hand, from what arrived by e-mail.
    await page.goto("/vlasnik/poslovi");
    await page.getByRole("link", { name: "Novi posao" }).click();
    await expect(heading(page, "Novi posao")).toBeVisible();
    await choice(page, "Ordinacija").selectOption({ label: dentist.clinicName });
    await choice(page, "Doktor").selectOption({ label: dentist.dentistName });
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    // 4. The owner selects a template.
    await chooseContaining(choice(page, "Predložak izrade"), templateName);
    await field(page, "Opis posla (neobavezno)").fill("Most 14-16, prema e-pošti doktora");
    await field(page, "Ime pacijenta").fill(patient);
    await page.getByRole("button", { name: "Izradi posao" }).click();

    // 5. The job is ZAPOČETO immediately: it has a number and its first stage is open.
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/[0-9a-f-]{36}$/);
    const number = await shownJobNumber(page);
    expect(number).toMatch(JOB_NUMBER);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").at(-1) as string;
    await expect(shown(page, "ZAPOČETO")).toBeVisible();
    await expect(shown(page, "UPIT")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Faze izrade" })).toBeVisible();
    const stages = await api
      .from("job_stages")
      .select("name, status")
      .eq("job_id", jobId)
      .order("sequence");
    expect(stages.data).toEqual([
      { name: "Priprema", status: "available" },
      { name: "Izrada", status: "pending" },
      { name: "Kontrola", status: "pending" },
    ]);
    // It was never an inquiry: there is nothing to accept or reject.
    for (const name of ["Prihvati upit", "Zatraži podatke", "Odbij upit"]) {
      await expect(button(page, name)).toHaveCount(0);
    }

    // 3. The owner uploads the STL file and the photograph that came with the e-mail.
    const stl = section(page, "STL datoteke");
    await choose(page, button(stl, "Dodaj STL datoteke"), [invented("most_14_16.stl", 150_000)]);
    await expect(button(stl, "Preuzmi most_14_16.stl, verzija 1")).toBeVisible({
      timeout: 30_000,
    });
    const photos = section(page, "Fotografije");
    await choose(page, button(photos, "Dodaj fotografije"), [
      { name: "osmijeh.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG },
    ]);
    await expect(button(photos, "Otvori fotografiju osmijeh.png")).toBeVisible({
      timeout: 30_000,
    });
    // The owner's files are the owner's until shared.
    await expect(stl.getByText("Vidite samo vi", { exact: true })).toBeVisible();
    await expect(stl.getByText("Dodala ordinacija", { exact: true })).toHaveCount(0);

    // Among the jobs in production, and not among the inquiries.
    await page.getByRole("link", { name: "Svi poslovi" }).click();
    await searchJobs(page, number);
    await expect(rowOf(page, number)).toBeVisible();
    await page.getByRole("link", { name: /^Upiti/ }).click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/upiti$/);
    await expect(rowOf(page, number)).toHaveCount(0);

    // The clinic's dentist finds the job in the list, in production, without having sent it.
    const dentistContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const clinic = await dentistContext.newPage();
    await signInDentist(clinic, dentist);
    await expect(rowOf(clinic, number)).toContainText("U izradi");
    await rowOf(clinic, number).click();
    await expect(heading(clinic, number)).toBeVisible();
    await expect(shown(clinic, "ZAPOČETO")).toBeVisible();
    await expect(shown(clinic, "Most 14-16, prema e-pošti doktora")).toBeVisible();
    await expect(shown(clinic, patient).first()).toBeVisible();
    // A job in production is not the clinic's to change, and files nobody shared stay unseen.
    await expect(button(clinic, "Uredi upit")).toHaveCount(0);
    await expect(button(clinic, "Dodaj STL datoteke")).toHaveCount(0);
    await expect(
      shown(clinic, "Laboratorij još nije podijelio datoteke s ordinacijom."),
    ).toBeVisible();
    await expect(clinic.getByRole("main")).not.toContainText("most_14_16.stl");

    // The owner shares the photograph, from its large view; the clinic then sees that one
    // file and no other.
    await page.goto(`/vlasnik/poslovi/${jobId}`);
    await button(section(page, "Fotografije"), "Otvori fotografiju osmijeh.png").click();
    const large = page.getByRole("dialog", { name: "osmijeh.png" });
    await button(large, "Podijeli s ordinacijom").click();
    await expect(large).toHaveCount(0);
    await expect(
      section(page, "Fotografije").getByText("Podijeljeno s ordinacijom", { exact: true }),
    ).toBeVisible();
    await clinic.reload();
    await expect(
      button(section(clinic, "Fotografije"), "Otvori fotografiju osmijeh.png"),
    ).toBeVisible();
    await expect(clinic.getByRole("main")).not.toContainText("most_14_16.stl");
    await expect(button(clinic, "Dodaj fotografije")).toHaveCount(0);
    await dentistContext.close();
  });
});
