import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  addTemplate,
  addWorkType,
  newClinicJob,
  newClinicWithDentist,
  ownerApi,
  type ClinicAndDentist,
  type ClinicJob,
  TEST_PATIENT,
} from "./support/jobs";
import { button, choice, dialogNamed, field, section, statusWith } from "./support/screen";

// Phase 11: prices, payments and balances (SRS 18.1, 18.2, 18.4 to 18.8, 16.2, 20.3).
//
// "Done when": tests cover partial, combined, excess and reversed payments; the total owed
// always equals the job values minus the allocated payments; nobody but the owner reaches
// any of it. The arithmetic is tested in the database (260_finance_functions); here the
// owner does it on the screen, and the other roles try the same doors.
//
// Each test has a clinic and jobs of its own. The figures of the whole laboratory are
// shared by every test, so no test asserts on them: only on its own clinic.

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One figure of an open section: the box that holds its label. */
const figure = (scope: Locator, label: string) =>
  scope.locator("dl > div").filter({ hasText: label });

/** The row of a job in the clinic's list of jobs that are not paid in full. */
const openJob = (region: Locator, job: ClinicJob) =>
  region
    .getByRole("region", { name: "Neplaćeni poslovi" })
    .getByRole("listitem")
    .filter({ hasText: job.number });

async function priced(owner: SupabaseClient, job: ClinicJob, price: number, dueDate?: string) {
  const set = await owner.rpc("set_job_price", {
    p_job_id: job.id,
    p_price: price,
    p_due_date: dueDate,
  });
  expect(set.error, "set_job_price").toBeNull();
}

/** What the database says the clinic owes, and what the tables add up to. */
async function books(owner: SupabaseClient, clinicId: string) {
  const [finance, prices, payments] = await Promise.all([
    owner.rpc("clinic_finance", { p_clinic_id: clinicId }).single<{
      outstanding: number;
      credit: number;
      paid: number;
    }>(),
    owner.from("job_financials").select("job_id, price").eq("clinic_id", clinicId),
    owner.from("payments").select("id, amount").eq("clinic_id", clinicId),
  ]);
  expect(finance.error).toBeNull();
  expect(prices.error).toBeNull();
  expect(payments.error).toBeNull();
  const allocations = await owner
    .from("payment_allocations")
    .select("amount")
    .in(
      "payment_id",
      (payments.data ?? []).map((payment) => payment.id as string),
    );
  expect(allocations.error).toBeNull();

  const sum = (rows: { amount?: number | null; price?: number | null }[] | null) =>
    (rows ?? []).reduce(
      (total, row) => total + Math.round((row.amount ?? row.price ?? 0) * 100),
      0,
    );
  return {
    shown: finance.data as NonNullable<typeof finance.data>,
    prices: sum(prices.data),
    received: sum(payments.data),
    allocated: sum(allocations.data),
  };
}

async function openFigures(page: Page, name: string) {
  const region = section(page, name);
  await region.getByRole("button", { name: "Prikaži financije" }).click();
  return region;
}

async function pay(
  page: Page,
  details: { amount: string; method: "Gotovina" | "Uplata na račun"; jobs: string[] },
) {
  await button(page, "Zabilježi uplatu").click();
  const dialog = dialogNamed(page, "Nova uplata");
  await field(dialog, "Iznos (€)").fill(details.amount);
  await choice(dialog, "Način plaćanja").selectOption({ label: details.method });
  for (const number of details.jobs) {
    await dialog.getByRole("checkbox", { name: new RegExp(`\\(${number}\\) `) }).check();
  }
  return dialog;
}

