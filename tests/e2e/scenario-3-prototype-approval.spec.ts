import { expect, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/env";
import {
  completeStage,
  jobState,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  ownerApi,
  PROTOTYPE_STAGES,
  stagesOf,
} from "./support/jobs";
import {
  button,
  choice,
  dialogNamed,
  field,
  heading,
  ownerWindow,
  rowOf,
  section,
  shown,
  signInDentist,
  statusWith,
} from "./support/screen";

// Phase 7, SRS 26.3, Scenario 3 ("Prototype Approval"):
//
//   1. Owner marks prototype ready.        4. Dentist approves.
//   2. Dentist receives in-app notification. 5. Approval is recorded.
//   3. Dentist opens the job.              6. Production continues.
//
// and D15: an approval the dentist gave by telephone, e-mail or in person is entered by
// the owner, and recorded as the dentist's, with who entered it and how it arrived.
//
// Every test makes its own clinic, dentist and job. The patient is invented.

const PATIENT = "Pacijent Probni Tajni";
const NOTE = "Prototip je na modelu. Molim provjerite zagriz.";

const reviewHistory = (page: Parameters<typeof heading>[0]) =>
  page.getByRole("list", { name: "Odobrenja i korekcije" });

test.describe("scenario 3: the dentist approves a prototype", () => {
  test("the owner marks the prototype ready, the dentist is notified, opens the job and approves, and production continues", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, {
      prototype: true,
      patientName: PATIENT,
    });
    const [making, approval, finishing] = job.stageIds as [string, string, string];
    // The prototype is made: the job now waits for the owner.
    await completeStage(owner, making, "Prototip izrađen.");
    expect((await stagesOf(owner, job.id)).map((stage) => stage.status)).toEqual([
      "completed",
      "awaiting_owner",
      "pending",
    ]);

    // 1. The owner marks the prototype ready.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(heading(ownerPage, job.number)).toBeVisible();
    await expect(ownerPage.getByText("Uskoro")).toHaveCount(0);
    await button(ownerPage, `Prototip je spreman ${PROTOTYPE_STAGES[1]}`).click();
    const ready = dialogNamed(ownerPage, "Pošalji prototip doktoru na odobrenje");
    await expect(ready).toContainText(`Doktor ${dentist.dentistName} dobit će obavijest.`);
    await field(ready, "Poruka doktoru uz prototip (neobavezno)").fill(NOTE);
    await button(ready, "Pošalji doktoru na odobrenje").click();
    await expect(statusWith(ownerPage, "Prototip je poslan doktoru na odobrenje.")).toBeVisible();
    await expect(shown(ownerPage, "Čeka doktora")).toBeVisible();
    await expect(shown(ownerPage, /^Čeka se odgovor doktora\./, false)).toBeVisible();
    // Marking it ready twice is not offered.
    await expect(button(ownerPage, `Prototip je spreman ${PROTOTYPE_STAGES[1]}`)).toHaveCount(0);

    // 2. The dentist receives a notification inside the application. It names the job and
    //    nothing about the patient.
    const notified = await dentist.api
      .from("notifications")
      .select("type, payload")
      .eq("job_id", job.id);
    expect(notified.data).toEqual([{ type: "prototype_ready", payload: { number: job.number } }]);

    await signInDentist(page, dentist);
    // The job is at the top of the dentist's list, among what waits for an answer.
    const waiting = section(page, "Čeka vaš odgovor");
    await expect(rowOf(waiting, job.number)).toContainText("Prototip čeka vaše odobrenje");
    await page.getByRole("link", { name: /Otvori obavijesti/ }).click();
    await expect(heading(page, "Obavijesti")).toBeVisible();
    // No notification names a patient. (The list of jobs, which does name the clinic's
    // own patient since 2027-01-01, is still in the document, hidden: look at what is shown.)
    await expect(shown(page, PATIENT, false)).toHaveCount(0);

    // 3. The dentist opens the job from the notification.
    await page
      .getByRole("link", { name: `Prototip za posao ${job.number} čeka vaše odobrenje.` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/doktor/poslovi/${job.id}$`));
    await expect(heading(page, job.number)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Prototip čeka vaše odobrenje" })).toBeVisible();
    await expect(shown(page, "Poruka laboratorija uz prototip")).toBeVisible();
    await expect(shown(page, NOTE).first()).toBeVisible();
    await expect(reviewHistory(page)).toContainText("Odobrenje prototipa, 1. put");
    await expect(reviewHistory(page)).toContainText("Čeka odgovor doktora");

    // 4. The dentist approves. The application asks first: it cannot be taken back.
    await button(page, "Odobri prototip").click();
    const confirm = dialogNamed(page, "Odobriti prototip?");
    await expect(confirm).toContainText("Odobrenje se ne može povući.");
    await button(confirm, "Odobri prototip").click();
    await expect(
      statusWith(page, "Prototip je odobren. Laboratorij nastavlja izradu."),
    ).toBeVisible();
    await expect(button(page, "Odobri prototip")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "U izradi" })).toBeVisible();

    // 5. The approval is recorded: whose it is, when, and that it came from the dentist.
    await expect(reviewHistory(page)).toContainText("Odobreno");
    await expect(reviewHistory(page)).toContainText(dentist.dentistName);
    await expect(reviewHistory(page)).not.toContainText("upisao laboratorij");
    await expect(shown(page, "Doktor je odobrio prototip.")).toBeVisible();

    const review = await owner
      .from("prototype_reviews")
      .select("round, result, source, dentist_id, stage_id, note, decided_at")
      .eq("job_id", job.id);
    expect(review.data).toHaveLength(1);
    expect(review.data?.[0]).toMatchObject({
      round: 1,
      result: "approved",
      source: "portal",
      dentist_id: dentist.dentistId,
      stage_id: approval,
      note: NOTE,
    });
    expect(review.data?.[0]?.decided_at).not.toBeNull();
    const events = await owner
      .from("job_events")
      .select("type, details")
      .eq("job_id", job.id)
      .in("type", ["prototype.ready", "prototype.approved"]);
    expect(events.data).toEqual(
      expect.arrayContaining([
        { type: "prototype.ready", details: { stage: PROTOTYPE_STAGES[1] } },
        {
          type: "prototype.approved",
          details: { stage: PROTOTYPE_STAGES[1], next: PROTOTYPE_STAGES[2], source: "portal" },
        },
      ]),
    );

    // 6. Production continues: the next stage is free, and an employee takes it.
    expect((await stagesOf(owner, job.id)).map((stage) => stage.status)).toEqual([
      "completed",
      "completed",
      "available",
    ]);
    expect(await jobState(owner, job.id)).toMatchObject({
      status: "started",
      current_stage_name: PROTOTYPE_STAGES[2],
    });
    const taken = await ana.api.rpc("take_stage", { p_stage_id: finishing });
    expect(taken.error).toBeNull();
    expect(taken.data?.[0]?.taken).toBe(true);

    // The owner is told, and the card shows the approval and where the job stands.
    await ownerPage.goto("/vlasnik/obavijesti");
    await ownerPage
      .getByRole("link", {
        name: `${dentist.dentistName} je odobrio/la prototip za posao ${job.number}.`,
      })
      .click();
    await expect(heading(ownerPage, job.number)).toBeVisible();
    await expect(reviewHistory(ownerPage)).toContainText("Odobreno");
    await expect(reviewHistory(ownerPage)).toContainText(dentist.dentistName);
    await expect(shown(ownerPage, "Doktor je odobrio prototip.")).toBeVisible();
    await expect(shown(ownerPage, /^Odobreno: \d{2}\.\d{2}\.\d{4}\./, false)).toBeVisible();
    await expect(shown(ownerPage, `Radi: ${ana.name}`)).toBeVisible();
    await ownerPage.context().close();
  });

  test("the owner enters an approval the dentist gave by telephone, and it is recorded as entered by the laboratory", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, dentist, { prototype: true });
    const [making, approval] = job.stageIds as [string, string, string];
    await completeStage(owner, making);
    const marked = await owner.rpc("mark_prototype_ready", { p_stage_id: approval });
    expect(marked.error).toBeNull();

    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await button(ownerPage, "Upiši odobrenje doktora").click();
    const record = dialogNamed(ownerPage, "Upiši odobrenje u ime doktora");
    await expect(record).toContainText(
      `Bit će zabilježeno kao odobrenje doktora ${dentist.dentistName}`,
    );
    // How the dentist said it must be chosen: there is no default.
    await button(record, "Upiši odobrenje").click();
    await expect(record.getByText("Odaberite kako je doktor javio odluku.")).toBeVisible();
    await expect(choice(record, "Kako je doktor javio").locator("option")).toHaveText([
      "Odaberite",
      "telefonom",
      "e-poštom",
      "osobno",
    ]);
    await choice(record, "Kako je doktor javio").selectOption({ label: "telefonom" });
    await button(record, "Upiši odobrenje").click();
    await expect(statusWith(ownerPage, "Odobrenje je upisano. Posao ide dalje.")).toBeVisible();

    // The owner's history names who entered it and how it arrived.
    await expect(reviewHistory(ownerPage)).toContainText(
      new RegExp(
        `${dentist.dentistName} · .* · upisao/la ${DEMO_ACCOUNTS.owner.fullName} \\(telefonom\\)`,
      ),
    );
    await expect(
      shown(ownerPage, "Prototip je odobren. Odobrenje doktora upisao je laboratorij."),
    ).toBeVisible();
    await ownerPage.context().close();

    const review = await owner
      .from("prototype_reviews")
      .select("result, source, dentist_id, decided_by")
      .eq("job_id", job.id)
      .single();
    const ownerId = (await owner.auth.getUser()).data.user?.id;
    expect(review.data).toEqual({
      result: "approved",
      source: "phone",
      dentist_id: dentist.dentistId,
      decided_by: ownerId,
    });

    // The dentist sees that the laboratory entered it, and nobody of the laboratory by
    // name (D5).
    await signInDentist(page, dentist);
    await rowOf(page, job.number).click();
    await expect(heading(page, job.number)).toBeVisible();
    await expect(reviewHistory(page)).toContainText("upisao laboratorij (telefonom)");
    await expect(page.getByRole("main")).not.toContainText(DEMO_ACCOUNTS.owner.fullName);
    await expect(button(page, "Odobri prototip")).toHaveCount(0);

    // A dentist cannot claim a source, and cannot approve what is already decided twice.
    const claimed = await dentist.api.rpc("approve_prototype", {
      p_review_id: (
        await dentist.api.from("prototype_reviews").select("id").eq("job_id", job.id).single()
      ).data?.id as string,
      p_source: "phone",
    });
    expect(claimed.error?.message).toBe("not_allowed");
  });

  test("a dentist of another clinic can neither read nor approve the prototype", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "No screen involved: once is enough");
    const owner = await ownerApi();
    const [dentist, stranger] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newClinicWithDentist(owner, testInfo),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, { prototype: true });
    const [making, approval] = job.stageIds as [string, string, string];
    await completeStage(owner, making);

    // Only the owner sends a prototype for approval.
    for (const api of [dentist.api, stranger.api]) {
      const refused = await api.rpc("mark_prototype_ready", { p_stage_id: approval });
      expect(refused.error?.message).toBe("not_allowed");
    }
    const marked = await owner.rpc("mark_prototype_ready", { p_stage_id: approval });
    expect(marked.error).toBeNull();
    const reviewId = marked.data as string;

    const seen = await stranger.api.from("prototype_reviews").select("id").eq("job_id", job.id);
    expect(seen.data).toEqual([]);
    const refused = await stranger.api.rpc("approve_prototype", { p_review_id: reviewId });
    expect(refused.error?.message).toBe("review_not_found");
    expect((await stagesOf(owner, job.id))[1]?.status).toBe("awaiting_dentist");

    // The clinic's own dentist approves; a second approval changes nothing.
    const approved = await dentist.api.rpc("approve_prototype", { p_review_id: reviewId });
    expect(approved.error).toBeNull();
    const again = await dentist.api.rpc("approve_prototype", { p_review_id: reviewId });
    expect(again.error).toBeNull();
    const events = await owner
      .from("job_events")
      .select("id")
      .eq("job_id", job.id)
      .eq("type", "prototype.approved");
    expect(events.data).toHaveLength(1);
  });
});
