import { describe, expect, it } from "vitest";
import { fromCents, partKey, sharesJson, splitPartKey, spread, toCents } from "./money";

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

  it("names the kind of work where the share is one kind's", () => {
    expect(
      sharesJson([
        { jobId: partKey("a", "k1"), cents: 220000 },
        { jobId: partKey("b", null), cents: 12000 },
      ]),
    ).toBe('[{"jobId":"a","workTypeId":"k1","amount":"2200.00"},{"jobId":"b","amount":"120.00"}]');
  });
});

describe("the key of what a payment pays", () => {
  it("is the job for a whole job, and the job with the kind for one kind of it", () => {
    expect(partKey("a", null)).toBe("a");
    expect(partKey("a", undefined)).toBe("a");
    expect(partKey("a", "k1")).toBe("a:k1");
    expect(splitPartKey("a")).toEqual({ jobId: "a", workTypeId: null });
    expect(splitPartKey("a:k1")).toEqual({ jobId: "a", workTypeId: "k1" });
  });

  it("spreads an amount over kinds of one job as over jobs", () => {
    // Three kinds of one job owe 3000, 2500 and 2200; 5000 pays the first and part of
    // the second, in the order they are listed.
    expect(
      spread(500000, [
        { jobId: partKey("a", "k1"), owed: 300000 },
        { jobId: partKey("a", "k2"), owed: 250000 },
        { jobId: partKey("a", "k3"), owed: 220000 },
      ]),
    ).toMatchObject({
      shares: [
        { jobId: "a:k1", cents: 300000 },
        { jobId: "a:k2", cents: 200000 },
      ],
    });
  });
});
