"use server";

import { t } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { DEMO_VIEWER_EMAIL } from "./account";
import { demoViewerOn } from "./enabled";

// The password every demo account has; it is public in scripts/lite/config.mjs and in the
// demo's instructions. Knowing it gives what the button gives: an account that only reads.
const DEMO_PASSWORD = "Demo-lozinka-1";

/**
 * Signs this browser in as the demo's visitor. Anybody may call it, signed in or not: it
 * takes nothing from the caller, works only where DEMO_VIEWER is on, and signs in to one
 * fixed account.
 *
 * It lets nobody in unless that account really can change nothing: the profile must be
 * marked view-only AND the database must say that this very session's requests are
 * read-only. Were either ever untrue (the account remade by hand, the setting of the Data
 * API lost), the session is closed again: an owner that can write is never handed out.
 */
export async function enterDemoAction(): Promise<FormState> {
  if (!demoViewerOn()) return errorState(t("demoViewer.off"));

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: DEMO_VIEWER_EMAIL,
      password: DEMO_PASSWORD,
    });
    if (error || !data.user) return errorState(t("demoViewer.failed"));

    const [profile, readOnly] = await Promise.all([
      supabase
        .from("profiles")
        .select("role, status, view_only")
        .eq("id", data.user.id)
        .maybeSingle(),
      supabase.rpc("request_is_read_only"),
    ]);
    const harmless =
      profile.data?.view_only === true &&
      profile.data.role === "owner" &&
      profile.data.status === "active" &&
      readOnly.data === true;
    if (!harmless) {
      console.error("The demo's visitor is not view-only here; nobody was let in.");
      await supabase.auth.signOut({ scope: "local" });
      return errorState(t("demoViewer.failed"));
    }
  } catch {
    return errorState(t("demoViewer.failed"));
  }
  return successState();
}
