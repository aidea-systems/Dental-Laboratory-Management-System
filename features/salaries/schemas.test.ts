import { describe, expect, it } from "vitest";
import {
  isIdle,
  marginOf,
  monthResult,
  salaryTotals,
  yearResult,
  type MonthFigures,
  type SalaryRow,
} from "./schemas";

// The month of `supabase/tests/300_salary_functions.test.sql`, calculated by hand there:
// invoiced 720.00 + 100.50, collected 300.00, materials 21.01, salaries 1,200.00 +
// 1,000.10, external costs 20.00 + 35.25.
const THIS_MONTH: MonthFigures = {
  month: "2027-02",
  invoiced: 820.5,
  collected: 300,
  materials: 21.01,
  materialsIncomplete: false,
  salaries: 2200.1,
  paidOut: 950.5,
  externalCosts: 55.25,
};

const LAST_MONTH: MonthFigures = {
  month: "2027-01",
  invoiced: 250,
  collected: 120,
  materials: 2.01,
  materialsIncomplete: false,
  salaries: 1400,
  paidOut: 1100,
  externalCosts: 40,
};

describe("the result of a month (SRS 20.4)", () => {
  it("is the same as the calculation by hand, by invoices", () => {
    // 820.50 - 21.01 - 2,200.10 - 55.25 = -1,455.86; -1,455.86 / 820.50 = -177.4 %
    const result = monthResult(THIS_MONTH, "invoiced");
    expect(result.revenue).toBe(820.5);
    expect(result.result).toBe(-1455.86);
    expect(result.margin).toBe(-177.4);
  });

  it("is the same as the calculation by hand, by payments", () => {
    // 300.00 - 21.01 - 2,200.10 - 55.25 = -1,976.36; / 300.00 = -658.8 %
    const result = monthResult(THIS_MONTH, "collected");
    expect(result.revenue).toBe(300);
    expect(result.result).toBe(-1976.36);
    expect(result.margin).toBe(-658.8);
  });

  it("gives a month that earned its margin with one decimal", () => {
    // 5,000.00 - 600.00 - 2,400.00 - 150.00 = 1,850.00; / 5,000.00 = 37.0 %
    const result = monthResult(
      { ...THIS_MONTH, invoiced: 5000, materials: 600, salaries: 2400, externalCosts: 150 },
      "invoiced",
    );
    expect(result.result).toBe(1850);
    expect(result.margin).toBe(37);
    // 1,000.00 - 333.33 = 666.67; / 1,000.00 = 66.667 -> 66.7 %
    expect(
      monthResult(
        { ...THIS_MONTH, invoiced: 1000, materials: 333.33, salaries: 0, externalCosts: 0 },
        "invoiced",
      ).margin,
    ).toBe(66.7);
  });

  it("has no margin when there is no revenue: a dash, not an error", () => {
    const result = monthResult({ ...THIS_MONTH, invoiced: 0 }, "invoiced");
    expect(result.result).toBe(-2276.36);
    expect(result.margin).toBeNull();
    expect(marginOf(0, 0)).toBeNull();
    expect(marginOf(-500, 0)).toBeNull();
  });

  it("counts in cents, so tenths do not drift", () => {
    // 0.30 - 0.10 - 0.10 - 0.10 is exactly zero, which floating point does not give.
    const result = monthResult(
      { ...THIS_MONTH, invoiced: 0.3, materials: 0.1, salaries: 0.1, externalCosts: 0.1 },
      "invoiced",
    );
    expect(result.result).toBe(0);
    expect(result.margin).toBe(0);
  });

  it("says that salaries are missing instead of taking them for zero", () => {
    const result = monthResult({ ...THIS_MONTH, salaries: null }, "invoiced");
    expect(result.salariesMissing).toBe(true);
    // 820.50 - 21.01 - 55.25: what is known, with the mark beside it.
    expect(result.result).toBe(744.24);
    expect(monthResult({ ...THIS_MONTH, salaries: 0 }, "invoiced").salariesMissing).toBe(false);
  });

  it("marks a month that earned or cost something without salaries, not an idle one", () => {
    expect(monthResult({ ...THIS_MONTH, salaries: null }, "invoiced").incomplete).toBe(true);
    expect(monthResult(THIS_MONTH, "invoiced").incomplete).toBe(false);
    const idle: MonthFigures = {
      month: "2027-03",
      invoiced: 0,
      collected: 0,
      materials: 0,
      materialsIncomplete: false,
      salaries: null,
      paidOut: null,
      externalCosts: 0,
    };
    expect(isIdle(idle)).toBe(true);
    const result = monthResult(idle, "invoiced");
    expect(result.incomplete).toBe(false);
    // The cell still shows a dash: no salary is not a salary of zero.
    expect(result.salariesMissing).toBe(true);
    expect(isIdle({ ...idle, collected: 0.01 })).toBe(false);
    expect(isIdle({ ...idle, salaries: 0 })).toBe(false);
    // An idle month does not make the year incomplete; a busy one without salaries does.
    expect(yearResult([LAST_MONTH, idle], "invoiced").incomplete).toBe(false);
    expect(yearResult([LAST_MONTH, { ...idle, collected: 5 }], "invoiced").incomplete).toBe(true);
    expect(yearResult([idle], "invoiced").salariesMissing).toBe(true);
  });

  it("carries the mark of an incomplete cost of materials", () => {
    expect(
      monthResult({ ...THIS_MONTH, materialsIncomplete: true }, "invoiced").materialsIncomplete,
    ).toBe(true);
  });
});

