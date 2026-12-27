/**
 * Connection settings for Supabase. Both values are public by design: the publishable key
 * only identifies the project, and Row Level Security decides what a request may read.
 * The secret key is read in `admin.ts` only.
 */
export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

/** Null when the project has not been connected yet (no `.env.local`). */
export function supabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export class SupabaseNotConfiguredError extends Error {
  constructor(missing: string) {
    super(
      `${missing} is not set. Copy .env.example to .env.local and fill it in ` +
        `(see README, "Run it").`,
    );
    this.name = "SupabaseNotConfiguredError";
  }
}

export function requireSupabaseEnv(): SupabaseEnv {
  const env = supabaseEnv();
  if (!env) {
    throw new SupabaseNotConfiguredError(
      "NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }
  return env;
}
