import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD } from "./support/env";
import {
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newInvoice,
  ownerApi,
} from "./support/jobs";
import {
  alertWith,
  download,
  freshWindow,
  navLink,
  section,
  signInEmployee,
  statusWith,
} from "./support/screen";
import { sheets } from "./support/workbook";

// Phase 14: salaries and the monthly result (SRS 20.1, 20.4).
//
// "Done when": a month calculated by hand gives the same result; no other role can reach
// any of this data through the API. The sums are tested in the database
// (300_salary_functions) and the subtraction next to the code; here the owner does it on
// the screen and the other roles try the same doors.
//
// The result of a month is the laboratory's, so it is shared by every test, and nothing
// that was entered can be deleted. The tests therefore work in years long past, which no
// other test writes into: the screen of salaries in a year of its own per project, the
// monthly result in the first year of its range that is still empty.

const isMobile = (testInfo: TestInfo) => testInfo.project.name === "mobile";

/** Days from a day in the past until today in Zagreb, for `newInvoice`. */
function daysSince(day: string): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
  return Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000,
  );
}

/** The first year of a range in which nothing was ever invoiced, paid, spent or entered. */
async function emptyYear(owner: SupabaseClient, from: number, to: number): Promise<number> {
  for (let year = from; year <= to; year += 1) {
    const months = await owner.rpc("monthly_results", { p_year: year });
    expect(months.error, `monthly_results(${year})`).toBeNull();
    const rows = (months.data ?? []) as Record<string, number | boolean | null>[];
    const used = rows.some(
      (row) =>
        Number(row.invoiced) + Number(row.collected) + Number(row.materials) > 0 ||
        Number(row.external_costs) > 0 ||
        row.salaries !== null ||
        row.paid_out !== null,
    );
    if (!used) return year;
  }
  throw new Error(`No empty year between ${from} and ${to}: start the local stack again`);
}

async function recordsOf(owner: SupabaseClient, employeeId: string, month: string) {
  const rows = await owner
    .from("salary_records")
    .select("amount, working_hours, paid_out, note")
    .eq("employee_id", employeeId)
    .eq("month", `${month}-01`);
  expect(rows.error).toBeNull();
  return rows.data ?? [];
}

/** The fields of one employee: a group named after the person. */
const person = (scope: Locator, name: string) => scope.getByRole("group", { name });
const salary = (group: Locator) => group.getByRole("textbox", { name: /^Plaća \(€\)/ });
const hours = (group: Locator) => group.getByRole("textbox", { name: /^Radno vrijeme \(sati\)/ });
const paidOut = (group: Locator) => group.getByRole("textbox", { name: /^Isplaćeno \(€\)/ });
const note = (group: Locator) => group.getByRole("textbox", { name: /^Napomena/ });

/** One figure of an open section: the box that holds its label. */
const figure = (scope: Locator, label: string | RegExp) =>
  scope.locator("dl > div").filter({ hasText: label });

/** A month (or the year) of the result: a row of the table, a card on a phone. */
const line = (region: Locator, name: string) =>
  region.getByRole("row").or(region.getByRole("listitem")).filter({ hasText: name });

async function openSalaries(page: Page) {
  const region = section(page, "Plaće i radno vrijeme");
  await region.getByRole("button", { name: "Prikaži plaće" }).click();
  return region;
}

