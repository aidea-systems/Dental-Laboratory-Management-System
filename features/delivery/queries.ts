import { cache } from "react";
import { isUuid } from "@/features/clinics/queries";
import { createClient } from "@/lib/supabase/server";
import type { DeliveryMethod, DeliveryStatus } from "./labels";

export interface DeliveryRecord {
  id: string;
  method: DeliveryMethod | null;
  status: DeliveryStatus;
  /** One record of a job is the current one; earlier ones stay as they were. */
  isCurrent: boolean;
  deliveredAt: string | null;
  confirmedBy: string | null;
}

/** What a clinic is shown: where the work stands, and when it was delivered. */
export interface ClinicDelivery {
  status: DeliveryStatus;
  method: DeliveryMethod | null;
  deliveredAt: string | null;
}

/**
 * Every delivery record of a job, the oldest first. A job has more than one when a
 * correction was accepted after it had been finished (BUILD_PHASES 4.4). Row Level
 * Security decides who gets them: the owner, and the dentists of the job's clinic.
 */
export const listDeliveries = cache(async (jobId: string): Promise<DeliveryRecord[]> => {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("deliveries")
    .select("id, method, status, is_current, delivered_at, confirmed_by, created_at")
    .eq("job_id", jobId)
    .order("created_at")
    .order("id");
  if (error) throw new Error(`Could not load the deliveries: ${error.message}`);

  return data.map((row) => ({
    id: row.id,
    method: row.method,
    status: row.status,
    isCurrent: row.is_current,
    deliveredAt: row.delivered_at,
    confirmedBy: row.confirmed_by,
  }));
});

/** The current delivery of a job as its clinic sees it; null while there is none. */
export async function getClinicDelivery(jobId: string): Promise<ClinicDelivery | null> {
  if (!isUuid(jobId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("deliveries")
    .select("status, method, delivered_at")
    .eq("job_id", jobId)
    .eq("is_current", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load the delivery: ${error.message}`);
  return data ? { status: data.status, method: data.method, deliveredAt: data.delivered_at } : null;
}

/** The current delivery status of each of these jobs, for a clinic's list. */
export async function clinicDeliveryStatuses(
  jobIds: string[],
): Promise<Map<string, DeliveryStatus>> {
  const statuses = new Map<string, DeliveryStatus>();
  if (jobIds.length === 0) return statuses;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("deliveries")
    .select("job_id, status")
    .in("job_id", jobIds)
    .eq("is_current", true);
  if (error) throw new Error(`Could not load the deliveries: ${error.message}`);
  for (const row of data) statuses.set(row.job_id, row.status);
  return statuses;
}
