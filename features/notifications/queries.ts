import "server-only";

import { cache } from "react";
import { patientNamesOf } from "@/features/jobs/patient-names";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export interface NotificationItem {
  id: string;
  type: string;
  payload: Json;
  /** The job the notification is about, when it is about one. */
  jobId: string | null;
  /** The patient of that job, as far as the reader may know it: what the job is called. */
  patientName: string | null;
  readAt: string | null;
  createdAt: string;
}

/** The signed-in user's notifications, newest first. Row Level Security limits it to their own. */
export const listNotifications = cache(async (limit = 50): Promise<NotificationItem[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, payload, job_id, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  // A notification stores the job's number only; the name is read for the list.
  const patients = await patientNamesOf(data.flatMap((row) => (row.job_id ? [row.job_id] : [])));

  return data.map((row) => ({
    id: row.id,
    type: row.type,
    payload: row.payload,
    jobId: row.job_id,
    patientName: row.job_id ? (patients.get(row.job_id) ?? null) : null,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));
});

export async function unreadNotificationCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw new Error(`Could not count notifications: ${error.message}`);
  return count ?? 0;
}
