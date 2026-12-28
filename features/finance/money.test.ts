import { describe, expect, it } from "vitest";
import { fromCents, sharesJson, spread, toCents } from "./money";

describe("toCents", () => {
  it("reads an amount of the database and of a form without a float in between", () => {
    expect(toCents(12.5)).toBe(1250);
    expect(toCents("12.50")).toBe(1250);
    expect(toCents("12")).toBe(1200);
    expect(toCents("0.07")).toBe(7);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1234567.89)).toBe(123456789);
    expect(toCents("-3.2")).toBe(-320);
  });

  it("gives NaN for what is not an amount", () => {
    expect(toCents("12,50")).toBeNaN();
    expect(toCents("1.234")).toBeNaN();
    expect(toCents("")).toBeNaN();
  });
});

describe("fromCents", () => {
  it("writes cents as the text the database takes", () => {
    expect(fromCents(1250)).toBe("12.50");
    expect(fromCents(7)).toBe("0.07");
    expect(fromCents(0)).toBe("0.00");
    expect(fromCents(-320)).toBe("-3.20");
  });
});

describe("spread", () => {
  const jobs = [
    { jobId: "a", owed: 6000 },
    { jobId: "b", owed: 28000 },
    { jobId: "c", owed: 10000 },
  ];

  it("pays the jobs in order and the last one in part", () => {
    expect(spread(40000, jobs)).toEqual({
      shares: [
        { jobId: "a", cents: 6000 },
        { jobId: "b", cents: 28000 },
        { jobId: "c", cents: 6000 },
      ],
      rest: 0,
    });
  });

  it("pays a part of the first job when the amount is smaller than its debt", () => {
    expect(spread(4000, jobs)).toEqual({ shares: [{ jobId: "a", cents: 4000 }], rest: 0 });
  });

  it("leaves what no job takes as the rest", () => {
    expect(spread(50000, jobs).rest).toBe(6000);
    expect(spread(1500, [])).toEqual({ shares: [], rest: 1500 });
  });

  it("gives nothing for an amount that is not above zero", () => {
    expect(spread(0, jobs)).toEqual({ shares: [], rest: 0 });
    expect(spread(Number.NaN, jobs)).toEqual({ shares: [], rest: 0 });
    expect(spread(-5, jobs)).toEqual({ shares: [], rest: 0 });
  });

  it("skips a job that owes nothing", () => {
    expect(
      spread(100, [
        { jobId: "a", owed: 0 },
        { jobId: "b", owed: 500 },
      ]).shares,
    ).toEqual([{ jobId: "b", cents: 100 }]);
  });
});

describe("sharesJson", () => {
  it("is the list the form sends", () => {
    expect(sharesJson([{ jobId: "a", cents: 6000 }])).toBe('[{"jobId":"a","amount":"60.00"}]');
  });
});
