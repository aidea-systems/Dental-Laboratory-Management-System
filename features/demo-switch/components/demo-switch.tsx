import { isDemoEmail } from "../accounts";
import { demoSwitchOn } from "../enabled";
import { DemoSwitcher } from "./demo-switcher";

/**
 * TEMPORARY (see ../accounts.ts). Nothing at all unless DEMO_SWITCHER is on and the person
 * signed in is a demo account.
 */
export function DemoSwitch({ email, placement }: { email: string; placement: "header" | "card" }) {
  if (!demoSwitchOn() || !isDemoEmail(email)) return null;
  return <DemoSwitcher currentEmail={email} placement={placement} />;
}
