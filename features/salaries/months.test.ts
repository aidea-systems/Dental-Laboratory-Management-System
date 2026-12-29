import { describe, expect, it } from "vitest";
import {
  firstDay,
  isUsableMonth,
  isUsableYear,
  monthName,
  monthsOfYear,
  monthWord,
  readMonth,
  readYear,
  resultPath,
  salaryPath,
  shiftMonth,
} from "./months";

const TODAY = "2027-02-14";

describe("the month in the address of Zaposlenici", () => {
  it("is this month when the address asks for nothing", () => {
    expect(readMonth(undefined, TODAY)).toBe("2027-02");
  });

  it("is the month asked for when it has begun", () => {
    expect(readMonth("2026-12", TODAY)).toBe("2026-12");
    expect(readMonth("2027-02", TODAY)).toBe("2027-02");
  });

  it("falls back to this month for a month that has not begun or is not a month", () => {
    for (const value of ["2027-03", "2027-13", "2027-00", "1999-12", "veljača", "2027-2", ""]) {
      expect(readMonth(value, TODAY)).toBe("2027-02");
    }
    expect(readMonth(["2026-12", "2026-11"], TODAY)).toBe("2027-02");
  });

  it("knows which months can hold a record", () => {
    expect(isUsableMonth("2027-02", TODAY)).toBe(true);
    expect(isUsableMonth("2000-01", TODAY)).toBe(true);
    expect(isUsableMonth("2027-03", TODAY)).toBe(false);
    expect(isUsableMonth("1999-12", TODAY)).toBe(false);
  });

  it("moves over the end of a year in both directions", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-03", -1)).toBe("2027-02");
  });

  it("names a month in Croatian and gives the database its first day", () => {
    expect(monthWord("2026-12")).toBe("Prosinac");
    expect(monthWord("2027-01-01")).toBe("Siječanj");
    expect(monthName("2026-12")).toBe("Prosinac 2026.");
    expect(firstDay("2026-12")).toBe("2026-12-01");
  });

  it("gives this month the plain address", () => {
    expect(salaryPath("2027-02", TODAY)).toBe("/vlasnik/zaposlenici");
    expect(salaryPath("2026-12", TODAY)).toBe("/vlasnik/zaposlenici?mjesec=2026-12");
  });
});

describe("the year in the address of Mjesečni rezultat", () => {
  it("is this year unless a year that has begun is asked for", () => {
    expect(readYear(undefined, TODAY)).toBe(2027);
    expect(readYear("2026", TODAY)).toBe(2026);
    for (const value of ["2028", "1999", "27", "godina", "2026.5"]) {
      expect(readYear(value, TODAY)).toBe(2027);
    }
  });

  it("knows which years can be shown", () => {
    expect(isUsableYear(2027, TODAY)).toBe(true);
    expect(isUsableYear(2000, TODAY)).toBe(true);
    expect(isUsableYear(2028, TODAY)).toBe(false);
    expect(isUsableYear(1999, TODAY)).toBe(false);
  });

  it("gives this year the plain address", () => {
    expect(resultPath(2027, TODAY)).toBe("/vlasnik/financije/rezultat");
    expect(resultPath(2026, TODAY)).toBe("/vlasnik/financije/rezultat?godina=2026");
  });

  it("lists the months that have begun: all of a past year, this year up to now", () => {
    expect(monthsOfYear(2027, TODAY)).toEqual(["2027-01", "2027-02"]);
    expect(monthsOfYear(2026, TODAY)).toHaveLength(12);
    expect(monthsOfYear(2026, TODAY)[11]).toBe("2026-12");
    expect(monthsOfYear(2028, TODAY)).toEqual([]);
  });
});
