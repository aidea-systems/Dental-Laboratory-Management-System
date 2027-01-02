// Money in the browser is counted in whole cents, so a sum of amounts is exact. An amount
// arrives from the database as a number with two decimals, or from a form as the text
// `parseMoney` produced ("12.50").

/** `12.5`, `"12.50"` and `"12"` become 1250. Anything that is not an amount: NaN. */
export function toCents(value: number | string): number {
  const text = typeof value === "number" ? value.toFixed(2) : value.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return Number.NaN;
  const cents = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}

/** 1250 becomes `"12.50"`, the text the database takes. */
export function fromCents(cents: number): string {
  const whole = Math.abs(Math.trunc(cents));
  const text = `${Math.floor(whole / 100)}.${String(whole % 100).padStart(2, "0")}`;
  return cents < 0 ? `-${text}` : text;
}

/**
 * What a payment pays and an invoice covers: a job, or one kind of work of a job whose
 * price is known kind by kind (the owner, 2027-01-02: an obračun has a line per kind, and
 * one kind can be paid in cash while the others go on an invoice). The key of a whole job
 * is its id; a kind's is the job's id and the kind's.
 */
export function partKey(jobId: string, workTypeId: string | null | undefined): string {
  return workTypeId ? `${jobId}:${workTypeId}` : jobId;
}

/** The job and the kind a key names; no kind: the job as a whole. */
export function splitPartKey(key: string): { jobId: string; workTypeId: string | null } {
  const [jobId = "", workTypeId] = key.split(":");
  return { jobId, workTypeId: workTypeId || null };
}

export interface OwedJob {
  /** The key of the part (`partKey`): a job, or a kind of a job. */
  jobId: string;
  /** What it still owes, in cents. */
  owed: number;
}

export interface Share {
  /** The key of the part (`partKey`). */
  jobId: string;
  cents: number;
}

/**
 * Spreads an amount over jobs in the order given: each job gets what it owes until the
 * amount runs out, so the last one may be paid in part (SRS 18.7). What no job takes is
 * the rest, which stays as the clinic's credit.
 */
export function spread(amount: number, jobs: OwedJob[]): { shares: Share[]; rest: number } {
  let rest = Number.isFinite(amount) && amount > 0 ? Math.trunc(amount) : 0;
  const shares: Share[] = [];
  for (const job of jobs) {
    if (rest === 0) break;
    const cents = Math.min(rest, Math.max(0, job.owed));
    if (cents > 0) {
      shares.push({ jobId: job.jobId, cents });
      rest -= cents;
    }
  }
  return { shares, rest };
}

/**
 * The shares as the form sends them: `[{"jobId": ..., "amount": "60.00"}]`, with
 * `"workTypeId"` where the share is a kind's.
 */
export function sharesJson(shares: Share[]): string {
  return JSON.stringify(
    shares.map((share) => {
      const { jobId, workTypeId } = splitPartKey(share.jobId);
      const amount = fromCents(share.cents);
      return workTypeId ? { jobId, workTypeId, amount } : { jobId, amount };
    }),
  );
}
