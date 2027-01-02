import { expect, test } from "@playwright/test";
import { DEMO_ACCOUNTS, uniqueName } from "./support/env";
import {
  completeStage,
  deliveryOf,
  finishJob,
  jobState,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  ownerApi,
  stagesOf,
  TEST_PATIENT,
} from "./support/jobs";
import {
  button,
  choice,
  dialogNamed,
  field,
  freshWindow,
  heading,
  jobCard,
  jobsTab,
  navLink,
  ownerWindow,
  rowOf,
  searchJobs,
  shown,
  signInDentist,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Phase 8, SRS 26.6, Scenario 6 ("Completion and Delivery"):
//
//   1. Employees complete all phases.        4. Owner updates the delivery status.
//   2. Job receives GOTOVO status.           5. Owner marks the job as delivered.
//   3. Job disappears from employee lists.   6. Job is available in the archive.
//
// and the phase's "Done when" item "a finished job disappears from employee lists
// immediately". (The other items are in `overview.spec.ts` and, for the 5,000 jobs, in
// `supabase/tests/170_scale.test.sql`.)
//
// Every test makes its own clinic, dentist, employee and job. The patient is invented.

const DATE_AND_TIME = /\d{2}\.\d{2}\.\d{4}\. \d{2}:\d{2}/;

/** A fact of the delivery card: the row that holds this label. */
const fact = (page: import("@playwright/test").Page, label: string) =>
  page.getByRole("main").locator("dl > div").filter({ hasText: label }).filter({ visible: true });

test.describe("scenario 6: completion and delivery", () => {
  test("the last stage makes the job GOTOVO, it leaves the employees' lists, the owner delivers it and it is in the archive", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    const patient = uniqueName("Pacijent Probni Isporuka", testInfo);
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, { patientName: patient });
    const [first, second, last] = job.stageIds as [string, string, string];

    // 1. Employees complete all phases: the first two over the API, the last on screen.
    for (const stageId of [first, second]) {
      expect((await ana.api.rpc("take_stage", { p_stage_id: stageId })).error).toBeNull();
      await completeStage(ana.api, stageId);
    }
    expect((await ana.api.rpc("take_stage", { p_stage_id: last })).error).toBeNull();

    // While the job is in production its delivery waits, and nothing can be marked.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(shown(ownerPage, "Čeka završetak izrade")).toBeVisible();
    await expect(button(ownerPage, "Označi kao isporučeno")).toHaveCount(0);
    const early = await owner.rpc("mark_delivered", { p_job_id: job.id, p_method: "courier" });
    expect(early.error?.message).toBe("job_not_finished");

    await signInEmployee(page, ana);
    await expect(jobCard(page, job.number)).toContainText("Faza: Kontrola");
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await expect(shown(page, "Ovo je zadnja faza. Nakon nje posao je gotov.")).toBeVisible();
    await field(page, "Napomena").fill("Kontrola obavljena, rad je spreman.");
    await page.getByRole("checkbox", { name: "Nije korišten materijal" }).check();
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();

    // 2. The job receives GOTOVO status.
    expect((await jobState(owner, job.id))?.status).toBe("done");
    expect((await stagesOf(owner, job.id)).map((stage) => stage.status)).toEqual([
      "completed",
      "completed",
      "completed",
    ]);

    // 3. It disappears from the employee's lists at once: the page the form returns to
    // no longer has it, nor has any other list, an old link, or a direct read.
    await expect(page).toHaveURL(/\/zaposlenik$/);
    await expect(heading(page, "Moji poslovi")).toBeVisible();
    await expect(jobCard(page, job.number)).toHaveCount(0);
    await navLink(page, "Dostupni").click();
    await expect(heading(page, "Dostupni poslovi")).toBeVisible();
    await expect(jobCard(page, job.number)).toHaveCount(0);
    await page.goto("/zaposlenik/svi");
    await expect(heading(page, "Svi poslovi")).toBeVisible();
    await expect(jobCard(page, job.number)).toHaveCount(0);
    await page.goto(`/zaposlenik/poslovi/${job.id}`);
    await expect(shown(page, "Ovaj posao više nije među poslovima u izradi.")).toBeVisible();
    const read = await ana.api.from("jobs").select("id").eq("id", job.id);
    expect(read.data).toEqual([]);
    const delivery = await ana.api.from("deliveries").select("id").eq("job_id", job.id);
    expect(delivery.data ?? []).toEqual([]);

    // The clinic is told that the work is finished.
    const told = async () =>
      ((await dentist.api.from("notifications").select("type")).data ?? []).map((row) => row.type);
    expect(await told()).toContain("job_completed");

    // 4. The owner updates the delivery status. The record follows the job by itself up
    // to "Gotovo u laboratoriju"; the next step needs the method first.
    await ownerPage.reload();
    await expect(shown(ownerPage, "GOTOVO")).toBeVisible();
    await expect(shown(ownerPage, "Gotovo u laboratoriju")).toBeVisible();
    await expect(
      shown(
        ownerPage,
        "Odaberite način isporuke. Nakon toga možete promijeniti status i označiti isporuku.",
      ),
    ).toBeVisible();
    await expect(button(ownerPage, "Označi kao isporučeno")).toHaveCount(0);

    await choice(ownerPage, "Način isporuke").selectOption({
      label: "Doktor preuzima u laboratoriju",
    });
    await expect(statusWith(ownerPage, "Način isporuke je spremljen.")).toBeVisible();
    await button(ownerPage, "Spremno za preuzimanje").click();
    await expect(statusWith(ownerPage, "Status isporuke je promijenjen.")).toBeVisible();
    await expect(button(ownerPage, "Vrati na „Gotovo u laboratoriju“")).toBeVisible();
    expect(await deliveryOf(owner, job.id)).toEqual({
      method: "collection",
      status: "ready_for_collection",
      delivered_at: null,
      confirmed_by: null,
    });

    // The dentist sees it, and is told.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, dentist);
    await expect(rowOf(dentistPage, job.number)).toContainText("Spremno za preuzimanje");
    expect(await told()).toContain("job_ready_for_collection");

    // 5. The owner marks the job as delivered: the date and time, who confirmed it and
    // the method are recorded (SRS 13.2). The button asks first.
    await button(ownerPage, "Označi kao isporučeno").click();
    const confirm = dialogNamed(ownerPage, `Označiti posao ${patient} kao isporučen?`);
    await expect(confirm).toContainText("Doktor preuzima u laboratoriju");
    await button(confirm, "Označi kao isporučeno").click();
    await expect(statusWith(ownerPage, "Posao je označen kao isporučen.")).toBeVisible();
    await expect(fact(ownerPage, "Isporuku potvrdio")).toContainText(DEMO_ACCOUNTS.owner.fullName);
    await expect(fact(ownerPage, "Isporučeno").first()).toContainText(DATE_AND_TIME);
    await expect(button(ownerPage, "Označi kao isporučeno")).toHaveCount(0);

    const ownerId = (await owner.auth.getUser()).data.user?.id;
    const delivered = await deliveryOf(owner, job.id);
    expect(delivered).toMatchObject({
      method: "collection",
      status: "delivered",
      confirmed_by: ownerId,
    });
    expect(delivered?.delivered_at).toBeTruthy();
    // "Delivered" is where the delivery stands: the job keeps its fourth status (D10).
    expect((await jobState(owner, job.id))?.status).toBe("done");
    await expect(ownerPage.getByRole("main")).toContainText(
      "Posao je isporučen. Način isporuke: Doktor preuzima u laboratoriju.",
    );

    await dentistPage.goto(`/doktor/poslovi/${job.id}`);
    await expect(
      shown(
        dentistPage,
        "Rad vam je isporučen. Ako nešto ipak treba promijeniti, zatražite korekciju.",
      ),
    ).toBeVisible();
    await expect(fact(dentistPage, "Način isporuke")).toContainText(
      "Doktor preuzima u laboratoriju",
    );
    // Nobody of the laboratory is named to the clinic (D5).
    await expect(dentistPage.getByRole("main")).not.toContainText(DEMO_ACCOUNTS.owner.fullName);

    // The clinic's finished jobs on the owner's list: this one, marked as delivered.
    const finishedOfClinic = `/vlasnik/poslovi?status=gotovo&ordinacija=${dentist.clinicId}`;
    await ownerPage.goto(finishedOfClinic);
    await expect(rowOf(ownerPage, job.number)).toContainText("Isporučeno");

    // 6. The job is available in the archive, with everything that was written (SRS 21.2).
    await rowOf(ownerPage, job.number).click();
    await button(ownerPage, "Premjesti u arhivu").click();
    await expect(statusWith(ownerPage, "Posao je premješten u arhivu.")).toBeVisible();
    await expect(shown(ownerPage, "Posao je u arhivi")).toBeVisible();
    await expect(button(ownerPage, "Premjesti u arhivu")).toHaveCount(0);

    await ownerPage.goto(finishedOfClinic);
    await expect(shown(ownerPage, "Nema poslova koji odgovaraju.")).toBeVisible();
    await expect(rowOf(ownerPage, job.number)).toHaveCount(0);

    await jobsTab(ownerPage, "Arhiva").click();
    await expect(shown(ownerPage, /^Isporučeni i zatvoreni poslovi/)).toBeVisible();
    await searchJobs(ownerPage, job.number);
    await expect(rowOf(ownerPage, job.number)).toContainText("Arhivirano");
    await rowOf(ownerPage, job.number).click();
    await expect(heading(ownerPage, job.number)).toBeVisible();
    await expect(shown(ownerPage, "Posao je u arhivi")).toBeVisible();
    await expect(shown(ownerPage, patient).first()).toBeVisible();
    const main = ownerPage.getByRole("main");
    for (const kept of [
      "Kontrola obavljena, rad je spreman.",
      "Posao je isporučen. Način isporuke: Doktor preuzima u laboratoriju.",
      "Posao je premješten u arhivu.",
      "Doktor preuzima u laboratoriju",
    ]) {
      await expect(main).toContainText(kept);
    }
    // Nothing is changed while it is there: a correction, too, needs a restore first (D18).
    const refused = await dentist.api.rpc("request_correction", {
      p_job_id: job.id,
      p_description: "Pokušaj korekcije arhiviranog posla.",
      p_request_key: crypto.randomUUID(),
    });
    expect(refused.error).not.toBeNull();

    // A search on the list of jobs looks into the archive as well (D10).
    await ownerPage.goto("/vlasnik/poslovi/arhiva");
    await jobsTab(ownerPage, "Popis").click();
    await expect(ownerPage).toHaveURL(/\/vlasnik\/poslovi$/);
    await searchJobs(ownerPage, job.number);
    await expect(rowOf(ownerPage, job.number)).toContainText("Arhivirano");

    // The owner can take it back out.
    await rowOf(ownerPage, job.number).click();
    await button(ownerPage, "Vrati iz arhive").click();
    await expect(statusWith(ownerPage, "Posao je vraćen iz arhive.")).toBeVisible();
    await expect(shown(ownerPage, "Posao je u arhivi")).toHaveCount(0);
    await expect(button(ownerPage, "Premjesti u arhivu")).toBeVisible();
    await ownerPage.goto(finishedOfClinic);
    await expect(rowOf(ownerPage, job.number)).toContainText("Isporučeno");

    const events = await owner.from("job_events").select("type").eq("job_id", job.id);
    const types = (events.data ?? []).map((event) => event.type);
    for (const type of [
      "delivery.method_changed",
      "delivery.status_changed",
      "job.delivered",
      "job.archived",
      "job.restored",
    ]) {
      expect(types, type).toContain(type);
    }
  });

  test("work that is sent goes out for delivery, and a delivery marked by mistake is taken back", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, dentist);
    await finishJob(owner, job);

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await choice(page, "Način isporuke").selectOption({ label: "Kurir" });
    await expect(statusWith(page, "Način isporuke je spremljen.")).toBeVisible();
    // The step before delivery depends on the method.
    await expect(button(page, "Spremno za preuzimanje")).toHaveCount(0);
    await button(page, "Poslano na dostavu").click();
    await expect(statusWith(page, "Status isporuke je promijenjen.")).toBeVisible();
    await expect(shown(page, "Na dostavi")).toBeVisible();
    expect((await deliveryOf(owner, job.id))?.status).toBe("out_for_delivery");

    // A method that does not fit the status takes the status back a step.
    await choice(page, "Način isporuke").selectOption({ label: "Doktor preuzima u laboratoriju" });
    await expect(button(page, "Spremno za preuzimanje")).toBeVisible();
    expect(await deliveryOf(owner, job.id)).toMatchObject({
      method: "collection",
      status: "completed",
    });

    // Delivered straight from "Gotovo u laboratoriju": the step in between is not required.
    await button(page, "Označi kao isporučeno").click();
    await button(
      dialogNamed(page, `Označiti posao ${TEST_PATIENT} kao isporučen?`),
      "Označi kao isporučeno",
    ).click();
    await expect(statusWith(page, "Posao je označen kao isporučen.")).toBeVisible();
    await expect(button(page, "Premjesti u arhivu")).toBeVisible();

    // Marked by mistake: taken back, after a question. The history keeps both entries.
    await button(page, "Poništi isporuku").click();
    await button(
      dialogNamed(page, `Poništiti isporuku posla ${TEST_PATIENT}?`),
      "Poništi isporuku",
    ).click();
    await expect(statusWith(page, "Isporuka je poništena.")).toBeVisible();
    await expect(button(page, "Označi kao isporučeno")).toBeVisible();
    await expect(button(page, "Premjesti u arhivu")).toHaveCount(0);
    expect(await deliveryOf(owner, job.id)).toEqual({
      method: "collection",
      status: "completed",
      delivered_at: null,
      confirmed_by: null,
    });
    // A job that is not delivered does not go to the archive.
    const early = await owner.rpc("archive_job", { p_job_id: job.id });
    expect(early.error?.message).toBe("job_not_delivered");
  });

  test("a correction after delivery starts a new delivery record and keeps the old one", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, dentist);
    await finishJob(owner, job);
    const sent = await owner.rpc("mark_delivered", { p_job_id: job.id, p_method: "courier" });
    expect(sent.error, "mark_delivered").toBeNull();

    // The dentist asks for a correction of delivered work; the owner returns the job to
    // its last stage (BUILD_PHASES 4.4, point 4).
    const asked = await dentist.api.rpc("request_correction", {
      p_job_id: job.id,
      p_description: "Boja je za nijansu presvijetla.",
      p_request_key: crypto.randomUUID(),
    });
    expect(asked.error, "request_correction").toBeNull();
    const returned = await owner.rpc("resolve_correction", {
      p_correction_id: asked.data as string,
      p_decision: "return",
      p_stage_id: job.stageIds[2],
      p_instruction: "Ponoviti glazuru u tamnijoj nijansi.",
    });
    expect(returned.error, "resolve_correction").toBeNull();
    expect((await jobState(owner, job.id))?.status).toBe("started");

    const records = await owner
      .from("deliveries")
      .select("status, method, is_current")
      .eq("job_id", job.id)
      .order("is_current");
    expect(records.data).toEqual([
      { status: "delivered", method: "courier", is_current: false },
      { status: "waiting", method: "courier", is_current: true },
    ]);

    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(shown(page, "Čeka završetak izrade")).toBeVisible();
    const earlier = page.getByRole("region", { name: "Ranije isporuke" });
    await expect(earlier.getByRole("listitem")).toHaveCount(1);
    await expect(earlier.getByRole("listitem")).toContainText(DATE_AND_TIME);
    await expect(earlier.getByRole("listitem")).toContainText("Kurir");

    // Finished again: the new record starts over, and the job can be delivered again.
    const stages = await stagesOf(owner, job.id);
    const again = stages.find((stage) => stage.round === 2 && stage.status !== "completed");
    expect(again, "the stage of the second round").toBeTruthy();
    await completeStage(owner, again?.id as string);
    expect((await deliveryOf(owner, job.id))?.status).toBe("completed");
    await page.reload();
    await expect(button(page, "Označi kao isporučeno")).toBeVisible();
  });
});
