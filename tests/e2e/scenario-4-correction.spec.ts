import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO_ACCOUNTS } from "./support/env";
import {
  completeStage,
  jobState,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  ownerApi,
  PLAIN_STAGES,
  PROTOTYPE_STAGES,
  stagesOf,
} from "./support/jobs";
import {
  button,
  choice,
  choose,
  chooseContaining,
  dialogNamed,
  field,
  freshWindow,
  heading,
  jobCard,
  ONE_PIXEL_PNG,
  ownerWindow,
  rowOf,
  section,
  shown,
  signInDentist,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Phase 7, SRS 26.4, Scenario 4 ("Correction Request"):
//
//   1. Dentist opens a job.              4. Job receives KOREKCIJA status.
//   2. Dentist requests a correction.    5. Owner receives a notification.
//   3. Dentist enters a comment and      6. Owner returns the job to the appropriate
//      optionally uploads a photograph.     production phase.
//
// and the phase's "Done when" items:
//
//   - tests cover a correction during production, during prototype review, and after
//     completion
//   - a second correction while one is open is not lost
//
// (The fourth item, who reads which conversation, is in `communication.spec.ts`.)
//
// Every test makes its own clinic, dentist, employees and jobs. Patients are invented.

const PATIENT = "Pacijent Probni Skriveni";
const WISH = "Rub krunice je previsok na 16. Molim skratiti za pola milimetra.";
const INSTRUCTION = "Skratiti rub na 16 i ponovno polirati.";

const reviewHistory = (page: Page) => page.getByRole("list", { name: "Odobrenja i korekcije" });
const openCorrections = (page: Page) =>
  page.getByRole("list", { name: "Korekcija čeka vašu odluku" });

async function requestCorrection(api: SupabaseClient, jobId: string, description: string) {
  const sent = await api.rpc("request_correction", {
    p_job_id: jobId,
    p_description: description,
    p_request_key: crypto.randomUUID(),
  });
  expect(sent.error, "request_correction").toBeNull();
  return sent.data as string;
}

/** What an employee's attempt to complete a stage is answered with. */
async function tryToComplete(api: SupabaseClient, stageId: string) {
  const attempt = await api.rpc("complete_stage", {
    p_stage_id: stageId,
    p_note: "Pokušaj.",
    p_request_id: crypto.randomUUID(),
    p_materials: [],
  });
  return attempt.error?.message ?? null;
}

test.describe("scenario 4: a dentist asks for a correction", () => {
  test("the dentist asks for a correction with a photograph, the job becomes KOREKCIJA, and the owner returns it to its stage", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, { patientName: PATIENT });
    const [first] = job.stageIds as [string, string, string];
    expect((await ana.api.rpc("take_stage", { p_stage_id: first })).error).toBeNull();

    // 1. The dentist opens a job.
    await signInDentist(page, dentist);
    await rowOf(page, job.number).click();
    await expect(heading(page, job.number)).toBeVisible();
    await expect(shown(page, "ZAPOČETO")).toBeVisible();
    // A job that is simply in production takes no files from the clinic.
    await expect(button(page, "Dodaj fotografije")).toHaveCount(0);

    // 2. and 3. The dentist asks for a correction and says what must change.
    await button(page, "Zatraži korekciju").click();
    const request = dialogNamed(page, `Zatraži korekciju za posao ${job.number}`);
    await button(request, "Pošalji zahtjev za korekciju").click();
    // Exactly the sentence under the field: the dialog's own hint begins with the same words.
    await expect(
      request.getByText("Opišite što treba promijeniti.", { exact: true }),
    ).toBeVisible();
    await field(request, "Što treba promijeniti").fill(WISH);
    await button(request, "Pošalji zahtjev za korekciju").click();
    await expect(statusWith(page, "Zahtjev za korekciju je poslan laboratoriju.")).toBeVisible();

    // 4. The job has the status KOREKCIJA.
    await expect(shown(page, "KOREKCIJA")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Korekcija čeka odluku laboratorija" }),
    ).toBeVisible();
    await expect(reviewHistory(page)).toContainText("Zahtjev za korekciju");
    await expect(reviewHistory(page)).toContainText("Čeka odluku laboratorija");
    await expect(reviewHistory(page)).toContainText(WISH);
    expect(await jobState(owner, job.id)).toMatchObject({
      status: "correction",
      correction_from: "started",
    });

    // ... and, while the request is open, a photograph of the problem.
    const photos = section(page, "Fotografije");
    await choose(page, button(photos, "Dodaj fotografije"), [
      { name: "rub-16.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG },
    ]);
    await expect(button(photos, "Otvori fotografiju rub-16.png")).toBeVisible({ timeout: 30_000 });

    // The employee's stage is paused: "Čeka odluku vlasnika", and it cannot be completed
    // (D16). The employee is told, without a word of what the dentist wrote.
    const anaPage = await freshWindow(browser);
    await signInEmployee(anaPage, ana);
    const card = jobCard(anaPage, job.number);
    await expect(card).toContainText("KOREKCIJA");
    await expect(card).toContainText("Čeka odluku vlasnika");
    await expect(card.getByRole("link", { name: /Završi fazu/ })).toHaveCount(0);
    await anaPage.getByRole("link", { name: /Otvori obavijesti/ }).click();
    await anaPage
      .getByRole("link", {
        name: `Faza „${PLAIN_STAGES[0]}“ na poslu ${job.number} je pauzirana: doktor traži korekciju. Čeka se odluka vlasnika.`,
      })
      .click();
    await expect(heading(anaPage, job.number)).toBeVisible();
    await expect(shown(anaPage, /^Čeka odluku vlasnika\./, false)).toBeVisible();
    await expect(anaPage.getByRole("link", { name: /Završi fazu/ })).toHaveCount(0);
    await expect(anaPage.getByRole("main")).not.toContainText(WISH);
    await expect(anaPage.getByRole("main")).not.toContainText(PATIENT);
    expect(await tryToComplete(ana.api, first)).toBe("stage_not_in_progress");
    expect((await ana.api.from("correction_requests").select("id")).data).toEqual([]);

    // 5. The owner receives a notification: the job, the clinic and the dentist, and
    //    nothing of what was written.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto("/vlasnik/obavijesti");
    await expect(ownerPage.getByRole("main")).not.toContainText(WISH);
    await ownerPage
      .getByRole("link", {
        name: `${dentist.dentistName} (${dentist.clinicName}) traži korekciju za posao ${job.number}.`,
      })
      .click();
    await expect(heading(ownerPage, job.number)).toBeVisible();
    await expect(shown(ownerPage, "KOREKCIJA")).toBeVisible();
    const waiting = openCorrections(ownerPage);
    await expect(waiting.getByRole("listitem")).toHaveCount(1);
    await expect(waiting).toContainText(WISH);
    await expect(waiting).toContainText(dentist.dentistName);
    await expect(
      button(section(ownerPage, "Fotografije"), "Otvori fotografiju rub-16.png"),
    ).toBeVisible();
    await expect(
      shown(ownerPage, /^Posao je u korekciji\. Faza je pauzirana/, false),
    ).toBeVisible();

    // 6. The owner returns the job to the appropriate stage, with an instruction for the
    //    employees (D3). Neither can be left out.
    await button(ownerPage, "Vrati u proizvodnju Zahtjev za korekciju 1").click();
    const back = dialogNamed(ownerPage, "Vrati posao u proizvodnju");
    await button(back, "Vrati u proizvodnju").click();
    await expect(back.getByText("Odaberite fazu od koje se posao nastavlja.")).toBeVisible();
    await expect(back.getByText("Napišite zaposlenicima što treba napraviti.")).toBeVisible();
    await expect(choice(back, "Faza od koje se posao nastavlja").locator("option")).toHaveText([
      "Odaberite fazu",
      `1. ${PLAIN_STAGES[0]} (pauzirana: nastavlja se)`,
      `2. ${PLAIN_STAGES[1]}`,
      `3. ${PLAIN_STAGES[2]}`,
    ]);
    await chooseContaining(choice(back, "Faza od koje se posao nastavlja"), PLAIN_STAGES[0]);
    await field(back, "Uputa zaposlenicima").fill(INSTRUCTION);
    await button(back, "Vrati u proizvodnju").click();
    await expect(statusWith(ownerPage, "Posao je vraćen u proizvodnju.")).toBeVisible();
    await expect(shown(ownerPage, "ZAPOČETO")).toBeVisible();
    await expect(openCorrections(ownerPage)).toHaveCount(0);
    await expect(reviewHistory(ownerPage)).toContainText("Prihvaćena");
    await expect(reviewHistory(ownerPage)).toContainText(`Uputa zaposlenicima: ${INSTRUCTION}`);
    await expect(reviewHistory(ownerPage)).toContainText(`Nastavak od faze „${PLAIN_STAGES[0]}“`);
    await ownerPage.context().close();

    // The stage is in the employee's hands again, exactly as it was.
    expect(await jobState(owner, job.id)).toMatchObject({
      status: "started",
      correction_from: null,
    });
    expect(await stagesOf(owner, job.id)).toMatchObject([
      { round: 1, name: PLAIN_STAGES[0], status: "in_progress", assignee_id: ana.id },
      { round: 1, name: PLAIN_STAGES[1], status: "pending" },
      { round: 1, name: PLAIN_STAGES[2], status: "pending" },
    ]);

    // The employee reads the owner's instruction, never the dentist's words.
    await anaPage.goto("/zaposlenik/obavijesti");
    await anaPage
      .getByRole("link", {
        name: `Faza „${PLAIN_STAGES[0]}“ na poslu ${job.number} se nastavlja. Pročitajte uputu vlasnika.`,
      })
      .click();
    await expect(heading(anaPage, job.number)).toBeVisible();
    const instructions = anaPage.getByRole("list", { name: "Upute za korekciju" });
    await expect(instructions).toContainText(INSTRUCTION);
    await expect(instructions).toContainText(`Faza „${PLAIN_STAGES[0]}“`);
    await expect(anaPage.getByRole("main")).not.toContainText(WISH);
    await expect(anaPage.getByRole("link", { name: "Završi fazu" })).toBeVisible();
    await expect(shown(anaPage, "Doktor je zatražio korekciju.")).toBeVisible();
    await anaPage.context().close();

    // The dentist is told that the laboratory accepted, and reads no instruction.
    await page.goto("/doktor/obavijesti");
    await page
      .getByRole("link", {
        name: `Laboratorij je prihvatio korekciju za posao ${job.number} i nastavlja izradu.`,
      })
      .click();
    await expect(heading(page, job.number)).toBeVisible();
    await expect(reviewHistory(page)).toContainText("Prihvaćena");
    await expect(page.getByRole("main")).not.toContainText(INSTRUCTION);
    await expect(page.getByRole("main")).not.toContainText(ana.name);
    // The request is handled: the clinic adds no more files.
    await expect(button(page, "Dodaj fotografije")).toHaveCount(0);
    expect((await dentist.api.from("correction_instructions").select("id")).data).toEqual([]);
  });

  test("a correction during prototype review closes the review, and a new approval round follows", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, { prototype: true });
    const [making, approval] = job.stageIds as [string, string, string];
    await completeStage(owner, making, "Prototip izrađen.");
    expect((await owner.rpc("mark_prototype_ready", { p_stage_id: approval })).error).toBeNull();

    // The dentist does not approve: the same card offers the correction.
    await signInDentist(page, dentist);
    await rowOf(section(page, "Čeka vaš odgovor"), job.number).click();
    await expect(page.getByRole("heading", { name: "Prototip čeka vaše odobrenje" })).toBeVisible();
    await button(page, "Zatraži korekciju").click();
    const request = dialogNamed(page, `Zatraži korekciju za posao ${job.number}`);
    await field(request, "Što treba promijeniti").fill("Zagriz je previsok.");
    await button(request, "Pošalji zahtjev za korekciju").click();
    await expect(statusWith(page, "Zahtjev za korekciju je poslan laboratoriju.")).toBeVisible();
    // The review is closed as "correction requested"; nothing is left to approve.
    await expect(button(page, "Odobri prototip")).toHaveCount(0);
    await expect(reviewHistory(page)).toContainText("Odobrenje prototipa, 1. put");
    await expect(reviewHistory(page)).toContainText("Zatražena korekcija");
    await expect(shown(page, "KOREKCIJA")).toBeVisible();

    const closed = await owner
      .from("prototype_reviews")
      .select("round, result, source, correction_id")
      .eq("job_id", job.id);
    expect(closed.data).toHaveLength(1);
    expect(closed.data?.[0]).toMatchObject({
      round: 1,
      result: "correction_requested",
      source: "portal",
    });
    expect(closed.data?.[0]?.correction_id).not.toBeNull();
    expect((await stagesOf(owner, job.id)).map((stage) => stage.status)).toEqual([
      "completed",
      "paused",
      "pending",
    ]);

    // The owner sends the job back to the stage that makes the prototype, and gives it to
    // an employee. The finished stage stays as it is; the work is done again in a new
    // round (D17).
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await button(ownerPage, "Vrati u proizvodnju Zahtjev za korekciju 1").click();
    const back = dialogNamed(ownerPage, "Vrati posao u proizvodnju");
    await expect(choice(back, "Faza od koje se posao nastavlja").locator("option")).toHaveText([
      "Odaberite fazu",
      `1. ${PROTOTYPE_STAGES[0]} (završena: radi se ponovno)`,
      `2. ${PROTOTYPE_STAGES[1]} (pauzirana: nastavlja se)`,
      `3. ${PROTOTYPE_STAGES[2]}`,
    ]);
    await chooseContaining(
      choice(back, "Faza od koje se posao nastavlja"),
      PROTOTYPE_STAGES[0] as string,
    );
    await field(back, "Uputa zaposlenicima").fill("Spustiti zagriz i izraditi novi prototip.");
    await choice(back, "Dodijeli zaposleniku (neobavezno)").selectOption({ label: ana.name });
    await button(back, "Vrati u proizvodnju").click();
    await expect(statusWith(ownerPage, "Posao je vraćen u proizvodnju.")).toBeVisible();
    await expect(shown(ownerPage, "Krug 2").first()).toBeVisible();
    await expect(shown(ownerPage, "Zamijenjena").first()).toBeVisible();

    const rows = await stagesOf(owner, job.id);
    expect(rows).toMatchObject([
      { round: 1, sequence: 1, status: "completed", assignee_id: null },
      { round: 1, sequence: 2, status: "superseded" },
      { round: 1, sequence: 3, status: "superseded" },
      { round: 2, sequence: 1, status: "in_progress", assignee_id: ana.id },
      { round: 2, sequence: 2, status: "pending" },
      { round: 2, sequence: 3, status: "pending" },
    ]);
    expect(await jobState(owner, job.id)).toMatchObject({
      status: "started",
      current_stage_name: PROTOTYPE_STAGES[0],
    });

    // The employee makes the prototype again; the owner sends it for approval again.
    await completeStage(ana.api, rows[3]?.id as string, "Novi prototip.");
    await ownerPage.reload();
    await button(ownerPage, `Prototip je spreman ${PROTOTYPE_STAGES[1]}`).click();
    const ready = dialogNamed(ownerPage, "Pošalji prototip doktoru na odobrenje");
    await button(ready, "Pošalji doktoru na odobrenje").click();
    await expect(statusWith(ownerPage, "Prototip je poslan doktoru na odobrenje.")).toBeVisible();
    await ownerPage.context().close();

    // A new approval round: the dentist approves this one.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Prototip čeka vaše odobrenje" })).toBeVisible();
    await expect(reviewHistory(page)).toContainText("Odobrenje prototipa, 2. put");
    await button(page, "Odobri prototip").click();
    await button(dialogNamed(page, "Odobriti prototip?"), "Odobri prototip").click();
    await expect(
      statusWith(page, "Prototip je odobren. Laboratorij nastavlja izradu."),
    ).toBeVisible();

    const reviews = await owner
      .from("prototype_reviews")
      .select("round, result")
      .eq("job_id", job.id)
      .order("round");
    expect(reviews.data).toEqual([
      { round: 1, result: "correction_requested" },
      { round: 2, result: "approved" },
    ]);
    expect((await stagesOf(owner, job.id)).slice(3).map((stage) => stage.status)).toEqual([
      "completed",
      "completed",
      "available",
    ]);
  });

  test("a correction after completion: declined, the job is done again; accepted, the work continues in a new round", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, dentist);
    for (const stage of job.stageIds) await completeStage(owner, stage);
    const done = await jobState(owner, job.id);
    expect(done).toMatchObject({ status: "done" });
    expect(done?.completed_at).not.toBeNull();

    // A finished job can still be corrected, until it is archived (D18).
    await signInDentist(page, dentist);
    await rowOf(page, job.number).click();
    await expect(shown(page, "GOTOVO")).toBeVisible();
    await button(page, "Zatraži korekciju").click();
    const request = dialogNamed(page, `Zatraži korekciju za posao ${job.number}`);
    await field(request, "Što treba promijeniti").fill("Boja je pretamna.");
    await button(request, "Pošalji zahtjev za korekciju").click();
    await expect(statusWith(page, "Zahtjev za korekciju je poslan laboratoriju.")).toBeVisible();
    await expect(shown(page, "KOREKCIJA")).toBeVisible();
    expect(await jobState(owner, job.id)).toMatchObject({
      status: "correction",
      correction_from: "done",
    });
    // No stage is touched: finished stages are never reopened (D17).
    expect((await stagesOf(owner, job.id)).map((stage) => stage.status)).toEqual([
      "completed",
      "completed",
      "completed",
    ]);

    // The owner declines, with an explanation for the clinic. It cannot be left out.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await button(ownerPage, "Odbij korekciju Zahtjev za korekciju 1").click();
    const decline = dialogNamed(ownerPage, "Odbij korekciju");
    await button(decline, "Odbij korekciju").click();
    await expect(
      decline.getByText("Napišite doktoru zašto korekcija nije prihvaćena."),
    ).toBeVisible();
    await field(decline, "Objašnjenje doktoru").fill("Boja odgovara ključu boja iz narudžbe.");
    await button(decline, "Odbij korekciju").click();
    await expect(statusWith(ownerPage, "Korekcija je odbijena.")).toBeVisible();
    await expect(shown(ownerPage, "GOTOVO")).toBeVisible();

    // The job is what it was: done, with the same moment of completion.
    const after = await jobState(owner, job.id);
    expect(after).toMatchObject({ status: "done", correction_from: null });
    expect(after?.completed_at).toBe(done?.completed_at);

    // The dentist is told and reads the explanation.
    await page.goto("/doktor/obavijesti");
    await page
      .getByRole("link", {
        name: `Laboratorij nije prihvatio korekciju za posao ${job.number}. Objašnjenje pročitajte na poslu.`,
      })
      .click();
    await expect(shown(page, "GOTOVO")).toBeVisible();
    await expect(reviewHistory(page)).toContainText("Odbijena");
    await expect(reviewHistory(page)).toContainText(
      "Objašnjenje laboratorija: Boja odgovara ključu boja iz narudžbe.",
    );
    await expect(shown(page, "Laboratorij nije prihvatio korekciju.")).toBeVisible();

    // A second request on the finished job, entered by the owner for the dentist (D15):
    // this one is accepted.
    await button(ownerPage, "Upiši korekciju u ime doktora").click();
    const record = dialogNamed(ownerPage, "Upiši korekciju u ime doktora");
    await field(record, "Što doktor traži").fill("Kontaktna točka je preslaba.");
    await button(record, "Upiši korekciju").click();
    await expect(record.getByText("Odaberite kako je doktor javio odluku.")).toBeVisible();
    await choice(record, "Kako je doktor javio").selectOption({ label: "osobno" });
    await button(record, "Upiši korekciju").click();
    await expect(
      statusWith(ownerPage, "Korekcija je upisana. Posao je u statusu KOREKCIJA."),
    ).toBeVisible();
    await expect(openCorrections(ownerPage)).toContainText(
      new RegExp(
        `${dentist.dentistName} · .* · upisao/la ${DEMO_ACCOUNTS.owner.fullName} \\(osobno\\)`,
      ),
    );

    await button(ownerPage, "Vrati u proizvodnju Zahtjev za korekciju 1").click();
    const back = dialogNamed(ownerPage, "Vrati posao u proizvodnju");
    await expect(choice(back, "Faza od koje se posao nastavlja").locator("option")).toHaveText([
      "Odaberite fazu",
      `1. ${PLAIN_STAGES[0]} (završena: radi se ponovno)`,
      `2. ${PLAIN_STAGES[1]} (završena: radi se ponovno)`,
      `3. ${PLAIN_STAGES[2]} (završena: radi se ponovno)`,
    ]);
    await chooseContaining(choice(back, "Faza od koje se posao nastavlja"), PLAIN_STAGES[2]);
    await field(back, "Uputa zaposlenicima").fill("Pojačati kontaktnu točku.");
    await button(back, "Vrati u proizvodnju").click();
    await expect(statusWith(ownerPage, "Posao je vraćen u proizvodnju.")).toBeVisible();
    await expect(shown(ownerPage, "ZAPOČETO")).toBeVisible();
    await ownerPage.context().close();

    const rows = await stagesOf(owner, job.id);
    expect(rows).toMatchObject([
      { round: 1, sequence: 1, status: "completed" },
      { round: 1, sequence: 2, status: "completed" },
      { round: 1, sequence: 3, status: "completed" },
      { round: 2, sequence: 3, name: PLAIN_STAGES[2], status: "available" },
    ]);
    const returned = await jobState(owner, job.id);
    expect(returned).toMatchObject({ status: "started", current_stage_name: PLAIN_STAGES[2] });
    expect(returned?.completed_at).toBeNull();

    // The new stage is completed: the job is done again.
    await completeStage(owner, rows[3]?.id as string, "Kontaktna točka pojačana.");
    expect(await jobState(owner, job.id)).toMatchObject({ status: "done" });
    // The dentist sees that the laboratory entered the request, and nobody by name.
    await page.goto(`/doktor/poslovi/${job.id}`);
    await expect(reviewHistory(page)).toContainText("upisao laboratorij (osobno)");
    await expect(page.getByRole("main")).not.toContainText(DEMO_ACCOUNTS.owner.fullName);
  });

  test("a second correction while one is open is not lost: the job stays in correction until both are handled", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist);
    const [first] = job.stageIds as [string, string, string];
    expect((await ana.api.rpc("take_stage", { p_stage_id: first })).error).toBeNull();

    // The same request arriving twice (a bad connection) is one request.
    const key = crypto.randomUUID();
    const send = () =>
      dentist.api.rpc("request_correction", {
        p_job_id: job.id,
        p_description: "Prvi zahtjev: rub je previsok.",
        p_request_key: key,
      });
    const [one, two] = await Promise.all([send(), send()]);
    expect(one.error).toBeNull();
    expect(two.error).toBeNull();
    expect(one.data).toBe(two.data);
    // A second, different request while the first is open.
    await requestCorrection(dentist.api, job.id, "Drugi zahtjev: boja je presvijetla.");

    const requests = await owner
      .from("correction_requests")
      .select("description, status")
      .eq("job_id", job.id)
      .order("description");
    expect(requests.data).toEqual([
      { description: "Drugi zahtjev: boja je presvijetla.", status: "open" },
      { description: "Prvi zahtjev: rub je previsok.", status: "open" },
    ]);
    // The stage was paused once, and remembers what it was.
    const paused = await owner
      .from("job_stages")
      .select("status, paused_from, assignee_id")
      .eq("id", first)
      .single();
    expect(paused.data).toEqual({
      status: "paused",
      paused_from: "in_progress",
      assignee_id: ana.id,
    });

    // The owner sees both, and answers each on its own.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    const waiting = openCorrections(ownerPage);
    await expect(waiting.getByRole("listitem")).toHaveCount(2);
    await expect(waiting).toContainText("Prvi zahtjev: rub je previsok.");
    await expect(waiting).toContainText("Drugi zahtjev: boja je presvijetla.");

    const firstRequest = waiting
      .getByRole("listitem")
      .filter({ hasText: "Prvi zahtjev: rub je previsok." });
    await firstRequest.getByRole("button", { name: /^Vrati u proizvodnju/ }).click();
    const back = dialogNamed(ownerPage, "Vrati posao u proizvodnju");
    await chooseContaining(choice(back, "Faza od koje se posao nastavlja"), PLAIN_STAGES[0]);
    await field(back, "Uputa zaposlenicima").fill("Skratiti rub.");
    await button(back, "Vrati u proizvodnju").click();
    await expect(
      statusWith(
        ownerPage,
        "Zahtjev je riješen. Posao ostaje u korekciji dok ne riješite i ostale zahtjeve.",
      ),
    ).toBeVisible();

    // One is handled, the other still waits: the job is still in correction and the
    // employee still cannot work on it.
    await expect(shown(ownerPage, "KOREKCIJA")).toBeVisible();
    await expect(openCorrections(ownerPage).getByRole("listitem")).toHaveCount(1);
    await expect(openCorrections(ownerPage)).toContainText("Drugi zahtjev: boja je presvijetla.");
    expect(await jobState(owner, job.id)).toMatchObject({ status: "correction" });
    expect((await stagesOf(owner, job.id))[0]).toMatchObject({ status: "paused" });
    expect(await tryToComplete(ana.api, first)).toBe("stage_not_in_progress");

    // The second is declined: now the work goes on, with the instruction of the first.
    await button(ownerPage, "Odbij korekciju Zahtjev za korekciju 1").click();
    const decline = dialogNamed(ownerPage, "Odbij korekciju");
    await field(decline, "Objašnjenje doktoru").fill("Boja odgovara narudžbi.");
    await button(decline, "Odbij korekciju").click();
    await expect(statusWith(ownerPage, "Korekcija je odbijena.")).toBeVisible();
    await expect(shown(ownerPage, "ZAPOČETO")).toBeVisible();
    await expect(openCorrections(ownerPage)).toHaveCount(0);
    await ownerPage.context().close();

    expect(await jobState(owner, job.id)).toMatchObject({
      status: "started",
      correction_from: null,
    });
    expect((await stagesOf(owner, job.id))[0]).toMatchObject({
      status: "in_progress",
      assignee_id: ana.id,
    });
    const handled = await owner
      .from("correction_requests")
      .select("description, status, decline_reason")
      .eq("job_id", job.id)
      .order("description");
    expect(handled.data).toEqual([
      {
        description: "Drugi zahtjev: boja je presvijetla.",
        status: "declined",
        decline_reason: "Boja odgovara narudžbi.",
      },
      { description: "Prvi zahtjev: rub je previsok.", status: "returned", decline_reason: null },
    ]);
    // A request that is handled cannot be handled again.
    const again = await owner.rpc("resolve_correction", {
      p_correction_id: one.data as string,
      p_decision: "decline",
      p_explanation: "Još jednom.",
    });
    expect(again.error?.message).toBe("correction_already_resolved");
    await completeStage(ana.api, first, "Rub skraćen.");
  });
});
