import { describe, expect, it } from "vitest";
import {
  EMPTY_DATE,
  formatDate,
  formatDateTime,
  formatTime,
  parseDate,
  todayInZagreb,
} from "./date";

describe("formatDate", () => {
  it("renders a database date as 27.12.2026. (Phase 0 done-when)", () => {
    expect(formatDate("2026-12-27")).toBe("27.12.2026.");
  });

  it("pads single-digit days and months", () => {
    expect(formatDate("2026-01-05")).toBe("05.01.2026.");
  });

  it("does not shift a date-only value across time zones", () => {
    // A deadline has no time zone. It must read the same wherever the code runs.
    expect(formatDate("2026-03-01")).toBe("01.03.2026.");
    expect(formatDate("2026-12-31")).toBe("31.12.2026.");
  });

  it("renders a timestamp in Europe/Zagreb, winter time (UTC+1)", () => {
    expect(formatDate("2026-12-27T22:59:00Z")).toBe("27.12.2026.");
    expect(formatDate("2026-12-27T23:30:00Z")).toBe("28.12.2026.");
  });

  it("renders a timestamp in Europe/Zagreb, summer time (UTC+2)", () => {
    expect(formatDate("2026-06-30T21:59:00Z")).toBe("30.06.2026.");
    expect(formatDate("2026-06-30T22:30:00Z")).toBe("01.07.2026.");
  });

  it("accepts Date objects and timestamps with an offset", () => {
    expect(formatDate(new Date("2026-12-27T10:00:00Z"))).toBe("27.12.2026.");
    expect(formatDate("2026-12-27T10:00:00+00:00")).toBe("27.12.2026.");
  });

  it("shows a dash when there is no date", () => {
    expect(formatDate(null)).toBe(EMPTY_DATE);
    expect(formatDate(undefined)).toBe(EMPTY_DATE);
    expect(formatDate("")).toBe(EMPTY_DATE);
    expect(formatDate("not a date")).toBe(EMPTY_DATE);
  });
});

describe("formatTime and formatDateTime", () => {
  it("renders time in Europe/Zagreb on a 24-hour clock", () => {
    expect(formatTime("2026-12-27T13:05:00Z")).toBe("14:05");
    expect(formatTime("2026-06-30T13:05:00Z")).toBe("15:05");
    expect(formatTime("2026-12-27T23:00:00Z")).toBe("00:00");
  });

  it("renders date and time together", () => {
    expect(formatDateTime("2026-12-27T13:05:00Z")).toBe("27.12.2026. 14:05");
    expect(formatDateTime("2026-12-31T23:30:00Z")).toBe("01.01.2027. 00:30");
  });

  it("shows a dash when there is no value", () => {
    expect(formatTime(null)).toBe(EMPTY_DATE);
    expect(formatDateTime(undefined)).toBe(EMPTY_DATE);
    expect(formatDateTime("nonsense")).toBe(EMPTY_DATE);
  });
});

describe("todayInZagreb", () => {
  it("uses the Zagreb calendar day, not UTC", () => {
    expect(todayInZagreb(new Date("2026-12-27T22:59:00Z"))).toBe("2026-12-27");
    expect(todayInZagreb(new Date("2026-12-27T23:00:00Z"))).toBe("2026-12-28");
  });

  it("follows daylight saving time", () => {
    expect(todayInZagreb(new Date("2026-07-14T21:59:00Z"))).toBe("2026-07-14");
    expect(todayInZagreb(new Date("2026-07-14T22:00:00Z"))).toBe("2026-07-15");
  });

  it("can be compared with a deadline as text", () => {
    const today = todayInZagreb(new Date("2026-12-27T10:00:00Z"));
    expect("2026-12-26" < today).toBe(true);
    expect("2026-12-28" > today).toBe(true);
  });
});

describe("parseDate", () => {
  it.each([
    ["27.12.2026.", "2026-12-27"],
    ["27.12.2026", "2026-12-27"],
    ["27. 12. 2026.", "2026-12-27"],
    ["5.1.2026.", "2026-01-05"],
    ["  05.01.2026.  ", "2026-01-05"],
    ["29.02.2028.", "2028-02-29"],
  ])("reads %j as %s", (input, value) => {
    expect(parseDate(input)).toEqual({ ok: true, value });
  });

  it.each(["31.02.2026.", "29.02.2026.", "00.01.2026.", "01.13.2026.", "32.01.2026."])(
    "refuses %j, a day that does not exist",
    (input) => {
      expect(parseDate(input)).toEqual({ ok: false, error: "invalid" });
    },
  );

  it.each(["27.12.26", "2026-12-27", "27/12/2026", "27.12.", "sutra", "27.12.0026."])(
    "refuses %j",
    (input) => {
      expect(parseDate(input)).toEqual({ ok: false, error: "invalid" });
    },
  );

  it("refuses empty input", () => {
    expect(parseDate("  ")).toEqual({ ok: false, error: "empty" });
  });

  it("round-trips with formatDate", () => {
    const parsed = parseDate(formatDate("2026-12-27"));
    expect(parsed).toEqual({ ok: true, value: "2026-12-27" });
  });
});
