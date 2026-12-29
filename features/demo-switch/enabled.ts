import "server-only";

// TEMPORARY (see accounts.ts). The "Demo" menu exists only where DEMO_SWITCHER is "on":
// the demo project on Vercel. Never set it for the laboratory's real project.
export function demoSwitchOn(): boolean {
  return process.env.DEMO_SWITCHER === "on";
}