describe("the year as one row", () => {
  it("adds the months up and takes the margin of the sums", () => {
    // invoiced 250.00 + 820.50 = 1,070.50; materials 23.02; salaries 3,600.10; external 95.25
    // result 1,070.50 - 23.02 - 3,600.10 - 95.25 = -2,647.87; / 1,070.50 = -247.3 %
    const year = yearResult([LAST_MONTH, THIS_MONTH], "invoiced");
    expect(year.revenue).toBe(1070.5);
    expect(year.materials).toBe(23.02);
    expect(year.salaries).toBe(3600.1);
    expect(year.externalCosts).toBe(95.25);
    expect(year.result).toBe(-2647.87);
    expect(year.margin).toBe(-247.3);
    expect(year.salariesMissing).toBe(false);
  });

  it("is the sum of the results of its months", () => {
    const months = [LAST_MONTH, THIS_MONTH];
    for (const basis of ["invoiced", "collected"] as const) {
      const sum = months.reduce(
        (total, month) => total + Math.round(monthResult(month, basis).result * 100),
        0,
      );
      expect(Math.round(yearResult(months, basis).result * 100)).toBe(sum);
    }
  });

  it("is marked when one of its months is", () => {
    const year = yearResult(
      [LAST_MONTH, { ...THIS_MONTH, salaries: null, materialsIncomplete: true }],
      "collected",
    );
    expect(year.incomplete).toBe(true);
    expect(year.salariesMissing).toBe(false);
    expect(year.materialsIncomplete).toBe(true);
    expect(year.salaries).toBe(1400);
  });

  it("of no months is zero with no margin", () => {
    const year = yearResult([], "invoiced");
    expect(year.result).toBe(0);
    expect(year.margin).toBeNull();
  });
});

describe("the totals of a month of salaries", () => {
  const row = (amount: number | null, hours: number | null, paidOut: number | null): SalaryRow => ({
    employeeId: "e",
    name: "Ana Test",
    isActive: true,
    amount,
    hours,
    paidOut,
    note: null,
  });

  it("adds what is entered", () => {
    expect(salaryTotals([row(1200, 168, 950.5), row(1000.1, 160.5, null)])).toEqual({
      amount: 2200.1,
      hours: 328.5,
      paidOut: 950.5,
    });
  });

  it("shows nothing, not zero, where nothing is entered", () => {
    expect(salaryTotals([row(null, null, null)])).toEqual({
      amount: null,
      hours: null,
      paidOut: null,
    });
    expect(salaryTotals([])).toEqual({ amount: null, hours: null, paidOut: null });
  });

  it("keeps a zero that was typed", () => {
    expect(salaryTotals([row(0, 0, 0)])).toEqual({ amount: 0, hours: 0, paidOut: 0 });
  });
});
