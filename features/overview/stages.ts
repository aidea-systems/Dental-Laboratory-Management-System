// The columns of the phase board (SRS 17, D22). The database gives every job the key of
// its current stage (the name without case, extra spaces and marks); jobs with the same
// key share a column.

export interface StageJob {
  stageKey: string;
  currentStageName: string | null;
  stageSequence: number | null;
}

export interface StageColumn<Job> {
  key: string;
  /** The spelling most of the column's jobs use. */
  name: string;
  jobs: Job[];
}

/** The spelling used most often; of equally common ones, the first in the alphabet. */
function commonName(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return (
    [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "hr"))[0]?.[0] ??
    ""
  );
}

function average(values: number[]): number {
  return values.length === 0
    ? Number.MAX_SAFE_INTEGER
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Groups jobs by the key of their current stage. Columns follow the order of production:
 * a stage that usually comes earlier in a job stands further left. Jobs with no active
 * stage (a correction of a finished job that waits for the owner's decision) come last,
 * under `noStageName`. Inside a column the jobs keep the order they came in.
 */
export function groupByStage<Job extends StageJob>(
  jobs: Job[],
  noStageName: string,
): StageColumn<Job>[] {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const list = groups.get(job.stageKey);
    if (list) list.push(job);
    else groups.set(job.stageKey, [job]);
  }

  return [...groups.entries()]
    .map(([key, list]) => ({
      key,
      name:
        key === ""
          ? noStageName
          : commonName(list.map((job) => (job.currentStageName ?? "").trim().replace(/\s+/g, " "))),
      jobs: list,
      position:
        key === ""
          ? Number.MAX_SAFE_INTEGER
          : average(list.flatMap((job) => (job.stageSequence === null ? [] : [job.stageSequence]))),
    }))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "hr"))
    .map(({ key, name, jobs: list }) => ({ key, name, jobs: list }));
}
