"use server";

import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { DEMO_SWITCH_ACCOUNTS, isDemoEmail } from "./accounts";
import { demoSwitchOn } from "./enabled";

// TEMPORARY (see accounts.ts). The password every demo account has; it is already public
// in scripts/lite/config.mjs and in the demo's instructions, so knowing it gives nothing.
const DEMO_PASSWORD = "Demo-lozinka-1";

/**
 * Signs this browser in as another demo account. Refused unless DEMO_SWITCHER is on, the
 * current session is a demo account, and the target is one of the fixed demo accounts:
 * the same as typing that account's public password on the login page. The owner still
 * passes the second step afterwards; nothing here skips it.
 */
export async function switchDemoAccountAction(email: string): Promise<FormState> {
  if (!demoSwitchOn()) return errorState(t("demoSwitch.off"));
  const current = await getSessionUser();
  if (!current || !isDemoEmail(current.email)) return errorState(t("demoSwitch.notDemo"));
  // The demo's visitor can change nothing, and so cannot become an account that can.
  if (current.viewOnly) return errorState(t("errors.viewOnly"));
  const target = DEMO_SWITCH_ACCOUNTS.find((account) => account.email === email);
  if (!target) return errorState(t("demoSwitch.failed"));

  try {
    // No sign-out first: the new session's cookies replace the old ones. A sign-out would
    // change the cookies even when the sign-in then fails, and Next.js draws the page again
    // after an action that changes cookies, which would show the login page.
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: target.email,
      password: DEMO_PASSWORD,
    });
    if (error) return errorState(t("demoSwitch.failed"));
  } catch {
    return errorState(t("demoSwitch.failed"));
  }
  return successState();
}
