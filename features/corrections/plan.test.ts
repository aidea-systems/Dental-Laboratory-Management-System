import { describe, expect, it } from "vitest";
import { planStagesOf } from "./plan";

const stage = (
  id: string,
  round: number,
  sequence: number,
  status: "completed" | "paused" | "pending" | "superseded" | "available",
) => ({ id, round, sequence, name: `Faza ${sequence}`, kind: "production" as const, status });

describe("the stages a job can be returned to", () => {
  it("lists the plan of a job in its first round, in order", () => {
    const plan = planStagesOf([
      stage("c", 1, 3, "pending"),
      stage("a", 1, 1, "completed"),
      stage("b", 1, 2, "paused"),
    ]);
    expect(plan.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(plan[1]).toEqual({
      id: "b",
      sequence: 2,
      name: "Faza 2",
      kind: "production",
      status: "paused",
    });
  });

  it("offers a position once: its newest row that was not superseded", () => {
    const plan = planStagesOf([
      stage("a1", 1, 1, "completed"),
      stage("b1", 1, 2, "completed"),
      stage("c1", 1, 3, "superseded"),
      stage("b2", 2, 2, "completed"),
      stage("c2", 2, 3, "paused"),
    ]);
    expect(plan.map((item) => item.id)).toEqual(["a1", "b2", "c2"]);
  });

  it("leaves out a position whose every row was superseded", () => {
    expect(planStagesOf([stage("a", 1, 1, "completed"), stage("b", 1, 2, "superseded")])).toEqual([
      expect.objectContaining({ id: "a" }),
    ]);
    expect(planStagesOf([])).toEqual([]);
  });
});
