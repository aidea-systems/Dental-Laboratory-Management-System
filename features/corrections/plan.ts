import type { StageStatus } from "@/features/jobs/labels";
import type { StageKind } from "@/features/templates/stage-list";

/** A stage the owner can return a job to: one row per position of the job's plan. */
export interface PlanStage {
  id: string;
  sequence: number;
  name: string;
  kind: StageKind;
  status: StageStatus;
}

/**
 * The stages a job can be returned to, the way `resolve_correction` sees them: for every
 * position the newest row that was not superseded, in order. A stage that was redone in a
 * later round is offered once, as its newest row.
 */
export function planStagesOf<
  Stage extends PlanStage & {
    round: number;
  },
>(stages: Stage[]): PlanStage[] {
  const newest = new Map<number, Stage>();
  for (const stage of stages) {
    if (stage.status === "superseded") continue;
    const known = newest.get(stage.sequence);
    if (!known || stage.round > known.round) newest.set(stage.sequence, stage);
  }
  return [...newest.values()]
    .sort((a, b) => a.sequence - b.sequence)
    .map(({ id, sequence, name, kind, status }) => ({ id, sequence, name, kind, status }));
}
