import { expect, test, type Page } from "@playwright/test";
import { authFile, uniqueName } from "./support/env";
import {
  addWorkType,
  dayFromToday,
  finishJob,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newInquiry,
  newMaterial,
  ownerApi,
} from "./support/jobs";
import {
  button,
  field,
  heading,
  jobsTab,
  rowOf,
  searchJobs,
  section,
  shown,
  statusWith,
} from "./support/screen";

// Phase 8: the owner's dashboard, the views of the jobs and the search (SRS 16, 17, 21),
// and the phase's "Done when" items that a browser can show:
//
//   - every number of the dashboard opens the matching filtered list
//   - no amount of money appears on the dashboard
//   - the search ignores diacritics ("zivkovic" finds "Živković")
//   - the deadline is announced once per job, not once a day
//
// Scenario 6 itself is in `scenario-6-completion-delivery.spec.ts`; the speed with 5,000
// jobs is measured in the database (`supabase/tests/170_scale.test.sql`).
//
// The lists are shared by every test, so a test narrows them to a clinic of its own, or
// looks for its own job by number. Patients are invented.

test.use({ storageState: authFile("owner") });

const JOBS = "/vlasnik/poslovi";
const numbers = (page: Page) => section(page, "Stanje poslova");
/** A tile of the dashboard: its name is the number followed by what it counts. */
const tile = (page: Page, label: string | RegExp) =>
  numbers(page).getByRole("link", {
    name: typeof label === "string" ? new RegExp(`^\\d+\\s*${label}$`) : label,
  });
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("the owner's dashboard", () => {
  test("every number opens the list it counts, and nothing on it is money or a patient", async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const patient = uniqueName("Pacijent Probni Pregled", testInfo);
    const stageName = uniqueName("Glazura šč", testInfo);
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const late = await newClinicJob(owner, testInfo, dentist, {
      patientName: patient,
      expectedDate: dayFromToday(-3),
      stageNames: [stageName, "Izrada", "Kontrola"],
    });
    const soon = await newClinicJob(owner, testInfo, dentist, { expectedDate: dayFromToday(1) });
    const finished = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: dayFromToday(20),
    });
    await finishJob(owner, finished);
    expect((await ana.api.rpc("take_stage", { p_stage_id: late.stageIds[0] })).error).toBeNull();

    await page.goto("/vlasnik");
    await expect(numbers(page).getByRole("link")).toHaveCount(8);

    // Each number is a link to the list it counts (SRS 16.3: actionable).
    const targets: [label: string | RegExp, address: string][] = [
      ["Aktivni poslovi", `${JOBS}?status=u-izradi`],
      ["Novi upiti", `${JOBS}/upiti`],
      ["Kasne", `${JOBS}?rok=kasni`],
      [/^\d+\s*Rok u iduć/, `${JOBS}?rok=uskoro`],
      ["Korekcije čekaju odluku", `${JOBS}?status=korekcija`],
      ["Čekaju isporuku", `${JOBS}?isporuka=ceka`],
      ["Nepročitani razgovori", "/vlasnik/poruke"],
      ["Završeno ovaj mjesec", `${JOBS}?zavrseno=mjesec`],
    ];
    for (const [label, address] of targets) {
      await expect(tile(page, label), String(label)).toHaveAttribute("href", address);
    }
    // The test's own jobs are counted: at least one of each kind.
    for (const label of ["Aktivni poslovi", "Kasne", "Čekaju isporuku", "Završeno ovaj mjesec"]) {
      const text = await tile(page, label).innerText();
      expect(Number.parseInt(text, 10), label).toBeGreaterThanOrEqual(1);
    }

    // SRS 16.2 and BUILD_PHASES 3.4: no amount of money. (A job is called by its patient
    // since 2027-01-01, the owner's own words, so the recent activity can name one.)
    const main = page.getByRole("main");
    await expect(main).not.toContainText("€");
    await expect(main).not.toContainText(/EUR|HRK|\bkn\b/);
    for (const name of ["Poslovi po fazama", "Zaposlenici", "Nedavne aktivnosti"]) {
      await expect(section(page, name)).toBeVisible();
    }
    await expect(section(page, "Nedavne aktivnosti").getByRole("link").first()).toBeVisible();
    // What was on the page before is still there.
    await expect(page.getByRole("heading", { name: "Čekaju odobrenje" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Upiti koji čekaju vašu odluku" }),
    ).toBeVisible();

    // The lists behind the numbers, narrowed to the test's own clinic: exactly the jobs
    // each number counts.
    const ofClinic = async (query: string, has: string[], hasNot: string[]) => {
      await page.goto(`${JOBS}?${query}&ordinacija=${dentist.clinicId}`);
      for (const number of has) await expect(rowOf(page, number), query).toBeVisible();
      for (const number of hasNot) await expect(rowOf(page, number), query).toHaveCount(0);
    };
    await tile(page, "Kasne").click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\?rok=kasni$/);
    await expect(heading(page, "Poslovi")).toBeVisible();
    await ofClinic("rok=kasni", [late.number], [soon.number, finished.number]);
    await expect(rowOf(page, late.number)).toContainText("Kasni");
    await ofClinic("rok=uskoro", [soon.number], [late.number, finished.number]);
    await ofClinic("status=u-izradi", [late.number, soon.number], [finished.number]);
    await ofClinic("isporuka=ceka", [finished.number], [late.number, soon.number]);
    await expect(rowOf(page, finished.number)).toContainText("Čeka isporuku");
    await ofClinic("zavrseno=mjesec", [finished.number], [late.number, soon.number]);
    await ofClinic("status=korekcija", [], [late.number, soon.number, finished.number]);
    await expect(shown(page, "Nema poslova koji odgovaraju.")).toBeVisible();

    // Jobs by production phase: the stage of the test's own job is a row with its count.
    await page.goto("/vlasnik");
    const stageRow = section(page, "Poslovi po fazama").getByRole("link", {
      name: new RegExp(escaped(stageName), "i"),
    });
    await expect(stageRow).toContainText("1 posao");
    await stageRow.click();
    await expect(page).toHaveURL(/[?&]faza=/);
    await expect(rowOf(page, late.number)).toBeVisible();
    await expect(rowOf(page, soon.number)).toHaveCount(0);

    // Employee workload: who holds how many stages.
    await page.goto("/vlasnik");
    const person = section(page, "Zaposlenici").getByRole("link", {
      name: new RegExp(escaped(ana.name)),
    });
    await expect(person).toContainText("1 faza");
    await person.click();
    await expect(page).toHaveURL(new RegExp(`[?&]zaposlenik=${ana.id}`));
    await expect(rowOf(page, late.number)).toContainText(ana.name);
    await expect(rowOf(page, soon.number)).toHaveCount(0);
  });

  test("a deadline that has passed is announced once, however often the application is opened", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    // A patient of this test's own: the notification calls the job by the name, and the
    // list of notifications is shared by every test.
    const patient = uniqueName("Pacijent Kasni", testInfo);
    const job = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: dayFromToday(-5),
      patientName: patient,
    });
    const notices = async () => {
      const rows = await owner
        .from("notifications")
        .select("id")
        .eq("type", "job_deadline_overdue")
        .eq("job_id", job.id);
      expect(rows.error).toBeNull();
      return rows.data?.length ?? 0;
    };

    // Opening the application runs the check (SRS 15.4).
    await page.goto("/vlasnik");
    await expect.poll(notices, { timeout: 30_000 }).toBe(1);

    // Opened again, and checked again by hand: still one.
    await page.goto("/vlasnik/postavke");
    await page.reload();
    const again = await owner.rpc("run_deadline_check");
    expect(again.error).toBeNull();
    expect(await notices()).toBe(1);

    await page.goto("/vlasnik/obavijesti");
    await expect(
      page.getByRole("main").getByText(new RegExp(`^Posao ${patient} kasni: rok je bio `)),
    ).toHaveCount(1);
  });

  test("the warning before a deadline is a whole number of days", async ({ page }) => {
    await page.goto("/vlasnik/postavke");
    await expect(heading(page, "Postavke")).toBeVisible();
    const days = field(page, "Dana prije roka");
    const current = await days.inputValue();
    expect(current).toMatch(/^\d{1,2}$/);

    // More than a month is refused, with a sentence that says what is expected. (The
    // other wrong values are in the unit test of the rule.)
    await days.fill("31");
    await button(page, "Spremi").click();
    await expect(shown(page, "Upišite cijeli broj dana, od 0 do 30.")).toBeVisible();
    await expect(days).toHaveValue("31");
    // Saved as it was: other tests read this setting.
    await days.fill(current);
    await button(page, "Spremi").click();
    await expect(statusWith(page, "Postavka je spremljena.")).toBeVisible();
    await expect(days).toHaveValue(current);
  });
});

