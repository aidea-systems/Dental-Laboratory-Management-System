import "server-only";

import { parseDemoAddress, type DemoAddress } from "./address";

/**
 * Whether this site lets a visitor in as the demo's view-only owner (the page /demo).
 * Only where DEMO_VIEWER is "on": a site whose database holds invented data and nothing
 * else. Never set it for a laboratory's real project: whoever opens /demo reads everything.
 */
export function demoViewerOn(): boolean {
  return process.env.DEMO_VIEWER === "on";
}

/**
 * Where a partner laboratory's button "Demo" leads (DEMO_URL), or null: then there is no
 * button. The two settings are separate because the button and the demo can be two sites.
 */
export function demoAddress(): DemoAddress | null {
  return parseDemoAddress(process.env.DEMO_URL);
}
