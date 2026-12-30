import { isDemoEmail } from "../accounts";
import { demoSwitchOn } from "../enabled";
import { DemoSwitcher } from "./demo-switcher";

/**
 * TEMPORARY (see ../accounts.ts). Nothing at all unless DEMO_SWITCHER is on and the person
 * signed in is a demo account.
 */
export function DemoSwitch({
  email,
  placement,
  viewOnly = false,
}: {
  email: string;
  placement: "header" | "card";
  /** The demo's visitor gets no menu: it would lead to accounts that can change things. */
  viewOnly?: boolean;
}) {
  if (viewOnly || !demoSwitchOn() || !isDemoEmail(email)) return null;
  return <DemoSwitcher currentEmail={email} placement={placement} />;
}
