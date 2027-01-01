import { describe, expect, it } from "vitest";
import { simpleStatusOf, SIMPLE_STATUSES } from "./status";

describe("the four statuses of a free laboratory's job", () => {
  it("are in the order in which a job passes them", () => {
    expect(SIMPLE_STATUSES).toEqual(["accepted", "in_work", "finished", "delivered"]);
  });

  it("an accepted job waits for its work to start", () => {
    expect(simpleStatusOf({ status: "started", stageStatus: "available", delivered: false })).toBe(
      "accepted",
    );
  });

  it("a job whose one step is under way is in work", () => {
    expect(
      simpleStatusOf({ status: "started", stageStatus: "in_progress", delivered: false }),
    ).toBe("in_work");
  });

  it("a done job is finished until it is handed over", () => {
    expect(simpleStatusOf({ status: "done", stageStatus: "completed", delivered: false })).toBe(
      "finished",
    );
    expect(simpleStatusOf({ status: "done", stageStatus: "completed", delivered: true })).toBe(
      "delivered",
    );
  });

  it("an inquiry and a correction are none of the four", () => {
    expect(simpleStatusOf({ status: "inquiry", stageStatus: null, delivered: false })).toBeNull();
    expect(
      simpleStatusOf({ status: "correction", stageStatus: "paused", delivered: false }),
    ).toBeNull();
  });

  it("a delivery record alone does not make a job in production delivered", () => {
    // A finished job that went back to production has an old record of its delivery.
    expect(simpleStatusOf({ status: "started", stageStatus: "available", delivered: true })).toBe(
      "accepted",
    );
  });
});
