import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { requireSupabaseEnv, SupabaseNotConfiguredError } from "./env";

/**
 * Supabase with the SECRET key. It bypasses Row Level Security.
 *
 * Allowed uses (BUILD_PHASES 3.1): account administration and scheduled jobs. In Phase 1
 * that is exactly one place: accepting an invitation, where a login must be created for
 * somebody who is not signed in yet. Everything else uses `server.ts`, so the signed-in
 * user's own permissions apply.
 *
 * Never import this from a Client Component (`server-only` makes that a build error) and
 * never return its results to the browser without choosing the fields.
 */
export function createAdminClient() {
  const { url } = requireSupabaseEnv();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new SupabaseNotConfiguredError("SUPABASE_SECRET_KEY");

  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
