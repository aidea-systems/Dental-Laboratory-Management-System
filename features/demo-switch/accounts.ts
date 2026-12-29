// TEMPORARY (asked for by the owner on 2026-12-29, to be removed when the build is finished):
// the demo accounts the "Uloga" menu switches between. Remove the whole folder
// features/demo-switch, its uses in role-shell.tsx, dva-koraka and ceka-odobrenje, the
// `demoSwitch` texts and its line in lib/auth/guards.test.ts.
//
// Accounts of scripts/lite/config.mjs, which every demo has; a test compares them.

import type { UserRole } from "@/lib/auth/routes";

export const DEMO_DOMAIN = "@lab.test";

export interface DemoAccount {
  email: string;
  name: string;
  role: UserRole;
}

// One account per role, as the owner asked: owner, employee, dentist.
export const DEMO_SWITCH_ACCOUNTS: readonly DemoAccount[] = [
  { email: "vlasnik@lab.test", name: "Vlasnik Demo", role: "owner" },
  { email: "zaposlenik@lab.test", name: "Zaposlenik Demo", role: "employee" },
  { email: "doktor@lab.test", name: "Doktor Demo", role: "dentist" },
];

export function isDemoEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.toLowerCase().endsWith(DEMO_DOMAIN);
}
