import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SecondStepDevice } from "./schemas";

/**
 * The devices that give codes for the signed-in account: the factors Supabase Auth holds
 * as verified. One that was started and never confirmed is not a device.
 *
 * Auth answers this for the account of the session, so there is nothing to filter and
 * nothing another account could be shown.
 */
export async function listDevices(): Promise<SecondStepDevice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error("Could not read the devices of the second step");
  return data.totp
    .map((factor) => ({
      id: factor.id,
      name: factor.friendly_name ?? "",
      addedAt: factor.created_at,
    }))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}
