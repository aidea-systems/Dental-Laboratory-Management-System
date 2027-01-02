import { expect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS, DEMO_CLINIC, uniqueName } from "./support/env";
import {
  lotRemaining,
  newEmployee,
  newMaterial,
  newProductionJob,
  ownerApi,
  TEST_PATIENT,
} from "./support/jobs";
import {
  alertWith,
  button,
  choice,
  chooseContaining,
  dialogNamed,
  field,
  freshWindow,
  heading,
  jobCard,
  navLink,
  ownerWindow,
  rowOf,
  shown,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Phase 5, SRS 26.2, Scenario 2 ("Employee Production Workflow"), and the phase's "Done
// when" items:
//
//   - two simultaneous "Preuzmi" requests give exactly one winner
//   - a double tap on "Završi fazu" completes once
//   - taking a job is at most two taps from the home screen
//   - nothing in the interface looks like a timer
//   - reassignment history shows who, from whom, when and why
//
// Step 7 of the scenario (materials and LOT numbers) came with Phase 6; the rest of the
// materials module is in scenario-7-material-traceability.spec.ts.
//
// Every test makes its own employees and its own jobs. The employees, the patient and the
// notes are invented.

const assignments = (page: Page) => page.getByRole("region", { name: "Povijest dodjela" });
const DATE_AND_TIME = /^\d{2}\.\d{2}\.\d{4}\. \d{2}:\d{2}$/;

test.describe("scenario 2: an employee takes a job and completes a stage", () => {
  test("from the home screen: two taps to take a job, a note to complete the stage, a colleague gets the next one", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const owner = await ownerApi();
    const patient = uniqueName("Pacijent Probni", testInfo);
    const phrase = uniqueName("Sve prema uputi", testInfo);
    const [ana, boris, job, material] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newEmployee(owner, testInfo, "Boris"),
      newProductionJob(owner, testInfo, {
        patientName: patient,
        labInstruction: "Boja A2, paziti na rub.",
      }),
      newMaterial(owner, testInfo),
      owner.from("note_phrases").insert({ body: phrase }),
    ]);

    // 1. and 2. The employee logs in and sees "Moji poslovi" first.
    await signInEmployee(page, ana);
    await expect(shown(page, "Nemate poslova u radu.")).toBeVisible();

    // 3. to 5. Two taps from the home screen: "Dostupni", then "Preuzmi".
    await navLink(page, "Dostupni").click();
    await button(page, `Preuzmi ${job.number}, ${patient}`).click();
    await expect(statusWith(page, "Posao je vaš.")).toBeVisible();
    await expect(jobCard(page, job.number)).toHaveCount(0);

    // 6. The job appears under "Moji poslovi", with what an employee needs and no more.
    await navLink(page, "Moji poslovi").click();
    const card = jobCard(page, job.number);
    await expect(card).toContainText("Faza: Priprema");
    await expect(card).toContainText("U radu");
    await expect(card).toContainText("Radite vi");
    await expect(card).toContainText(job.workTypeName);
    await expect(card).toContainText(DEMO_CLINIC);
    await expect(card).toContainText("Hitno");

    await rowOf(page, job.number).click();
    await expect(page).toHaveURL(new RegExp(`/zaposlenik/poslovi/${job.id}$`));
    await expect(heading(page, job.number)).toBeVisible();
    await expect(shown(page, "Boja A2, paziti na rub.")).toBeVisible();
    await expect(shown(page, "Ovu fazu radite vi.")).toBeVisible();
    // D1 and SRS 7.7: of the patient the name alone, which is what the job is called
    // (the owner, 2027-01-01), and none of the clinic's files or messages. (The
    // laboratory's own notes and files are there since Phase 7.)
    await expect(heading(page, patient)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Datoteke", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^Poruke/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Interne napomene" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pacijent", exact: true })).toHaveCount(0);

    // 8. A production note is required.
    await page.getByRole("link", { name: "Završi fazu", exact: true }).click();
    await expect(heading(page, "Završi fazu")).toBeVisible();
    await expect(shown(page, `Posao ${patient}, faza „Priprema“`)).toBeVisible();
    await button(page, "Završi fazu").click();
    await expect(shown(page, "Upišite napomenu: kratko opišite što je napravljeno.")).toBeVisible();

    // A sentence the owner prepared is one tap; it is added to what is already written.
    await field(page, "Napomena").fill("Modeli izliveni.");
    await button(page, phrase).click();
    await expect(field(page, "Napomena")).toHaveValue(`Modeli izliveni.\n${phrase}`);

    // 7. The employee records the material and its LOT number, with the quantity.
    await button(page, "Dodaj materijal").click();
    const used = page.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(used, "Materijal"), material.name);
    await chooseContaining(choice(used, "LOT"), material.lotNumber);
    await field(used, "Količina (g)").fill("1,5");

    // 10. The next stage goes straight to a colleague.
    await expect(shown(page, "Sljedeća je faza „Izrada“. Tko je radi?")).toBeVisible();
    await page.getByRole("radio", { name: "Predaj kolegi" }).check();
    await choice(page, "Kolega").selectOption({ label: boris.name });

    // An unsent form survives a refresh of the page.
    await page.reload();
    await expect(shown(page, "Vratili smo napomenu koju ste počeli pisati.")).toBeVisible();
    await expect(field(page, "Napomena")).toHaveValue(`Modeli izliveni.\n${phrase}`);
    await expect(page.getByRole("radio", { name: "Predaj kolegi" })).toBeChecked();
    await expect(choice(page, "Kolega")).toHaveValue(boris.id);
    await expect(choice(used, "Materijal")).toHaveValue(material.id);
    await expect(choice(used, "LOT")).toHaveValue(material.lotId);
    await expect(field(used, "Količina (g)")).toHaveValue("1,5");

    // 9. The employee completes the stage.
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    await expect(page).toHaveURL(/\/zaposlenik$/);
    await expect(jobCard(page, job.number)).toHaveCount(0);

    const stages = await owner
      .from("job_stages")
      .select("name, status, assignee_id, completed_by, note")
      .eq("job_id", job.id)
      .order("sequence");
    expect(stages.data).toEqual([
      {
        name: "Priprema",
        status: "completed",
        assignee_id: ana.id,
        completed_by: ana.id,
        note: `Modeli izliveni.\n${phrase}`,
      },
      {
        name: "Izrada",
        status: "in_progress",
        assignee_id: boris.id,
        completed_by: null,
        note: null,
      },
      { name: "Kontrola", status: "pending", assignee_id: null, completed_by: null, note: null },
    ]);
    expect(await lotRemaining(owner, material.lotId)).toBe(48.5);

    // The colleague is notified, and the job is under their "Moji poslovi".
    const borisPage = await freshWindow(browser);
    await signInEmployee(borisPage, boris);
    await expect(jobCard(borisPage, job.number)).toContainText("Faza: Izrada");
    await expect(jobCard(borisPage, job.number)).toContainText("Radite vi");
    await borisPage.getByRole("link", { name: /Otvori obavijesti/ }).click();
    await borisPage
      .getByRole("link", {
        name: new RegExp(`${ana.name} vam je predao/la fazu „Izrada“ na poslu ${patient}\\.`),
      })
      .click();
    await expect(borisPage).toHaveURL(new RegExp(`/zaposlenik/poslovi/${job.id}$`));

    // 11. Everything is in the history: who had which stage, and what was done.
    const handover = assignments(borisPage).getByRole("listitem").first();
    await expect(handover).toContainText("Predano kolegi · Faza „Izrada“");
    await expect(handover.getByRole("definition")).toHaveText([
      ana.name,
      ana.name,
      boris.name,
      DATE_AND_TIME,
    ]);
    await expect(shown(borisPage, "Završena je faza „Priprema“. Slijedi „Izrada“.")).toBeVisible();
    await expect(shown(borisPage, "Preuzeta je faza „Priprema“.")).toBeVisible();
    await expect(shown(borisPage, `Napomena: Modeli izliveni.\n${phrase}`)).toBeVisible();
    await borisPage.context().close();

    // "Moja aktivnost" (D7): the stage, the day and the person's own note.
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Moja aktivnost/ })
      .click();
    await expect(heading(page, "Moja aktivnost")).toBeVisible();
    const entry = page.getByRole("main").getByRole("listitem").filter({ hasText: job.number });
    await expect(entry).toContainText(`Posao ${patient} (${job.number}), faza „Priprema“`);
    await expect(entry).toContainText("Modeli izliveni.");
    await expect(entry).toContainText(`${material.name} · LOT ${material.lotNumber} · 1,5 g`);
    await expect(entry.getByRole("link")).toHaveCount(0);
  });

  test("two employees press Preuzmi at the same moment: exactly one gets the job", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const owner = await ownerApi();
    const [ana, boris, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newEmployee(owner, testInfo, "Boris"),
      newProductionJob(owner, testInfo),
    ]);
    const borisPage = await freshWindow(browser);
    await Promise.all([signInEmployee(page, ana), signInEmployee(borisPage, boris)]);
    await Promise.all([page.goto("/zaposlenik/dostupni"), borisPage.goto("/zaposlenik/dostupni")]);
    const take = `Preuzmi ${job.number}, ${TEST_PATIENT}`;
    await expect(button(page, take)).toBeVisible();
    await expect(button(borisPage, take)).toBeVisible();

    await Promise.all([button(page, take).click(), button(borisPage, take).click()]);
    // Each of them is told how it went: "yours", or who was faster.
    const outcome = (window: Page) =>
      statusWith(window, "Posao je vaš.").or(alertWith(window, "Ovaj posao je upravo preuzeo/la"));
    await Promise.all([
      expect(outcome(page)).toBeVisible(),
      expect(outcome(borisPage)).toBeVisible(),
    ]);

    const stage = await owner
      .from("job_stages")
      .select("status, assignee_id")
      .eq("id", job.stageIds[0])
      .single();
    expect(stage.data?.status).toBe("in_progress");
    const anaWon = stage.data?.assignee_id === ana.id;
    expect(anaWon || stage.data?.assignee_id === boris.id).toBe(true);
    const [winner, winnerPage, loserPage] = anaWon
      ? [ana, page, borisPage]
      : [boris, borisPage, page];

    // BUILD_PHASES 4.3: whoever was second is told who was first.
    await expect(statusWith(winnerPage, "Posao je vaš.")).toBeVisible();
    await expect(
      alertWith(loserPage, `Ovaj posao je upravo preuzeo/la ${winner.name}.`),
    ).toBeVisible();
    await expect(statusWith(loserPage, "Posao je vaš.")).toHaveCount(0);
    // Neither list offers the job any more.
    await expect(jobCard(page, job.number)).toHaveCount(0);
    await expect(jobCard(borisPage, job.number)).toHaveCount(0);

    const taken = await owner
      .from("stage_assignments")
      .select("kind, to_profile_id")
      .eq("stage_id", job.stageIds[0]);
    expect(taken.data).toEqual([{ kind: "taken", to_profile_id: winner.id }]);
    await borisPage.context().close();

    // The same race without a screen in the way, several times over.
    const more = await Promise.all(
      Array.from({ length: 5 }, () => newProductionJob(owner, testInfo)),
    );
    for (const other of more) {
      const [first, second] = await Promise.all([
        ana.api.rpc("take_stage", { p_stage_id: other.stageIds[0] }),
        boris.api.rpc("take_stage", { p_stage_id: other.stageIds[0] }),
      ]);
      expect(first.error).toBeNull();
      expect(second.error).toBeNull();
      const results = [
        { who: ana, row: first.data?.[0] },
        { who: boris, row: second.data?.[0] },
      ];
      const winners = results.filter((result) => result.row?.taken === true);
      const losers = results.filter((result) => result.row?.taken === false);
      expect(winners, other.number).toHaveLength(1);
      expect(losers, other.number).toHaveLength(1);
      expect(losers[0]?.row?.assignee_name).toBe(winners[0]?.who.name);

      const kept = await owner
        .from("stage_assignments")
        .select("to_profile_id")
        .eq("stage_id", other.stageIds[0]);
      expect(kept.data).toEqual([{ to_profile_id: winners[0]?.who.id }]);
    }
  });

  test("a double tap on Završi fazu completes the stage once", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const [ana, job, second] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newProductionJob(owner, testInfo),
    ]);
    for (const taken of [job, second]) {
      const result = await ana.api.rpc("take_stage", { p_stage_id: taken.stageIds[0] });
      expect(result.error).toBeNull();
    }

    await signInEmployee(page, ana);
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await field(page, "Napomena").fill("Gotovo, bez primjedbi.");
    await page.getByRole("checkbox", { name: "Nije korišten materijal" }).check();
    await button(page, "Završi fazu").dblclick();
    await expect(page).toHaveURL(/\/zaposlenik$/);
    await expect(statusWith(page, "Faza je završena.")).toHaveCount(1);

    const completed = await owner
      .from("job_events")
      .select("details")
      .eq("job_id", job.id)
      .eq("type", "stage.completed");
    expect(completed.data).toEqual([
      { details: { stage: "Priprema", next: "Izrada", handover: "queue" } },
    ]);
    const stages = await owner
      .from("job_stages")
      .select("name, status")
      .eq("job_id", job.id)
      .order("sequence");
    // The second stage is free: a second completion would have gone on to it.
    expect(stages.data).toEqual([
      { name: "Priprema", status: "completed" },
      { name: "Izrada", status: "available" },
      { name: "Kontrola", status: "pending" },
    ]);

    // The same request arriving twice at the database itself (a bad connection that sends
    // again): both are answered without an error, and the stage is completed once.
    const request = {
      p_stage_id: second.stageIds[0],
      p_note: "Poslano dvaput.",
      p_request_id: crypto.randomUUID(),
      p_materials: [],
    };
    const [one, two] = await Promise.all([
      ana.api.rpc("complete_stage", request),
      ana.api.rpc("complete_stage", request),
    ]);
    expect(one.error).toBeNull();
    expect(two.error).toBeNull();
    const events = await owner
      .from("job_events")
      .select("id")
      .eq("job_id", second.id)
      .eq("type", "stage.completed");
    expect(events.data).toHaveLength(1);
    // A different request for the same stage is refused: it is completed already.
    const again = await ana.api.rpc("complete_stage", {
      ...request,
      p_request_id: crypto.randomUUID(),
    });
    expect(again.error?.message).toBe("stage_not_in_progress");
  });

  test("nothing on an employee's screens looks like a timer", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const [ana, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newProductionJob(owner, testInfo),
    ]);
    const taken = await ana.api.rpc("take_stage", { p_stage_id: job.stageIds[0] });
    expect(taken.error).toBeNull();
    await signInEmployee(page, ana);

    // SRS 7.3: "There must be no START/STOP timer or employee time-tracking mechanism."
    const TIMER_WORDS =
      /\b(start|stop|pokreni|zaustavi|pauziraj|nastavi mjerenje|trajanje|proteklo|štoperic\w*|mjerenje vremena|radno vrijeme|radni sati|početak)\b/i;
    const CLOCK = /\b\d{1,2}:\d{2}\b/;
    const screens = [
      { address: "/zaposlenik", shows: "Radite vi", clock: false },
      { address: "/zaposlenik/dostupni", shows: "Dostupni poslovi", clock: false },
      { address: "/zaposlenik/svi", shows: "Svi poslovi", clock: false },
      { address: `/zaposlenik/poslovi/${job.id}/zavrsi`, shows: "Napomena", clock: false },
      // The history of a job says when each thing happened: a time of day, not a count.
      { address: `/zaposlenik/poslovi/${job.id}`, shows: "Ovu fazu radite vi.", clock: true },
    ];

    for (const screen of screens) {
      await page.goto(screen.address);
      const main = page.getByRole("main");
      await expect(main.getByText(screen.shows).first()).toBeVisible();
      const before = await main.innerText();

      expect(before, screen.address).not.toMatch(TIMER_WORDS);
      if (!screen.clock) expect(before, screen.address).not.toMatch(CLOCK);
      await expect(page.getByRole("timer")).toHaveCount(0);
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /start|stop|pokreni|zaustavi/i })).toHaveCount(
        0,
      );

      // Nothing counts: the screen says the same after a few seconds.
      await page.waitForTimeout(2500);
      expect(await main.innerText(), screen.address).toBe(before);
    }
  });

  test("a job that is finished leaves the employee's lists and stays in Moja aktivnost", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const [ana, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
    ]);
    const taken = await ana.api.rpc("take_stage", { p_stage_id: job.stageIds[0] });
    expect(taken.error).toBeNull();
    // "Nastavljam ja" twice, then the last stage.
    for (const [index, stageId] of job.stageIds.entries()) {
      const last = index === job.stageIds.length - 1;
      const done = await ana.api.rpc("complete_stage", {
        p_stage_id: stageId,
        p_note: `Napomena ${index + 1}`,
        p_request_id: crypto.randomUUID(),
        p_next_assignee_id: last ? undefined : ana.id,
        p_materials: [],
      });
      expect(done.error, `stage ${index + 1}`).toBeNull();
    }
    const finished = await owner.from("jobs").select("status").eq("id", job.id).single();
    expect(finished.data?.status).toBe("done");

    await signInEmployee(page, ana);
    await expect(jobCard(page, job.number)).toHaveCount(0);
    await page.goto("/zaposlenik/svi");
    await expect(heading(page, "Svi poslovi")).toBeVisible();
    await expect(jobCard(page, job.number)).toHaveCount(0);

    // An old link or notification says so plainly.
    await page.goto(`/zaposlenik/poslovi/${job.id}`);
    await expect(shown(page, "Ovaj posao više nije među poslovima u izradi.")).toBeVisible();
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await expect(shown(page, "Ovu fazu trenutačno ne možete završiti.")).toBeVisible();

    await page.goto("/zaposlenik/aktivnost");
    const entries = page.getByRole("main").getByRole("listitem").filter({ hasText: job.number });
    await expect(entries).toHaveCount(3);
    await expect(entries.first()).toContainText("faza „Kontrola“");
    await expect(entries.first()).toContainText("Napomena 3");
  });
});

