import { NextResponse } from "next/server";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { supabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// Log-out is a form POST followed by a full page load (see LogoutButton).
export async function POST() {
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
  // 303: the browser follows with a GET. The address is relative on purpose: the answer
  // then stays on the site the form was sent from, whatever name the server knows itself
  // by. The security policy (`form-action 'self'`) refuses a form that ends elsewhere.
  return new NextResponse(null, { status: 303, headers: { location: LOGIN_PATH } });
}
