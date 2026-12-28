import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  isRetentionCategory,
  type RetentionCategory,
  type RetentionJob,
  type RetentionState,
} from "./schemas";

/**
 * Each category with its period and how many jobs wait (BUILD_PHASES Phase 10: "notice
 * before expiry"). The owner only: the function refuses everybody else.
 */
export async function getRetentionOverview(): Promise<RetentionState[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("retention_overview");
  if (error) throw new Error("Could not read the retention periods");
  return data.flatMap((row) =>
    isRetentionCategory(row.category)
      ? [
          {
            category: row.category,
            years: row.years,
            expired: row.expired_count,
            soon: row.soon_count,
          },
        ]
      : [],
  );
}

/** The jobs of a category whose period has ended or ends within the notice. */
export async function listRetentionJobs(category: RetentionCategory): Promise<RetentionJob[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("retention_jobs", { p_category: category });
  if (error) throw new Error("Could not read the jobs whose retention period ends");
  return data.map((row) => ({
    jobId: row.job_id,
    number: row.job_number,
    clinicName: row.clinic_name,
    closedOn: row.closed_on,
    expiresOn: row.expires_on,
    expired: row.expired,
  }));
}