test.describe("the owner", () => {
  test.use({ storageState: authFile("owner") });

  test("a clinic's price list gives a new job its price, and changing the list leaves the job alone", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const workTypeName = uniqueName("Krunica cjenik", testInfo);
    const workTypeId = await addWorkType(owner, workTypeName);
    const templateId = await addTemplate(owner, uniqueName("Predložak", testInfo), ["Izrada"]);
    const priceField = (scope: Page | Locator) =>
      scope.getByRole("textbox", { name: new RegExp(`^${escaped(workTypeName)} \\(€\\)`) });

    // The list is closed when the page loads: no price is part of the page.
    await page.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Cjenik/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/vlasnik/ordinacije/${clinic.clinicId}/cjenik$`));
    const list = section(page, "Cjenik ordinacije");
    await expect(priceField(list)).toHaveCount(0);
    await list.getByRole("button", { name: "Prikaži cjenik" }).click();

    // A price typed wrongly is refused under its own field.
    await priceField(list).fill("12,345");
    await list.getByRole("button", { name: "Spremi cjenik" }).click();
    await expect(list.getByText(/najviše 2 decimal/)).toBeVisible();
    await priceField(list).fill("120,50");
    await list.getByRole("button", { name: "Spremi cjenik" }).click();
    await expect(statusWith(page, "Cjenik je spremljen.")).toBeVisible();

    const created = await owner.rpc("create_job", {
      p_clinic_id: clinic.clinicId,
      p_dentist_id: clinic.dentistId,
      p_work_type_id: workTypeId,
      p_template_id: templateId,
      p_patient_name: TEST_PATIENT,
    });
    expect(created.error, "create_job").toBeNull();
    const jobId = created.data as string;

    // The job card: the section is closed, and shows the list's price once opened.
    await page.goto(`/vlasnik/poslovi/${jobId}`);
    const money = section(page, "Financije posla");
    await expect(money).not.toContainText("€");
    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(figure(money, "Cijena")).toContainText("120,50 €");
    await expect(figure(money, "Cijena")).toContainText("Iz cjenika");
    await expect(money.getByText("Cijena nije upisana")).toHaveCount(0);

    // The list changes; the job keeps its price and is told what the list says now.
    expect(
      (
        await owner.rpc("save_clinic_prices", {
          p_clinic_id: clinic.clinicId,
          p_prices: [{ work_type_id: workTypeId, price: "150.00" }],
        })
      ).error,
    ).toBeNull();
    await money.getByRole("button", { name: "Sakrij" }).click();
    await expect(money).not.toContainText("€");
    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(figure(money, "Cijena")).toContainText("120,50 €");
    await expect(money.getByText("Po cjeniku ordinacije: 150,00 €")).toBeVisible();

    // The owner overrides the price by hand and gives the job a due date.
    await money.getByRole("button", { name: "Promijeni cijenu" }).click();
    // The dialog is named after the job, and a job is called by its patient.
    const dialog = page.getByRole("dialog", { name: `Cijena posla ${TEST_PATIENT}` });
    await dialog.getByRole("textbox", { name: /^Cijena \(€\)/ }).fill("130");
    await dialog.getByRole("textbox", { name: /^Rok plaćanja/ }).fill("31.12.2030.");
    await dialog.getByRole("button", { name: "Spremi" }).click();
    await expect(statusWith(page, "Cijena je spremljena.")).toBeVisible();
    await expect(figure(money, "Cijena")).toContainText("130,00 €");
    await expect(figure(money, "Cijena")).toContainText("Upisana ručno");
    await expect(figure(money, "Rok plaćanja")).toContainText("31.12.2030.");
    await expect(figure(money, "Preostalo za platiti")).toContainText("130,00 €");
    await expect(money.getByText("Neplaćeno", { exact: true })).toBeVisible();

    const stored = await owner
      .from("job_financials")
      .select("price, price_source, due_date")
      .eq("job_id", jobId)
      .single();
    expect(stored.data).toEqual({ price: 130, price_source: "manual", due_date: "2030-12-31" });
  });

  test("payments at the clinic: partial, combined, excess, reversed, and the books always agree", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const first = await newClinicJob(owner, testInfo, clinic);
    const second = await newClinicJob(owner, testInfo, clinic);
    const third = await newClinicJob(owner, testInfo, clinic);
    await priced(owner, first, 100, "2020-01-31");
    await priced(owner, second, 280);
    await priced(owner, third, 100);

    // The page of the clinic's finances holds no figure until the owner opens it.
    await page.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Financije/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/vlasnik/ordinacije/${clinic.clinicId}/financije$`));
    await expect(page.getByRole("main")).not.toContainText("€");
    const region = await openFigures(page, "Financije ordinacije");
    const jobRow = (job: ClinicJob) => openJob(region, job);

    await expect(figure(region, "Preostalo za platiti")).toContainText("480,00 €");
    await expect(figure(region, "Od toga dospjelo")).toContainText("100,00 €");
    await expect(figure(region, "Neplaćenih poslova")).toContainText("3");
    await expect(jobRow(first).getByText("Dospjelo")).toBeVisible();

    // Partial: 40 of the first job's 100.
    let dialog = await pay(page, { amount: "40", method: "Uplata na račun", jobs: [first.number] });
    await expect(dialog.getByText("Od ove uplate: 40,00 €")).toBeVisible();
    await dialog.getByRole("button", { name: "Spremi uplatu" }).click();
    await expect(statusWith(page, "Uplata je zabilježena.")).toBeVisible();
    await expect(jobRow(first)).toContainText("Preostalo: 60,00 €");
    await expect(figure(region, "Preostalo za platiti")).toContainText("440,00 €");

    // Combined, in cash: the rest of the first job and the whole second one. Cash must
    // name its invoice or say that none was issued yet (SRS 18.5).
    dialog = await pay(page, {
      amount: "340",
      method: "Gotovina",
      jobs: [first.number, second.number],
    });
    await expect(dialog.getByText("Od ove uplate: 60,00 €")).toBeVisible();
    await expect(dialog.getByText("Od ove uplate: 280,00 €")).toBeVisible();
    await dialog.getByRole("button", { name: "Spremi uplatu" }).click();
    await expect(
      dialog.getByText("Upišite broj računa ili označite da račun još nije izdan."),
    ).toBeVisible();
    await dialog.getByRole("checkbox", { name: "Račun još nije izdan" }).check();
    await dialog.getByRole("button", { name: "Spremi uplatu" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(jobRow(first)).toHaveCount(0);
    await expect(jobRow(second)).toHaveCount(0);
    await expect(figure(region, "Preostalo za platiti")).toContainText("100,00 €");
    await expect(figure(region, "Od toga dospjelo")).toContainText("0,00 €");
    await expect(region.getByText("Račun još nije izdan")).toBeVisible();

    // Excess: 150 for a job of 100. The rest stays as the clinic's credit.
    dialog = await pay(page, { amount: "150", method: "Uplata na račun", jobs: [third.number] });
    await expect(dialog.getByText("Ostaje kao pretplata ordinacije: 50,00 €")).toBeVisible();
    await dialog.getByRole("button", { name: "Spremi uplatu" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(figure(region, "Pretplata")).toContainText("50,00 €");
    await expect(region.getByText("Svi su poslovi plaćeni.")).toBeVisible();
    await expect(region.getByText("Nije raspoređeno: 50,00 €")).toBeVisible();

    let state = await books(owner, clinic.clinicId);
    expect(state.shown.outstanding, "nothing is owed").toBe(0);
    expect(Math.round(state.shown.outstanding * 100)).toBe(state.prices - state.allocated);
    expect(Math.round(state.shown.credit * 100)).toBe(state.received - state.allocated);
    expect(state.received).toBe(53000);

    // Reversed: the payment of 150 is taken back with a reason and stays in the history.
    await region.getByRole("button", { name: /^Storniraj uplatu od .*150,00/ }).click();
    const reversal = dialogNamed(page, "Storniranje uplate");
    await reversal.getByRole("button", { name: "Storniraj uplatu" }).click();
    await expect(reversal.getByText("Ovo polje je obavezno.")).toBeVisible();
    await reversal.getByRole("textbox", { name: "Razlog" }).fill("Upisano na krivu ordinaciju");
    await reversal.getByRole("button", { name: "Storniraj uplatu" }).click();
    await expect(statusWith(page, "Uplata je stornirana.")).toBeVisible();
    await expect(jobRow(third)).toContainText("Preostalo: 100,00 €");
    await expect(figure(region, "Pretplata")).toHaveCount(0);
    await expect(region.getByText("Stornirano", { exact: true })).toBeVisible();
    await expect(region.getByText(/Upisano na krivu ordinaciju/)).toBeVisible();
    await expect(figure(region, "Uplaćeno")).toContainText("380,00 €");

    state = await books(owner, clinic.clinicId);
    expect(state.shown.outstanding).toBe(100);
    expect(Math.round(state.shown.outstanding * 100)).toBe(state.prices - state.allocated);
    expect(Math.round(state.shown.credit * 100)).toBe(state.received - state.allocated);
    expect(state.shown.credit).toBe(0);

    // The job's own section tells the same story, and its history holds no amount.
    await page.goto(`/vlasnik/poslovi/${first.id}`);
    const money = section(page, "Financije posla");
    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(money.getByText("Plaćeno", { exact: true }).first()).toBeVisible();
    await expect(money.getByText("Gotovina")).toBeVisible();
    await expect(money.getByText("Uplata na račun")).toBeVisible();
    const events = await owner
      .from("job_events")
      .select("type, details, visible_to_employees, visible_to_dentist")
      .eq("job_id", first.id)
      .like("type", "finance.%");
    expect(events.data?.length).toBeGreaterThan(0);
    for (const event of events.data ?? []) {
      expect(event.details, event.type).toEqual({});
      expect(event.visible_to_employees || event.visible_to_dentist, event.type).toBe(false);
    }

    // SRS 18.5: the cash that waits for an invoice is on the owner's list until its number
    // is entered.
    await page.goto("/vlasnik/financije");
    await expect(page.getByRole("main")).not.toContainText("€");
    const overview = await openFigures(page, "Financije");
    const cash = overview
      .getByRole("region", { name: "Gotovina bez računa" })
      .getByRole("listitem")
      .filter({ hasText: clinic.clinicName });
    await expect(cash).toContainText("340,00 €");
    await cash.getByRole("button", { name: /^Upiši broj računa/ }).click();
    const invoice = dialogNamed(page, "Broj računa");
    await invoice.getByRole("textbox", { name: "Broj računa" }).fill("R-2027-15");
    await invoice.getByRole("button", { name: "Spremi" }).click();
    await expect(statusWith(page, "Broj računa je spremljen.")).toBeVisible();
    await expect(cash).toHaveCount(0);
    await expect(
      overview
        .getByRole("region", { name: "Ordinacije" })
        .getByRole("link", { name: new RegExp(escaped(clinic.clinicName)) }),
    ).toContainText("Preostalo 100,00 €");
  });

  test("a credit pays another job, and an external cost is added and cancelled on the job", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const paid = await newClinicJob(owner, testInfo, clinic);
    const later = await newClinicJob(owner, testInfo, clinic);
    await priced(owner, paid, 100);
    await priced(owner, later, 80);
    const payment = await owner.rpc("record_payment", {
      p_clinic_id: clinic.clinicId,
      p_amount: 150,
      p_method: "bank_transfer",
      p_paid_on: new Date().toISOString().slice(0, 10),
      p_allocations: [{ job_id: paid.id, amount: "100" }],
      p_request_key: crypto.randomUUID(),
    });
    expect(payment.error, "record_payment").toBeNull();

    await page.goto(`/vlasnik/ordinacije/${clinic.clinicId}/financije`);
    const region = await openFigures(page, "Financije ordinacije");
    await expect(figure(region, "Pretplata")).toContainText("50,00 €");
    await button(region, "Rasporedi pretplatu").click();
    const credit = dialogNamed(page, "Raspoređivanje pretplate");
    await credit.getByRole("button", { name: "Rasporedi" }).click();
    await expect(credit.getByText("Označite barem jedan posao.")).toBeVisible();
    await credit.getByRole("checkbox", { name: new RegExp(`\\(${later.number}\\) `) }).check();
    await expect(credit.getByText("Od ove uplate: 50,00 €")).toBeVisible();
    await credit.getByRole("button", { name: "Rasporedi" }).click();
    await expect(statusWith(page, "Pretplata je raspoređena.")).toBeVisible();
    await expect(figure(region, "Pretplata")).toHaveCount(0);
    await expect(openJob(region, later)).toContainText("Preostalo: 30,00 €");

    // External costs (SRS 20.3), on the job card.
    await page.goto(`/vlasnik/poslovi/${later.id}`);
    const money = section(page, "Financije posla");
    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(money.getByText("Djelomično plaćeno")).toBeVisible();
    await money.getByRole("button", { name: "Dodaj vanjski trošak" }).click();
    const cost = dialogNamed(page, "Vanjski trošak");
    await cost.getByRole("textbox", { name: "Opis" }).fill("Glodanje u drugom laboratoriju");
    await cost.getByRole("textbox", { name: "Iznos (€)" }).fill("0");
    await cost.getByRole("button", { name: "Dodaj vanjski trošak" }).click();
    await expect(
      cost.getByText("Iznos mora biti veći od nule, s najviše dvije decimale."),
    ).toBeVisible();
    await cost.getByRole("textbox", { name: "Iznos (€)" }).fill("45,50");
    await cost.getByRole("button", { name: "Dodaj vanjski trošak" }).click();
    await expect(statusWith(page, "Trošak je dodan.")).toBeVisible();
    await expect(money.getByText("Glodanje u drugom laboratoriju · 45,50 €")).toBeVisible();
    await expect(money.getByText("Ukupno vanjski troškovi: 45,50 €")).toBeVisible();

    await money.getByRole("button", { name: "Storniraj Glodanje u drugom laboratoriju" }).click();
    const cancel = dialogNamed(page, "Storniranje troška");
    await cancel.getByRole("textbox", { name: "Razlog" }).fill("Upisano dvaput");
    await cancel.getByRole("button", { name: "Storniraj trošak" }).click();
    await expect(statusWith(page, "Trošak je storniran.")).toBeVisible();
    await expect(money.getByText("Stornirano: Upisano dvaput")).toBeVisible();
    await expect(money.getByText("Ukupno vanjski troškovi: 0,00 €")).toBeVisible();

    const costs = await owner
      .from("external_costs")
      .select("amount, cancel_reason")
      .eq("job_id", later.id);
    expect(costs.data).toEqual([{ amount: 45.5, cancel_reason: "Upisano dvaput" }]);
  });

  test("the dashboard shows no figure until its section is opened, and closes it after a minute without activity", async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto("/vlasnik");
    const money = section(page, "Financije");
    await expect(money).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("€");
    await expect(money.getByText("Ukupno za naplatu")).toHaveCount(0);

    await money.getByRole("button", { name: "Prikaži financije" }).click();
    await expect(money.getByText("Ukupno za naplatu")).toBeVisible();
    await expect(figure(money, "Ukupno za naplatu")).toContainText("€");
    await expect(money.getByRole("link", { name: "Otvori financije" })).toBeVisible();

    // Fifty seconds, a key, fifty more: still open. A minute of nothing: closed.
    await page.clock.fastForward(50_000);
    await page.keyboard.press("Shift");
    await page.clock.fastForward(50_000);
    await expect(money.getByText("Ukupno za naplatu")).toBeVisible();
    await page.clock.fastForward(61_000);
    await expect(money.getByText("Ukupno za naplatu")).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("€");
    await expect(money.getByRole("button", { name: "Prikaži financije" })).toBeVisible();
  });
});