test.describe("the owner", () => {
  test.use({ storageState: authFile("owner") });

  test("enters salary, working time and what was paid for a month, and copies the next month from it", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const employee = await newEmployee(owner, testInfo, "Plaća");
    const year = isMobile(testInfo) ? 2001 : 2000;
    const march = `${year}-03`;
    const april = `${year}-04`;

    // The owner's menu leads here (on a phone through "Više").
    await page.goto("/vlasnik");
    if (isMobile(testInfo)) {
      await navLink(page, "Više").click();
      await page
        .getByRole("main")
        .getByRole("link", { name: /^Zaposlenici/ })
        .click();
    } else {
      await navLink(page, "Zaposlenici").click();
    }
    await expect(page).toHaveURL(/\/vlasnik\/zaposlenici$/);
    await expect(page.getByRole("heading", { level: 1, name: "Zaposlenici" })).toBeVisible();

    // The month is in the address. The section is closed: no name and no amount is part
    // of the page.
    await page.goto(`/vlasnik/zaposlenici?mjesec=${march}`);
    await expect(page.getByRole("heading", { name: `Ožujak ${year}.` })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(employee.name);
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);

    let region = await openSalaries(page);
    let group = person(region, employee.name);
    await expect(salary(group)).toHaveValue("");

    // What cannot be right is refused beside its field, and nothing is saved.
    await salary(group).fill("1200,50");
    await hours(group).fill("800");
    await region.getByRole("button", { name: "Spremi" }).click();
    await expect(alertWith(region, "Provjerite označena polja.")).toBeVisible();
    await expect(
      group.getByText("Radno vrijeme upišite u satima, od 0 do 744, s najviše jednom decimalom."),
    ).toBeVisible();
    expect(await recordsOf(owner, employee.id, march)).toEqual([]);
    await expect(salary(group)).toHaveValue("1200,50");

    await hours(group).fill("168");
    await paidOut(group).fill("950,25");
    await note(group).fill("Akontacija");
    await region.getByRole("button", { name: "Spremi" }).click();
    await expect(statusWith(page, "Spremljeno.")).toBeVisible();
    expect(await recordsOf(owner, employee.id, march)).toEqual([
      { amount: 1200.5, working_hours: 168, paid_out: 950.25, note: "Akontacija" },
    ]);

    // The totals of the month are what the table holds for it.
    const all = await owner
      .from("salary_records")
      .select("amount, working_hours, paid_out")
      .eq("month", `${march}-01`);
    const cents = (all.data ?? []).reduce(
      (sum, row) => sum + Math.round(Number(row.amount ?? 0) * 100),
      0,
    );
    const totals = section(page, "Ukupno za mjesec");
    if (cents === 120050) {
      await expect(figure(totals, /^Plaće/)).toContainText("1.200,50 €");
      await expect(figure(totals, "Radno vrijeme")).toContainText("168 h");
      await expect(figure(totals, "Isplaćeno")).toContainText("950,25 €");
    } else {
      // The local stack was kept from an earlier run: older records are in the sum.
      await expect(figure(totals, /^Plaće/)).toContainText("€");
    }

    // Saving again without a change says so.
    await region.getByRole("button", { name: "Spremi" }).click();
    await expect(statusWith(page, "Nema promjena.")).toBeVisible();

    // The page read again is closed again, and opens with what was saved.
    await page.reload();
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
    region = await openSalaries(page);
    group = person(region, employee.name);
    await expect(salary(group)).toHaveValue("1200,50");
    await expect(hours(group)).toHaveValue("168");
    await expect(paidOut(group)).toHaveValue("950,25");
    await expect(note(group)).toHaveValue("Akontacija");

    // The next month starts empty and closed; the salary and the hours can be copied
    // from the month before, what was paid out cannot.
    await page
      .getByRole("navigation", { name: "Odabir mjeseca" })
      .getByRole("link", { name: "Sljedeći mjesec" })
      .click();
    await expect(page).toHaveURL(new RegExp(`mjesec=${april}$`));
    await expect(page.getByRole("heading", { name: `Travanj ${year}.` })).toBeVisible();
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
    region = await openSalaries(page);
    group = person(region, employee.name);
    await expect(salary(group)).toHaveValue("");
    await region.getByRole("button", { name: "Prepiši iz prošlog mjeseca" }).click();
    await expect(region.getByRole("status")).toContainText("Prepisano iz prošlog mjeseca.");
    await expect(salary(group)).toHaveValue("1200,50");
    await expect(hours(group)).toHaveValue("168");
    await expect(paidOut(group)).toHaveValue("");
    expect(await recordsOf(owner, employee.id, april), "copied is not saved").toEqual([]);

    await region.getByRole("button", { name: "Spremi" }).click();
    await expect(statusWith(page, "Spremljeno.")).toBeVisible();
    expect(await recordsOf(owner, employee.id, april)).toEqual([
      { amount: 1200.5, working_hours: 168, paid_out: null, note: null },
    ]);

    // Emptying every field of the employee removes the record of that month only.
    group = person(region, employee.name);
    await expect(salary(group)).toHaveValue("1200,50");
    await salary(group).fill("");
    await hours(group).fill("");
    await region.getByRole("button", { name: "Spremi" }).click();
    await expect.poll(() => recordsOf(owner, employee.id, april)).toEqual([]);
    expect(await recordsOf(owner, employee.id, march)).toHaveLength(1);
  });

  test("the monthly result equals a calculation by hand, by invoices and by payments, and goes to Excel", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const year = isMobile(testInfo)
      ? await emptyYear(owner, 2014, 2025)
      : await emptyYear(owner, 2002, 2013);
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, clinic);
    const employee = await newEmployee(owner, testInfo, "Rezultat");

    // MAY, by hand.
    //   invoiced    1,000.00 + 250.50 (and 300.00 that was cancelled)      1,250.50
    //   collected   a transfer of the 15th                                    400.00
    //   salaries    one employee                                              600.10
    //   external    a cost of the 12th                                         80.25
    //   materials   none
    //   by invoices  1,250.50 - 600.10 - 80.25 =  570.15   570.15 / 1,250.50 =  45.6 %
    //   by payments    400.00 - 600.10 - 80.25 = -280.35  -280.35 /   400.00 = -70.1 %
    // JUNE: only a transfer of 150.00 on the 2nd, and no salary entered.
    //   by invoices  0.00, no margin;   by payments  150.00, 100.0 %
    // THE YEAR
    //   by invoices  1,250.50 - 600.10 - 80.25 =  570.15 (45.6 %)
    //   by payments    550.00 - 600.10 - 80.25 = -130.35 (-23.7 %)
    await newInvoice(owner, testInfo, clinic.clinicId, {
      amount: "1000.00",
      issuedDaysAgo: daysSince(`${year}-05-10`),
    });
    await newInvoice(owner, testInfo, clinic.clinicId, {
      amount: "250.50",
      issuedDaysAgo: daysSince(`${year}-05-20`),
    });
    const cancelled = await newInvoice(owner, testInfo, clinic.clinicId, {
      amount: "300.00",
      issuedDaysAgo: daysSince(`${year}-05-21`),
    });
    const voided = await owner.rpc("void_invoice", {
      p_invoice_id: cancelled.id,
      p_reason: "Pogrešan račun.",
    });
    expect(voided.error, "void_invoice").toBeNull();
    for (const [amount, day] of [
      [400, `${year}-05-15`],
      [150, `${year}-06-02`],
    ] as const) {
      const paid = await owner.rpc("record_payment", {
        p_clinic_id: clinic.clinicId,
        p_amount: amount,
        p_method: "bank_transfer",
        p_paid_on: day,
        p_allocations: [],
        p_request_key: crypto.randomUUID(),
      });
      expect(paid.error, "record_payment").toBeNull();
    }
    const cost = await owner.rpc("add_external_cost", {
      p_job_id: job.id,
      p_description: "Glodanje",
      p_amount: 80.25,
      p_cost_date: `${year}-05-12`,
    });
    expect(cost.error, "add_external_cost").toBeNull();
    const saved = await owner.rpc("save_salary_month", {
      p_month: `${year}-05-01`,
      p_rows: [{ employee_id: employee.id, amount: "600.10", paid_out: "500" }],
    });
    expect(saved.error, "save_salary_month").toBeNull();

    // The page says what it is, and holds no amount until the section is opened.
    await page.goto(`/vlasnik/financije/rezultat?godina=${year}`);
    await expect(page.getByRole("heading", { name: `Godina ${year}.` })).toBeVisible();
    const main = page.getByRole("main");
    await expect(main).toContainText(
      "Ovo je interna procjena poslovanja, a ne računovodstveni izvještaj.",
    );
    await expect(main).toContainText("Režije (najam, struja i slično) nisu uključene.");
    await expect(main).not.toContainText("€");

    const region = section(page, "Rezultat po mjesecima");
    await region.getByRole("button", { name: "Prikaži rezultat" }).click();

    // By invoices, which is what the section opens with.
    await expect(region.getByRole("radio", { name: "Fakturirano" })).toBeChecked();
    const may = line(region, "Svibanj");
    await expect(may).toContainText("1.250,50 €");
    await expect(may).toContainText("600,10 €");
    await expect(may).toContainText("80,25 €");
    await expect(may).toContainText("570,15 €");
    await expect(may).toContainText("45,6 %");
    await expect(may).not.toContainText("Nepotpuno");

    // A month without revenue has a dash for its margin, and a month without salaries
    // says so instead of counting zero.
    const june = line(region, "Lipanj");
    await expect(june).toContainText("Nepotpuno");
    await expect(june).toContainText("Plaće nisu upisane.");
    await expect(june).not.toContainText("%");
    await expect(june).not.toContainText("150,00 €");

    const total = line(region, `Ukupno ${year}.`);
    await expect(total).toContainText("1.250,50 €");
    await expect(total).toContainText("570,15 €");
    await expect(total).toContainText("45,6 %");
    await expect(total).toContainText("Neki mjeseci nisu potpuni");

    // A month with nothing in it is there, with nothing in it.
    await expect(line(region, "Siječanj")).toContainText("0,00 €");
    await expect(region.getByRole("row").or(region.getByRole("listitem"))).toHaveCount(
      isMobile(testInfo) ? 13 : 14,
    );

    // By payments: the same costs against what was collected.
    await region.getByRole("radio", { name: "Naplaćeno" }).check();
    await expect(may).toContainText("400,00 €");
    await expect(may).toContainText("-280,35 €");
    await expect(may).toContainText("-70,1 %");
    await expect(may).not.toContainText("1.250,50 €");
    await expect(june).toContainText("150,00 €");
    await expect(june).toContainText("100,0 %");
    await expect(total).toContainText("550,00 €");
    await expect(total).toContainText("-130,35 €");
    await expect(total).toContainText("-23,7 %");

    // Excel: both kinds of revenue side by side, what was entered for the employee, and
    // a trace in the audit log that holds the year and a count, no figure.
    const before = await owner
      .from("audit_log")
      .select("id")
      .eq("action", "export.monthly_result")
      .eq("after->>year", String(year));
    const file = await download(page, region.getByRole("button", { name: "Preuzmi Excel" }));
    expect(file.name).toMatch(
      new RegExp(`^mjesecni-rezultat-${year}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`),
    );
    await expect(region.getByRole("status")).toContainText(`Datoteka je preuzeta: ${file.name}`);
    const [resultSheet, salarySheet] = sheets(file.bytes);
    expect(resultSheet).toContain(`Svibanj ${year}.`);
    for (const value of ["1250.5", "400", "600.1", "500", "80.25", "570.15", "45.6", "-280.35"]) {
      expect(resultSheet, value).toContain(`<v>${value}</v>`);
    }
    expect(resultSheet).toContain("-70.1");
    expect(salarySheet).toContain(employee.name);
    expect(salarySheet).toContain("<v>600.1</v>");

    const after = await owner
      .from("audit_log")
      .select("id, after")
      .eq("action", "export.monthly_result")
      .eq("after->>year", String(year));
    expect(after.data).toHaveLength((before.data ?? []).length + 1);
    expect(Object.keys((after.data ?? []).at(-1)?.after as object).sort()).toEqual([
      "rows",
      "year",
    ]);

    // Another year is another section: closed.
    await page
      .getByRole("navigation", { name: "Odabir godine" })
      .getByRole("link", { name: "Sljedeća godina" })
      .click();
    await expect(page.getByRole("heading", { name: `Godina ${year + 1}.` })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("€");
  });
});

