import { NextResponse, type NextRequest } from "next/server";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { supabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// Log-out is a form POST followed by a full page load (see LogoutButton).
export async function POST(request: NextRequest) {
  if (supabaseEnv()) {
    try {
      const supabase = await createClient();
      // "local": this device only. Signing out on a phone must not sign out the desktop.
      await supabase.auth.signOut({ scope: "local" });
    } catch (error) {
      // The cookies are cleared by the client above even if the server could not be told.
      console.error("Sign-out failed:", error instanceof Error ? error.message : error);
    }
  }
  // 303: the browser follows with a GET.
  return NextResponse.redirect(new URL(LOGIN_PATH, request.url), 303);
}
