import "server-only";

import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { requireSupabaseEnv } from "./env";

/**
 * Supabase on the server, acting as the signed-in user: the session comes from the
 * request's cookies, so Row Level Security applies to every query. Create a new client for
 * each request; never keep one in a module variable.
 *
 * `await io()` keeps everything that follows out of every prerender, including the ones
 * Next.js makes ahead of a click (partial prefetching): nothing read with a user's session
 * is ever produced before that user actually asks for the page, so a deactivated account
 * cannot be served something prepared while it was still active. It is also required
 * because the Supabase client reads the clock, which a prerender does not allow.
 */
export async function createClient() {
  await io();
  const { url, publishableKey } = requireSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called while rendering a Server Component, where cookies cannot be written.
          // Safe to ignore: `proxy.ts` refreshes the session on every request.
        }
      },
    },
  });
}