test.describe("the owner assigns and reassigns, and employees take over", () => {
  test("the assignment history says who, from whom, to whom, when and why", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const ownerName = DEMO_ACCOUNTS.owner.fullName;
    const [ana, boris, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newEmployee(owner, testInfo, "Boris"),
      newProductionJob(owner, testInfo),
    ]);
    const page = await ownerWindow(browser);
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(heading(page, job.number)).toBeVisible();
    await expect(assignments(page)).toContainText("Fazu još nitko nije preuzeo.");

    // The owner gives the free stage to Ana. No reason is asked for.
    await button(page, "Dodijeli Priprema").click();
    const assign = dialogNamed(page, "Dodijeli fazu „Priprema“");
    await button(assign, "Dodijeli").click();
    await expect(shown(page, "Odaberite zaposlenika.")).toBeVisible();
    await choice(assign, "Zaposlenik").selectOption({ label: ana.name });
    await button(assign, "Dodijeli").click();
    await expect(statusWith(page, "Faza je dodijeljena.")).toBeVisible();
    await expect(shown(page, `Radi: ${ana.name}`)).toBeVisible();

    // The owner moves it to Boris: that needs a reason.
    await button(page, "Premjesti Priprema").click();
    const move = dialogNamed(page, "Premjesti fazu „Priprema“");
    await expect(move).toContainText(`Fazu trenutačno radi ${ana.name}.`);
    await choice(move, "Zaposlenik").selectOption({ label: boris.name });
    await button(move, "Premjesti").click();
    await expect(shown(page, "Upišite razlog.")).toBeVisible();
    await field(move, "Razlog").fill("Ana radi hitan posao.");
    await button(move, "Premjesti").click();
    await expect(statusWith(page, "Faza je dodijeljena.").last()).toBeVisible();
    await expect(shown(page, `Radi: ${boris.name}`)).toBeVisible();

    // Newest first: who did it, from whom, to whom, when and why.
    const entries = assignments(page).getByRole("listitem");
    await expect(entries).toHaveCount(2);
    await expect(entries.nth(0)).toContainText("Premjestio vlasnik · Faza „Priprema“");
    await expect(entries.nth(0).getByRole("term")).toHaveText([
      "Tko:",
      "Od koga:",
      "Kome:",
      "Kada:",
      "Razlog:",
    ]);
    await expect(entries.nth(0).getByRole("definition")).toHaveText([
      ownerName,
      ana.name,
      boris.name,
      DATE_AND_TIME,
      "Ana radi hitan posao.",
    ]);
    await expect(entries.nth(1)).toContainText("Dodijelio vlasnik · Faza „Priprema“");
    await expect(entries.nth(1).getByRole("definition")).toHaveText([
      ownerName,
      ana.name,
      DATE_AND_TIME,
    ]);

    // Both are told (SRS 15.1): the new assignee, and the one who no longer has the stage.
    const told = async (employee: typeof ana) => {
      const rows = await employee.api
        .from("notifications")
        .select("type, payload")
        .eq("job_id", job.id)
        .order("type");
      return rows.data;
    };
    expect(await told(ana)).toEqual([
      { type: "stage_assigned", payload: { number: job.number, stage: "Priprema" } },
      { type: "stage_reassigned", payload: { number: job.number, stage: "Priprema" } },
    ]);
    expect(await told(boris)).toEqual([
      { type: "stage_assigned", payload: { number: job.number, stage: "Priprema" } },
    ]);

    // Ana takes the stage back from Boris herself (SRS 7.5): a reason is required, and a
    // frequent one is a single tap.
    const anaPage = await freshWindow(browser);
    await signInEmployee(anaPage, ana);
    await navLink(anaPage, "Svi poslovi").click();
    await expect(jobCard(anaPage, job.number)).toContainText(`Radi: ${boris.name}`);
    await rowOf(anaPage, job.number).click();
    await expect(shown(anaPage, `Ovu fazu radi ${boris.name}.`)).toBeVisible();
    await button(anaPage, "Preuzmi od kolege").click();
    const takeOver = dialogNamed(anaPage, "Preuzmi fazu „Priprema“");
    await button(takeOver, "Preuzmi fazu").click();
    await expect(shown(anaPage, "Upišite razlog.")).toBeVisible();
    await button(takeOver, "Kolega nije na poslu.").click();
    await expect(field(takeOver, "Razlog")).toHaveValue("Kolega nije na poslu.");
    await button(takeOver, "Preuzmi fazu").click();
    await expect(statusWith(anaPage, "Faza je sada vaša.")).toBeVisible();
    await expect(shown(anaPage, "Ovu fazu radite vi.")).toBeVisible();

    const takenOver = assignments(anaPage).getByRole("listitem").first();
    await expect(takenOver).toContainText("Preuzeto od kolege · Faza „Priprema“");
    await expect(takenOver.getByRole("definition")).toHaveText([
      ana.name,
      boris.name,
      ana.name,
      DATE_AND_TIME,
      "Kolega nije na poslu.",
    ]);
    expect(await told(boris)).toEqual([
      { type: "stage_assigned", payload: { number: job.number, stage: "Priprema" } },
      {
        type: "stage_taken_over",
        payload: { number: job.number, stage: "Priprema", by: ana.name },
      },
    ]);
    await anaPage.context().close();

    // The owner completes the stage in Ana's place and gives the next one to Boris.
    await page.reload();
    await expect(assignments(page).getByRole("listitem")).toHaveCount(3);
    await button(page, "Završi fazu Priprema").click();
    const complete = dialogNamed(page, "Završi fazu „Priprema“");
    await button(complete, "Završi fazu").click();
    await expect(shown(page, "Upišite napomenu: kratko opišite što je napravljeno.")).toBeVisible();
    await field(complete, "Napomena").fill("Završio vlasnik, Ana je na terenu.");
    await complete.getByRole("checkbox", { name: "Nije korišten materijal" }).check();
    await complete.getByRole("radio", { name: "Dodijeli zaposleniku" }).check();
    await choice(complete, "Zaposlenik").selectOption({ label: boris.name });
    await button(complete, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    await expect(shown(page, "Napomena: Završio vlasnik, Ana je na terenu.")).toBeVisible();
    await expect(shown(page, `Završio/la: ${ownerName}`)).toBeVisible();
    await expect(assignments(page).getByRole("listitem").first()).toContainText(
      "Dodijelio vlasnik · Faza „Izrada“",
    );

    // And puts the next stage back among the free ones.
    await button(page, "Premjesti Izrada").click();
    const release = dialogNamed(page, "Premjesti fazu „Izrada“");
    await choice(release, "Zaposlenik").selectOption({ label: "Nitko: vrati među dostupne" });
    await field(release, "Razlog").fill("Boris je na bolovanju.");
    await button(release, "Premjesti").click();
    await expect(statusWith(page, "Faza je vraćena među dostupne.")).toBeVisible();
    const released = assignments(page).getByRole("listitem").first();
    await expect(released).toContainText("Vraćeno među dostupne · Faza „Izrada“");
    await expect(released.getByRole("definition")).toHaveText([
      ownerName,
      boris.name,
      "Nikome (među dostupne)",
      DATE_AND_TIME,
      "Boris je na bolovanju.",
    ]);
    await expect(assignments(page).getByRole("listitem")).toHaveCount(5);
    await page.context().close();

    // Nothing of the history can be rewritten, not even by the owner.
    const changed = await owner
      .from("stage_assignments")
      .update({ reason: "Prepravljeno" })
      .eq("job_id", job.id)
      .select("id");
    expect(changed.error?.code).toBe("42501");
  });

  test("the owner keeps the quick phrases employees add to a note", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const ana = await newEmployee(owner, testInfo, "Ana");
    const phrase = uniqueName("Bez primjedbi", testInfo);
    const page = await ownerWindow(browser);

    await page.goto("/vlasnik/brze-napomene");
    await expect(heading(page, "Brze napomene")).toBeVisible();
    await button(page, "Nova napomena").click();
    const dialog = dialogNamed(page, "Nova napomena");
    await button(dialog, "Spremi").click();
    await expect(shown(page, "Ovo polje je obavezno.")).toBeVisible();
    await field(dialog, "Tekst napomene").fill(phrase);
    await button(dialog, "Spremi").click();
    await expect(statusWith(page, "Brza napomena je dodana.")).toBeVisible();
    const row = page.getByRole("main").getByRole("listitem").filter({ hasText: phrase });
    await expect(row).toBeVisible();

    // The same sentence twice is refused, whatever its capitals.
    await button(page, "Nova napomena").click();
    await field(dialogNamed(page, "Nova napomena"), "Tekst napomene").fill(phrase.toUpperCase());
    await button(dialogNamed(page, "Nova napomena"), "Spremi").click();
    await expect(shown(page, "Takva napomena već postoji.")).toBeVisible();
    await button(dialogNamed(page, "Nova napomena"), "Odustani").click();

    const offered = async () => {
      const rows = await ana.api.from("note_phrases").select("body").eq("body", phrase);
      return rows.data?.length;
    };
    expect(await offered()).toBe(1);

    // Taken out of use: employees no longer get it, the owner still sees it.
    await button(page, `Prestani nuditi ${phrase}`).click();
    await expect(statusWith(page, "Napomena se više ne nudi zaposlenicima.")).toBeVisible();
    await expect(row).toContainText("Ne nudi se");
    expect(await offered()).toBe(0);

    // An employee cannot write the list.
    const added = await ana.api.from("note_phrases").insert({ body: `${phrase} 2` });
    expect(added.error?.code).toBe("42501");
    await page.context().close();
  });
});
