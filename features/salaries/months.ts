import type { Route } from "next";
import { t } from "@/lib/i18n";

// Months and years as the two screens of Phase 14 name them in the address: `mjesec=2026-12`
// on "Zaposlenici", `godina=2026` on "Mjesečni rezultat". The database holds a month as
// its first day.

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** No record and no result is older than this (the database refuses it as well). */
export const FIRST_YEAR = 2000;

type MonthNumber = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12";

/** The month of a day: `2026-12-29` gives `2026-12`. */
export function monthOfDay(day: string): string {
  return day.slice(0, 7);
}

/** The first day of a month, as the database wants it. */
export function firstDay(month: string): string {
  return `${month}-01`;
}

/** True for a month that has begun and that the database accepts. */
export function isUsableMonth(month: string, today: string): boolean {
  return MONTH.test(month) && month <= monthOfDay(today) && month >= `${FIRST_YEAR}-01`;
}

/** What the address asked for, or this month when it asked for nothing usable. */
export function readMonth(value: string | string[] | undefined, today: string): string {
  return typeof value === "string" && isUsableMonth(value, today) ? value : monthOfDay(today);
}

/** `2026-12` and -1 give `2026-11`; a January and -1 give the December before. */
export function shiftMonth(month: string, by: number): string {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "Prosinac" for `2026-12` or for `2026-12-01`. */
export function monthWord(month: string): string {
  return t(`overview.calendar.months.${String(Number(month.slice(5, 7))) as MonthNumber}`);
}

/** "Prosinac 2026." */
export function monthName(month: string): string {
  return t("salaries.month.name", { month: monthWord(month), year: month.slice(0, 4) });
}

/** The page of "Zaposlenici" for a month; this month has the plain address. */
export function salaryPath(month: string, today: string): Route {
  return (
    month === monthOfDay(today) ? "/vlasnik/zaposlenici" : `/vlasnik/zaposlenici?mjesec=${month}`
  ) as Route;
}

/** True for a year that has begun and that the database accepts. */
export function isUsableYear(year: number, today: string): boolean {
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= Number(today.slice(0, 4));
}

/** What the address asked for, or this year. */
export function readYear(value: string | string[] | undefined, today: string): number {
  const year = typeof value === "string" && /^\d{4}$/.test(value) ? Number(value) : Number.NaN;
  return isUsableYear(year, today) ? year : Number(today.slice(0, 4));
}

/** The page of "Mjesečni rezultat" for a year; this year has the plain address. */
export function resultPath(year: number, today: string): Route {
  return (
    year === Number(today.slice(0, 4))
      ? "/vlasnik/financije/rezultat"
      : `/vlasnik/financije/rezultat?godina=${year}`
  ) as Route;
}

/**
 * The months of a year that have begun, as `2026-01` ... : all twelve of a past year, and
 * of this year those up to this month. A month that has not begun has no result to show.
 */
export function monthsOfYear(year: number, today: string): string[] {
  const current = monthOfDay(today);
  return Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  ).filter((month) => month <= current);
}