test.describe("nobody but the owner", () => {
  test("reads a salary or a result, with a script that knows every id", async ({}, testInfo) => {
    test.skip(isMobile(testInfo), "No screen involved: once is enough");
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const employee = await newEmployee(owner, testInfo, "Zatvoreno");
    const month = "2000-07-01";
    const saved = await owner.rpc("save_salary_month", {
      p_month: month,
      p_rows: [{ employee_id: employee.id, amount: "1234.56", working_hours: "160" }],
    });
    expect(saved.error, "save_salary_month").toBeNull();

    // The owner does read it: the others' empty answers below mean something.
    const own = await owner.from("salary_records").select("id").eq("employee_id", employee.id);
    expect(own.data).toHaveLength(1);

    const others: [string, SupabaseClient][] = [
      ["the employee whose salary it is", employee.api],
      ["the dentist of a clinic", clinic.api],
      ["the accountant", await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD)],
    ];
    for (const [who, api] of others) {
      const rows = await api.from("salary_records").select("*");
      expect(rows.data ?? [], `${who} reads the table`).toEqual([]);
      const log = await api.from("audit_log").select("id").eq("entity_type", "salary_records");
      expect(log.data ?? [], `${who} reads the audit log`).toEqual([]);

      const calls = [
        api.rpc("salary_month", { p_month: month }),
        api.rpc("monthly_results", { p_year: 2000 }),
        api.rpc("save_salary_month", {
          p_month: month,
          p_rows: [{ employee_id: employee.id, amount: "1" }],
        }),
      ];
      for (const answer of await Promise.all(calls)) {
        expect(answer.error?.message, who).toBe("not_allowed");
        expect(answer.data, who).toBeNull();
      }
      const written = await api
        .from("salary_records")
        .insert({ employee_id: employee.id, month: "2000-08-01", amount: 1 });
      expect(written.error, `${who} writes the table`).not.toBeNull();
    }

    // Nothing the others tried changed the record.
    const record = await owner
      .from("salary_records")
      .select("amount, month")
      .eq("employee_id", employee.id);
    expect(record.data).toEqual([{ amount: 1234.56, month }]);
  });

  test("an employee has no such page and no such item in the menu", async ({
    browser,
  }, testInfo) => {
    const owner = await ownerApi();
    const employee = await newEmployee(owner, testInfo, "Bez plaće");
    const page = await freshWindow(browser);
    await signInEmployee(page, employee);

    await expect(page.getByRole("link", { name: "Zaposlenici" })).toHaveCount(0);
    for (const address of ["/vlasnik/zaposlenici", "/vlasnik/financije/rezultat"]) {
      await page.goto(address);
      await expect(page).toHaveURL(/\/zaposlenik$/);
    }
    await page.context().close();
  });

  for (const role of ["dentist", "accountant"] as const) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: authFile(role) });

      test("the pages of salaries and of the result send the person home", async ({ page }) => {
        const home = { dentist: "/doktor", accountant: "/racunovodstvo" };
        for (const address of ["/vlasnik/zaposlenici", "/vlasnik/financije/rezultat"]) {
          await page.goto(address);
          await expect(page).toHaveURL(new RegExp(`${home[role]}$`));
        }
        await expect(page.getByRole("link", { name: "Zaposlenici" })).toHaveCount(0);
      });
    });
  }
});