test.describe("everybody else", () => {
  const TABLES = [
    "clinic_prices",
    "job_financials",
    "external_costs",
    "payments",
    "payment_allocations",
  ] as const;

  /** A clinic of the test's own with a priced, partly paid job, a cost and a price list. */
  async function clinicWithMoney(
    owner: SupabaseClient,
    testInfo: Parameters<typeof newClinicJob>[1],
  ) {
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, clinic);
    await priced(owner, job, 200);
    const workType = await owner.from("jobs").select("work_type_id").eq("id", job.id).single();
    const steps = await Promise.all([
      owner.rpc("save_clinic_prices", {
        p_clinic_id: clinic.clinicId,
        p_prices: [{ work_type_id: workType.data?.work_type_id, price: "200.00" }],
      }),
      owner.rpc("add_external_cost", {
        p_job_id: job.id,
        p_description: "Vanjska usluga",
        p_amount: 30,
      }),
      owner.rpc("record_payment", {
        p_clinic_id: clinic.clinicId,
        p_amount: 50,
        p_method: "bank_transfer",
        p_paid_on: new Date().toISOString().slice(0, 10),
        p_allocations: [{ job_id: job.id, amount: "50" }],
        p_request_key: crypto.randomUUID(),
      }),
    ]);
    for (const step of steps) expect(step.error).toBeNull();
    return { clinic, job };
  }

  async function reachesNothing(
    who: string,
    api: SupabaseClient,
    clinic: ClinicAndDentist,
    job: ClinicJob,
  ) {
    for (const table of TABLES) {
      const rows = await api.from(table).select("id");
      expect(rows.data ?? [], `${who} reads ${table}`).toEqual([]);
    }
    const calls = [
      api.rpc("job_finance", { p_job_id: job.id }),
      api.rpc("job_payments", { p_job_id: job.id }),
      api.rpc("clinic_finance", { p_clinic_id: clinic.clinicId }),
      api.rpc("clinic_open_jobs", { p_clinic_id: clinic.clinicId }),
      api.rpc("clinic_payments", { p_clinic_id: clinic.clinicId }),
      api.rpc("finance_overview"),
      api.rpc("finance_clinics"),
      api.rpc("cash_without_invoice"),
      api.rpc("jobs_without_price"),
      api.rpc("set_job_price", { p_job_id: job.id, p_price: 1 }),
      api.rpc("save_clinic_prices", { p_clinic_id: clinic.clinicId, p_prices: [] }),
      api.rpc("add_external_cost", { p_job_id: job.id, p_description: "x", p_amount: 1 }),
      api.rpc("record_payment", {
        p_clinic_id: clinic.clinicId,
        p_amount: 1,
        p_method: "cash",
        p_paid_on: new Date().toISOString().slice(0, 10),
        p_allocations: [],
        p_request_key: crypto.randomUUID(),
        p_invoice_pending: true,
      }),
      api.rpc("allocate_credit", {
        p_clinic_id: clinic.clinicId,
        p_allocations: [{ job_id: job.id, amount: "1" }],
      }),
    ];
    for (const [index, answer] of (await Promise.all(calls)).entries()) {
      expect(answer.error, `${who}, call ${index}`).not.toBeNull();
      expect(answer.data, `${who}, call ${index}`).toBeNull();
    }
  }

  test("no employee, dentist or accountant reads a price, a payment or a cost, with a script that knows every id", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "No screen involved: once is enough");
    const owner = await ownerApi();
    const { clinic, job } = await clinicWithMoney(owner, testInfo);

    // The owner does read them: the others' empty answers below mean something.
    for (const table of TABLES) {
      const rows = await owner.from(table).select("id").limit(1);
      expect(rows.data?.length, `the owner reads ${table}`).toBe(1);
    }

    await reachesNothing("the dentist of the clinic", clinic.api, clinic, job);
    await reachesNothing(
      "an employee",
      await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD),
      clinic,
      job,
    );
    await reachesNothing(
      "the accountant",
      await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD),
      clinic,
      job,
    );

    // Nothing the others tried was recorded.
    const state = await books(owner, clinic.clinicId);
    expect(state.received).toBe(5000);
    expect(state.shown.outstanding).toBe(150);
  });

  for (const role of ["employee", "dentist", "accountant"] as const) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: authFile(role) });

      test("the pages of money send the person home, and the menu has no finances", async ({
        page,
      }) => {
        const home = { employee: "/zaposlenik", dentist: "/doktor", accountant: "/racunovodstvo" };
        await page.goto("/vlasnik/financije");
        await expect(page).toHaveURL(new RegExp(`${home[role]}$`));
        await page.goto(`/vlasnik/ordinacije/${crypto.randomUUID()}/financije`);
        await expect(page).toHaveURL(new RegExp(`${home[role]}$`));
        await page.goto(`/vlasnik/ordinacije/${crypto.randomUUID()}/cjenik`);
        await expect(page).toHaveURL(new RegExp(`${home[role]}$`));
        await expect(page.getByRole("link", { name: "Financije" })).toHaveCount(0);
      });
    });
  }
});