test.describe("search and views of the jobs", () => {
  test("the search ignores diacritics and looks at the patient, the clinic, the description and the LOT", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const stamp = uniqueName("x", testInfo).split(" ").at(-1) as string;
    const [dentist, material] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newMaterial(owner, testInfo),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, {
      patientName: `Đurđa Živković ${stamp}`,
      description: `Cirkonski most šest članova ${stamp}`,
    });
    const other = await newClinicJob(owner, testInfo, dentist, {
      patientName: `Pacijent Drugi ${stamp}x`,
    });
    const used = await owner.rpc("complete_stage", {
      p_stage_id: job.stageIds[0],
      p_note: "Materijal upisan.",
      p_request_id: crypto.randomUUID(),
      p_materials: [{ lot_id: material.lotId, quantity: "1" }],
    });
    expect(used.error, "complete_stage").toBeNull();

    // Typed as a person would, without the marks and in small letters.
    await page.goto(JOBS);
    await searchJobs(page, `zivkovic ${stamp}`);
    await expect(rowOf(page, job.number)).toBeVisible();
    await expect(rowOf(page, other.number)).toHaveCount(0);
    // The job is called by its patient (the owner, 2027-01-01), with the number beside.
    await expect(rowOf(page, job.number)).toContainText("Živković");

    const finds = async (query: string, found: boolean) => {
      await page.goto(`${JOBS}?q=${encodeURIComponent(query)}`);
      if (found) await expect(rowOf(page, job.number), query).toBeVisible();
      else await expect(shown(page, "Nema poslova koji odgovaraju."), query).toBeVisible();
    };
    // Words in any order, capitals or not, with the marks or without.
    await finds(`${stamp} DURDA zivkovic`, true);
    await finds(`ŽIVKOVIĆ đurđa ${stamp}`, true);
    await finds(`cirkonski sest clanova ${stamp}`, true);
    await finds(job.number, true);
    await finds(job.number.toLowerCase(), true);
    await finds(dentist.clinicName.toLowerCase(), true);
    await finds(material.lotNumber, true);
    await finds(material.lotNumber.toLowerCase(), true);
    // Every word must be there.
    await finds(`zivkovic ${stamp} nepostojece`, false);
    // An address somebody edited by hand does no harm.
    await finds(`%_'"; drop table jobs; -- ${stamp}`, false);

    // Nobody but the owner reads the owner's lists.
    for (const call of ["owner_jobs", "owner_dashboard"] as const) {
      const refused = await dentist.api.rpc(call);
      expect(refused.error, `${call} as a dentist`).not.toBeNull();
    }
  });

  test("the boards and the calendar show the jobs and move nothing", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const stageName = uniqueName("Poliranje ž", testInfo);
    const dentist = await newClinicWithDentist(owner, testInfo);
    // Long overdue, so they are at the top of their column whatever other tests made.
    const first = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: dayFromToday(-40),
      stageNames: [stageName, "Kontrola"],
    });
    // The same stage as another template spells it: capitals and extra spaces (D22).
    const second = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: dayFromToday(-39),
      stageNames: [`  ${stageName.toUpperCase().replace(/ /g, "   ")} `, "Kontrola"],
    });
    const onDay = "2031-05-14";
    const planned = await newClinicJob(owner, testInfo, dentist, { expectedDate: onDay });

    // The status board (SRS 17): one column per status, in the usual order.
    await page.goto(JOBS);
    await jobsTab(page, "Statusi").click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/statusi$/);
    for (const status of ["UPIT", "ZAPOČETO", "KOREKCIJA", "GOTOVO"]) {
      await expect(section(page, status)).toBeVisible();
    }
    const started = section(page, "ZAPOČETO");
    await expect(rowOf(started, first.number)).toContainText("Kasni");
    await expect(rowOf(started, second.number)).toBeVisible();
    await expect(rowOf(section(page, "GOTOVO"), first.number)).toHaveCount(0);
    // Read-only: nothing can be dragged (BUILD_PHASES Phase 8).
    await expect(page.locator("[draggable='true']")).toHaveCount(0);

    // The phase board: the two spellings of the stage are one column.
    await jobsTab(page, "Faze").click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/faze$/);
    const column = page.getByRole("region", { name: new RegExp(`^${escaped(stageName)}$`, "i") });
    await expect(column).toHaveCount(1);
    await expect(column).toContainText("2 posla");
    await expect(rowOf(column, first.number)).toContainText("Čeka da je netko preuzme");
    await expect(rowOf(column, second.number)).toBeVisible();
    await expect(page.locator("[draggable='true']")).toHaveCount(0);

    // The calendar: a job stands on the day it is due.
    await jobsTab(page, "Kalendar").click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi\/kalendar$/);
    await page.goto(`${JOBS}/kalendar?mjesec=2031-05`);
    await expect(page.getByRole("heading", { name: "Svibanj 2031." })).toBeVisible();
    await expect(rowOf(page, planned.number)).toBeVisible();
    await page.getByRole("link", { name: "Sljedeći mjesec" }).click();
    await expect(page.getByRole("heading", { name: "Lipanj 2031." })).toBeVisible();
    await expect(rowOf(page, planned.number)).toHaveCount(0);
    await page.getByRole("link", { name: "Prethodni mjesec" }).click();
    await expect(page.getByRole("heading", { name: "Svibanj 2031." })).toBeVisible();
    await rowOf(page, planned.number).click();
    await expect(heading(page, planned.number)).toBeVisible();
    // A month that is not one falls back to this month and breaks nothing.
    await page.goto(`${JOBS}/kalendar?mjesec=2031-99`);
    await expect(heading(page, "Poslovi")).toBeVisible();
  });

  test("no view is wider than the screen, also while an inquiry waits", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const workTypeId = await addWorkType(owner, uniqueName("Krunica", testInfo));
    // An inquiry that waits puts a count on the "Upiti" tab, with a label for screen
    // readers. That label once made every page with the tabs wider than a phone, and the
    // bar at the bottom could not be pressed.
    await newInquiry(dentist.api, workTypeId, { description: "Upit za probu širine." });
    await newClinicJob(owner, testInfo, dentist, { expectedDate: "2031-05-14" });

    for (const address of [
      "/vlasnik",
      JOBS,
      `${JOBS}/statusi`,
      `${JOBS}/faze`,
      `${JOBS}/kalendar?mjesec=2031-05`,
      `${JOBS}/upiti`,
      `${JOBS}/arhiva`,
      "/vlasnik/poruke",
      "/vlasnik/postavke",
    ]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const width = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        screen: document.documentElement.clientWidth,
      }));
      expect(width.page, `${address} is wider than the screen`).toBeLessThanOrEqual(width.screen);
    }
    // The bar at the bottom of a phone can be pressed from the list.
    if (testInfo.project.name === "mobile") {
      await page.goto(JOBS);
      await page
        .getByRole("navigation", { name: "Glavni izbornik" })
        .getByRole("link", { name: "Ordinacije", exact: true })
        .click();
      await expect(heading(page, "Ordinacije")).toBeVisible();
    }
  });

  test("the list is sorted by its headings and filtered by its lists", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const dentist = await newClinicWithDentist(owner, testInfo);
    const far = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: "2031-08-20",
      priority: "normal",
      patientName: "Ana Izmišljena Prva",
    });
    const near = await newClinicJob(owner, testInfo, dentist, {
      expectedDate: "2031-08-02",
      priority: "high",
      patientName: "Zora Izmišljena Zadnja",
    });
    const order = async () => {
      const rows = page
        .getByRole("main")
        .getByRole("listitem")
        .filter({ hasText: dentist.clinicName });
      await expect(rows).toHaveCount(2);
      // A row is called by its patient; its number is beside.
      return Promise.all(
        (await rows.all()).map(async (row) => /JOB-\d+/.exec(await row.innerText())?.[0] ?? ""),
      );
    };

    // Chosen as a person would: the filters open, the clinic is picked, the address follows.
    await page.goto(JOBS);
    await button(page, "Filtri i redoslijed").click();
    await page.getByRole("combobox", { name: "Ordinacija" }).selectOption({
      label: dentist.clinicName,
    });
    await expect(page).toHaveURL(new RegExp(`[?&]ordinacija=${dentist.clinicId}`));
    // The usual order: priority first.
    expect(await order()).toEqual([near.number, far.number]);

    await page.getByRole("combobox", { name: "Poredaj po" }).selectOption({ label: "Rok" });
    await expect(page).toHaveURL(/[?&]poredak=rok/);
    expect(await order()).toEqual([near.number, far.number]);
    await page.getByRole("combobox", { name: "Smjer" }).selectOption({ label: "Silazno" });
    await expect(page).toHaveURL(/[?&]smjer=silazno/);
    expect(await order()).toEqual([far.number, near.number]);

    await page
      .getByRole("combobox", { name: "Prioritet" })
      .selectOption({ label: "Visoki prioritet" });
    await expect(page).toHaveURL(/[?&]prioritet=visoki/);
    await expect(rowOf(page, near.number)).toBeVisible();
    await expect(rowOf(page, far.number)).toHaveCount(0);

    await page.getByRole("link", { name: "Ukloni filtre" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/poslovi$/);

    // On a wide screen (1536 px and more) the headings of the table sort it.
    if (testInfo.project.name === "desktop") {
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.goto(`${JOBS}?ordinacija=${dentist.clinicId}`);
      // The first column is the patient (the owner, 2027-01-01).
      await page.getByRole("link", { name: "Poredaj po: Pacijent" }).click();
      await expect(page).toHaveURL(/[?&]poredak=pacijent/);
      expect(await order()).toEqual([far.number, near.number]);
      await page.getByRole("link", { name: /^Pacijent, poredano uzlazno/ }).click();
      await expect(page).toHaveURL(/[?&]smjer=silazno/);
      expect(await order()).toEqual([near.number, far.number]);
    }
  });
});
