import { describe, expect, it } from "vitest";
import {
  EMPTY_VALUE,
  formatDecimal,
  formatFileSize,
  formatMoney,
  formatQuantity,
  parseDecimal,
  parseMoney,
  parseQuantity,
} from "./number";

const NBSP = "\u00A0";

describe("parseDecimal", () => {
  it("reads a decimal comma: 2,5 is 2.5 (Phase 0 done-when)", () => {
    expect(parseDecimal("2,5")).toEqual({ ok: true, value: 2.5, normalized: "2.5" });
  });

  it.each([
    ["7", 7, "7"],
    ["0", 0, "0"],
    ["007", 7, "7"],
    ["  12,50  ", 12.5, "12.5"],
    [",5", 0.5, "0.5"],
    ["0,125", 0.125, "0.125"],
    ["1500", 1500, "1500"],
  ])("reads %j as %d", (input, value, normalized) => {
    expect(parseDecimal(input)).toEqual({ ok: true, value, normalized });
  });

  it("reads dots as thousands separators when a comma is present", () => {
    expect(parseDecimal("1.500,25")).toEqual({ ok: true, value: 1500.25, normalized: "1500.25" });
    expect(parseDecimal("12.345.678,9")).toEqual({
      ok: true,
      value: 12345678.9,
      normalized: "12345678.9",
    });
  });

  it("reads several dots as thousands separators", () => {
    expect(parseDecimal("1.234.567")).toEqual({ ok: true, value: 1234567, normalized: "1234567" });
  });

  describe("a dot never silently changes the value", () => {
    it("accepts a dot that can only be a decimal sign", () => {
      expect(parseDecimal("2.5")).toEqual({ ok: true, value: 2.5, normalized: "2.5" });
      expect(parseDecimal("0.500")).toEqual({ ok: true, value: 0.5, normalized: "0.5" });
      expect(parseDecimal("1234.567")).toEqual({
        ok: true,
        value: 1234.567,
        normalized: "1234.567",
      });
      expect(parseDecimal(".5")).toEqual({ ok: true, value: 0.5, normalized: "0.5" });
    });

    it.each(["1.500", "12.345", "999.000"])(
      "refuses %j, which could be thousands or decimals",
      (input) => {
        expect(parseDecimal(input)).toEqual({ ok: false, error: "ambiguous" });
      },
    );

    it("does not strip a dot and multiply the value by ten", () => {
      const result = parseDecimal("2.5");
      expect(result.ok && result.value).not.toBe(25);
    });
  });

  it("refuses empty input", () => {
    expect(parseDecimal("")).toEqual({ ok: false, error: "empty" });
    expect(parseDecimal("   ")).toEqual({ ok: false, error: "empty" });
  });

  it.each([
    "abc",
    "2,5,1",
    "2,",
    "5.",
    ".",
    ",",
    "1.00,5",
    "12.34.56",
    "1,500.25",
    "2 5",
    "1e3",
    "+5",
  ])("refuses %j as invalid", (input) => {
    expect(parseDecimal(input)).toEqual({ ok: false, error: "invalid" });
  });

  it("refuses more decimals than allowed instead of rounding", () => {
    expect(parseDecimal("1,2345")).toEqual({ ok: false, error: "too_many_decimals" });
    expect(parseDecimal("1,234")).toMatchObject({ ok: true, value: 1.234 });
  });

  it("ignores trailing zeros when counting decimals", () => {
    expect(parseDecimal("2,5000")).toEqual({ ok: true, value: 2.5, normalized: "2.5" });
  });

  it("refuses negative numbers unless allowed", () => {
    expect(parseDecimal("-2,5")).toEqual({ ok: false, error: "negative" });
    expect(parseDecimal("-2,5", { allowNegative: true })).toEqual({
      ok: true,
      value: -2.5,
      normalized: "-2.5",
    });
    expect(parseDecimal("\u22122,5", { allowNegative: true })).toMatchObject({ value: -2.5 });
  });

  it("treats minus zero as zero", () => {
    expect(parseDecimal("-0")).toEqual({ ok: true, value: 0, normalized: "0" });
  });

  it("refuses integers longer than the database can store", () => {
    expect(parseDecimal("1234567890123")).toEqual({ ok: false, error: "invalid" });
  });
});

describe("parseMoney and parseQuantity", () => {
  it("money allows two decimals", () => {
    expect(parseMoney("100,50")).toMatchObject({ ok: true, normalized: "100.5" });
    expect(parseMoney("100,505")).toEqual({ ok: false, error: "too_many_decimals" });
  });

  it("quantities allow three decimals", () => {
    expect(parseQuantity("0,125")).toMatchObject({ ok: true, normalized: "0.125" });
    expect(parseQuantity("0,1255")).toEqual({ ok: false, error: "too_many_decimals" });
  });
});

