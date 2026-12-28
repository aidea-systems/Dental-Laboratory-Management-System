import { describe, expect, it } from "vitest";
import {
  byDay,
  monthOf,
  monthRange,
  monthWeeks,
  parseMonth,
  shiftMonth,
  weekdayOf,
} from "./calendar";

describe("parseMonth", () => {
  it("reads a month", () => {
    expect(parseMonth("2027-02", "2026-12-28")).toBe("2027-02");
  });

  it.each([undefined, "", "2026-13", "2026-00", "1999-05", "2026-1", "prosinac", "2026-12-01"])(
    "falls back to this month for %j",
    (value) => {
      expect(parseMonth(value, "2026-12-28")).toBe("2026-12");
    },
  );
});

describe("shiftMonth", () => {
  it("crosses the year in both directions", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-06", 0)).toBe("2026-06");
  });
});

describe("monthRange", () => {
  it("knows the length of a month, leap years included", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-04").to).toBe("2026-04-30");
  });
});

describe("weekdayOf", () => {
  it("counts from Monday", () => {
    expect(weekdayOf("2026-12-28")).toBe(1); // a Monday
    expect(weekdayOf("2026-12-27")).toBe(7); // a Sunday
    expect(weekdayOf("2026-12-01")).toBe(2); // a Tuesday
  });
});

describe("monthWeeks", () => {
  it("lays a month out in whole weeks, Monday first", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    // 1 December 2026 is a Tuesday.
    expect(weeks[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(weeks[4]?.slice(0, 5)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
    ]);
  });

  it("holds every day of the month once", () => {
    for (const month of ["2026-02", "2027-02", "2028-02", "2026-08", "2027-05"]) {
      const days = monthWeeks(month).flat().filter(Boolean);
      const { from, to } = monthRange(month);
      expect(days[0]).toBe(from);
      expect(days.at(-1)).toBe(to);
      expect(new Set(days).size).toBe(Number(to.slice(8)));
    }
  });

  it("needs six weeks for a month that starts late in the week", () => {
    // 1 August 2026 is a Saturday.
    expect(monthWeeks("2026-08")).toHaveLength(6);
    // February 2027 starts on a Monday and has 28 days.
    expect(monthWeeks("2027-02")).toHaveLength(4);
  });
});

describe("byDay", () => {
  it("groups by deadline and skips jobs without one", () => {
    const items = [
      { id: "a", deadline: "2026-12-28" },
      { id: "b", deadline: null },
      { id: "c", deadline: "2026-12-30" },
      { id: "d", deadline: "2026-12-28" },
    ];
    const days = byDay(items);
    expect([...days.keys()]).toEqual(["2026-12-28", "2026-12-30"]);
    expect(days.get("2026-12-28")?.map((item) => item.id)).toEqual(["a", "d"]);
  });
});

describe("monthOf", () => {
  it("is the year and the month of a day", () => {
    expect(monthOf("2026-12-28")).toBe("2026-12");
  });
});
