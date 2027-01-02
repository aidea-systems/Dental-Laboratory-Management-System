import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { createClient } from "@/lib/supabase/server";
import type { JobOrder } from "./schemas";

/**
 * The purchase orders of a job, the oldest first, for the doctors of its clinic and for
 * the owner of its laboratory. The database gives anybody else nothing, and another
 * clinic's or laboratory's job has none.
 */
export async function listJobOrders(jobId: string): Promise<JobOrder[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_orders", { p_job_id: jobId });
  if (error) throw new Error("Could not read the orders of the job");
  return data.map((row) => ({
    id: row.order_id,
    number: row.number,
    orderDate: row.order_date,
    cancelled: row.cancelled,
    items: row.items,
    workTypeIds: row.work_type_ids,
  }));
}
