import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { requireSupabaseEnv } from "./env";

/**
 * Supabase in the browser, acting as the signed-in user. Row Level Security applies.
 * Not used yet: Phase 1 does everything on the server. Direct file uploads (Phase 3) are
 * the first thing that needs it.
 */
export function createClient() {
  const { url, publishableKey } = requireSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
