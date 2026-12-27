"use server";

import { refresh } from "next/cache";
import { requireActiveUser } from "@/lib/auth/session";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";

export async function markAllNotificationsReadAction(): Promise<FormState> {
  const user = await requireActiveUser();
  const supabase = await createClient();

  // `read_at` is the only column a user may write, and only on their own rows.
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .is("read_at", null);
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}
