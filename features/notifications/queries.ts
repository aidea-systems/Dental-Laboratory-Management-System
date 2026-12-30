import "server-only";

import { cache } from "react";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export interface NotificationItem {
  id: string;
  type: string;
  payload: Json;
  /** The job the notification is about, when it is about one. */
  jobId: string | null;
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

  return data.map((row) => ({
    id: row.id,
    type: row.type,
    payload: row.payload,
    jobId: row.job_id,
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
