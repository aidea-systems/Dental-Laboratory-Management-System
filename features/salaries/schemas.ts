import { toCents } from "@/features/finance/money";

// Salaries and the monthly result (BUILD_PHASES Phase 14, SRS 20). Everything here is the
// owner's: what the owner typed about an employee and a month, and what a month earned
// and cost. Nothing is calculated from what an employee did.

/** One employee in a month, as typed. Null: not entered, which is not zero (D24). */
export interface SalaryRow {
  employeeId: string;
  name: string;
  isActive: boolean;
  amount: number | null;
  hours: number | null;
  paidOut: number | null;
  note: string | null;
}

export interface SalaryMonthData {
  /** `2026-12` */
  month: string;
  rows: SalaryRow[];
}

/** The most hours a month can have (31 days). The database refuses more. */
export const MAX_MONTH_HOURS = 744;

/** The most an amount may be. The database refuses more. */
export const MAX_AMOUNT_CENTS = 999_999_999_999;

/** The fields of one employee in the form: `amount:{id}`, `hours:{id}`, `paid:{id}`, `note:{id}`. */
export const SALARY_FIELDS = ["amount", "hours", "paid", "note"] as const;
export type SalaryField = (typeof SALARY_FIELDS)[number];

export function fieldName(field: SalaryField, employeeId: string): string {
  return `${field}:${employeeId}`;
}

/** What one month earned and cost, as the database added it up. */
export interface MonthFigures {
  /** `2026-12` */
  month: string;
  invoiced: number;
  collected: number;
  materials: number;
  /** A LOT used in the month has no price: the cost of materials is higher than shown. */
  materialsIncomplete: boolean;
  /** Null: no salary is entered for the month. */
  salaries: number | null;
  paidOut: number | null;
  externalCosts: number;
}

export interface YearResultData {
  year: number;
  months: MonthFigures[];
}

/** SRS 20.4: revenue is what was invoiced, or what was collected. Never a mix. */
export type Basis = "invoiced" | "collected";

export interface MonthResult {
  revenue: number;
  materials: number;
  /** Zero when none is entered; `salariesMissing` says so. */
  salaries: number;
  externalCosts: number;
  result: number;
  /** Per cent with one decimal, or null when there is no revenue to divide by. */
  margin: number | null;
  materialsIncomplete: boolean;
  /** No salary is entered: the cell shows a dash. */
  salariesMissing: boolean;
  /**
   * Something is missing from the result and the row says so: a LOT without a price, or
   * a month that earned or cost something and has no salary entered. A month in which
   * nothing happened at all misses nothing.
   */
  incomplete: boolean;
}

/** True for a month with no revenue, no cost and no salary: nothing to report. */
export function isIdle(figures: MonthFigures): boolean {
  return (
    figures.salaries === null &&
    figures.paidOut === null &&
    !figures.materialsIncomplete &&
    toCents(figures.invoiced) === 0 &&
    toCents(figures.collected) === 0 &&
    toCents(figures.materials) === 0 &&
    toCents(figures.externalCosts) === 0
  );
}

/** Per cent with one decimal; null when the revenue is zero (BUILD_PHASES Phase 14). */
export function marginOf(resultCents: number, revenueCents: number): number | null {
  if (revenueCents <= 0) return null;
  return Math.round((resultCents * 1000) / revenueCents) / 10;
}

/**
 * The result of a month (SRS 20.4): revenue minus materials, salaries and external costs,
 * counted in cents. What is missing (a LOT without a price, a month without salaries) is
 * left out of the sum and said beside it, never taken for zero in silence.
 */
export function monthResult(figures: MonthFigures, basis: Basis): MonthResult {
  const revenue = toCents(basis === "invoiced" ? figures.invoiced : figures.collected);
  const materials = toCents(figures.materials);
  const salaries = figures.salaries === null ? 0 : toCents(figures.salaries);
  const externalCosts = toCents(figures.externalCosts);
  const result = revenue - materials - salaries - externalCosts;
  return {
    revenue: revenue / 100,
    materials: materials / 100,
    salaries: salaries / 100,
    externalCosts: externalCosts / 100,
    result: result / 100,
    margin: marginOf(result, revenue),
    materialsIncomplete: figures.materialsIncomplete,
    salariesMissing: figures.salaries === null,
    incomplete: figures.materialsIncomplete || (figures.salaries === null && !isIdle(figures)),
  };
}

/** The year as one row: the sums of its months, and the margin of the sums. */
export function yearResult(months: MonthFigures[], basis: Basis): MonthResult {
  const cents = { revenue: 0, materials: 0, salaries: 0, externalCosts: 0 };
  let materialsIncomplete = false;
  let salariesMissing = false;
  let entered = false;
  for (const figures of months) {
    cents.revenue += toCents(basis === "invoiced" ? figures.invoiced : figures.collected);
    cents.materials += toCents(figures.materials);
    cents.salaries += figures.salaries === null ? 0 : toCents(figures.salaries);
    cents.externalCosts += toCents(figures.externalCosts);
    materialsIncomplete ||= figures.materialsIncomplete;
    // A month in which nothing happened does not make the year incomplete.
    salariesMissing ||= figures.salaries === null && !isIdle(figures);
    entered ||= figures.salaries !== null;
  }
  const result = cents.revenue - cents.materials - cents.salaries - cents.externalCosts;
  return {
    revenue: cents.revenue / 100,
    materials: cents.materials / 100,
    salaries: cents.salaries / 100,
    externalCosts: cents.externalCosts / 100,
    result: result / 100,
    margin: marginOf(result, cents.revenue),
    materialsIncomplete,
    // The year shows a dash for its salaries only when no month has any.
    salariesMissing: !entered,
    incomplete: materialsIncomplete || salariesMissing,
  };
}

/** One employee's record of a month, for the export. */
export interface SalaryExportRow {
  month: string;
  name: string;
  amount: number | null;
  hours: number | null;
  paidOut: number | null;
  note: string | null;
}

export interface YearExport {
  result: YearResultData;
  salaries: SalaryExportRow[];
  /** `2026-12-29`, for the name of the file. */
  today: string;
}

/** What "Ukupno za mjesec" shows; null where nothing is entered. */
export interface SalaryTotals {
  amount: number | null;
  hours: number | null;
  paidOut: number | null;
}

export function salaryTotals(rows: SalaryRow[]): SalaryTotals {
  const sum = (values: (number | null)[], scale: number): number | null => {
    const known = values.filter((value): value is number => value !== null);
    if (known.length === 0) return null;
    return known.reduce((total, value) => total + Math.round(value * scale), 0) / scale;
  };
  return {
    amount: sum(
      rows.map((row) => row.amount),
      100,
    ),
    hours: sum(
      rows.map((row) => row.hours),
      10,
    ),
    paidOut: sum(
      rows.map((row) => row.paidOut),
      100,
    ),
  };
}