describe("formatDecimal", () => {
  it("uses a decimal comma and dots for thousands", () => {
    expect(formatDecimal(2.5)).toBe("2,5");
    expect(formatDecimal(1234.5)).toBe("1.234,5");
    expect(formatDecimal(1234567)).toBe("1.234.567");
    expect(formatDecimal(999)).toBe("999");
    expect(formatDecimal(1000)).toBe("1.000");
  });

  it("accepts numeric strings from the database", () => {
    expect(formatDecimal("1234.50")).toBe("1.234,5");
    expect(formatDecimal("0.125")).toBe("0,125");
  });

  it("keeps the minimum number of decimals", () => {
    expect(formatDecimal(5, { minDecimals: 2 })).toBe("5,00");
    expect(formatDecimal(5.1, { minDecimals: 2, maxDecimals: 2 })).toBe("5,10");
  });

  it("rounds to the maximum number of decimals", () => {
    expect(formatDecimal(1.23456)).toBe("1,235");
    expect(formatDecimal(2.999, { maxDecimals: 2 })).toBe("3");
  });

  it("handles negative numbers and never shows minus zero", () => {
    expect(formatDecimal(-1234.5)).toBe("-1.234,5");
    expect(formatDecimal(-0.0001)).toBe("0");
  });

  it("shows a dash when there is no value, never a zero", () => {
    expect(formatDecimal(null)).toBe(EMPTY_VALUE);
    expect(formatDecimal(undefined)).toBe(EMPTY_VALUE);
    expect(formatDecimal("")).toBe(EMPTY_VALUE);
    expect(formatDecimal("abc")).toBe(EMPTY_VALUE);
    expect(formatDecimal(Number.NaN)).toBe(EMPTY_VALUE);
  });
});

describe("formatMoney", () => {
  it("always shows two decimals and the euro sign", () => {
    expect(formatMoney(100)).toBe(`100,00${NBSP}€`);
    expect(formatMoney(1234.5)).toBe(`1.234,50${NBSP}€`);
    expect(formatMoney("280.00")).toBe(`280,00${NBSP}€`);
  });

  it("shows a dash for a missing amount", () => {
    expect(formatMoney(null)).toBe(EMPTY_VALUE);
  });
});

describe("formatQuantity", () => {
  it("shows the unit beside the quantity", () => {
    expect(formatQuantity(2.5, "g")).toBe(`2,5${NBSP}g`);
    expect(formatQuantity("1500.000", "ml")).toBe(`1.500${NBSP}ml`);
  });

  it("works without a unit", () => {
    expect(formatQuantity(3)).toBe("3");
    expect(formatQuantity(null, "g")).toBe(EMPTY_VALUE);
  });
});

describe("round trip", () => {
  it.each([0, 2.5, 1500, 1234.567, 0.125])("formats and parses %d back", (value) => {
    const parsed = parseDecimal(formatDecimal(value));
    // 1.500 is ambiguous on its own, so only values that format without that shape round-trip.
    if (value === 1500) {
      expect(parsed).toEqual({ ok: false, error: "ambiguous" });
    } else {
      expect(parsed).toMatchObject({ ok: true, value });
    }
  });
});

describe("formatFileSize", () => {
  it("counts in bytes, kB, MB and GB", () => {
    expect(formatFileSize(0)).toBe(`0${NBSP}B`);
    expect(formatFileSize(512)).toBe(`512${NBSP}B`);
    expect(formatFileSize(1024)).toBe(`1${NBSP}kB`);
    expect(formatFileSize(1536)).toBe(`1,5${NBSP}kB`);
    expect(formatFileSize(12_400_000)).toBe(`11,8${NBSP}MB`);
    expect(formatFileSize(100 * 1024 * 1024)).toBe(`100${NBSP}MB`);
    expect(formatFileSize(3 * 1024 * 1024 * 1024)).toBe(`3${NBSP}GB`);
  });

  it("never shows 1.024 of a unit", () => {
    expect(formatFileSize(1024 * 1024 - 1)).toBe(`1${NBSP}MB`);
  });

  it("accepts a size that arrives as text, and shows a dash for a missing one", () => {
    expect(formatFileSize("2048")).toBe(`2${NBSP}kB`);
    expect(formatFileSize(null)).toBe(EMPTY_VALUE);
    expect(formatFileSize(-1)).toBe(EMPTY_VALUE);
  });
});
