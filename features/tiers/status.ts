import type { JobStatus, StageStatus } from "@/features/jobs/labels";

/**
 * The four statuses of a job at a free laboratory (the owner of the platform,
 * 2027-01-01: "those 4 simple statuses"). None of them is stored: each is a state the
 * database already has. A job of a free laboratory has one step, so "accepted" is the
 * started job whose step waits, "in work" the step its owner took, "finished" the job
 * that is done and "delivered" its delivery record.
 */
export const SIMPLE_STATUSES = ["accepted", "in_work", "finished", "delivered"] as const;
export type SimpleStatus = (typeof SIMPLE_STATUSES)[number];

/**
 * Where a job stands among the four. Null for what is none of them: an inquiry, a job
 * in correction, a job whose step is not its owner's to move.
 */
export function simpleStatusOf(job: {
  status: JobStatus;
  stageStatus: StageStatus | null;
  delivered: boolean;
}): SimpleStatus | null {
  if (job.status === "done") return job.delivered ? "delivered" : "finished";
  if (job.status !== "started") return null;
  if (job.stageStatus === "in_progress") return "in_work";
  return job.stageStatus === "available" ? "accepted" : null;
}
