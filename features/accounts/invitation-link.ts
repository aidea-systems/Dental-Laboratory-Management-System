import "server-only";

import { refresh } from "next/cache";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import type { InvitationLink } from "./types";

/**
 * What the person who made an invitation needs in order to hand it over: read back with
 * their own session, so nobody gets the link of an invitation they may not read. The
 * secret itself was never stored; it is the caller's.
 */
export async function invitationLink(
  invitationId: string,
  token: string,
): Promise<FormState<InvitationLink>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invitations")
    .select("full_name, email, expires_at")
    .eq("id", invitationId)
    .single();
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(undefined, {
    token,
    fullName: data.full_name,
    email: data.email,
    expiresAt: data.expires_at,
  });
}
