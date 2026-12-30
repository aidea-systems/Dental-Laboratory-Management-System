// TEMPORARY (asked for by the owner on 2026-12-29, to be removed when the build is finished):
// the demo accounts the "Uloga" menu switches between. Remove the whole folder
// features/demo-switch, its uses in role-shell.tsx, dva-koraka and ceka-odobrenje, the
// `demoSwitch` texts and its line in lib/auth/guards.test.ts.
//
// Accounts of scripts/lite/config.mjs, which every demo has; a test compares them. The
// partner laboratory's contact person is made by the full demo only (scripts/demo/seed.mjs).

import type { UserRole } from "@/lib/auth/routes";

export const DEMO_DOMAIN = "@lab.test";

export interface DemoAccount {
  email: string;
  name: string;
  role: UserRole;
  /** A dentist's account of a partner laboratory: named as one in the menu. */
  kind?: "laboratory";
}

// One account per role, as the owner asked: owner, employee, dentist. The fourth is the
// profile the owner ordered on 2026-12-30: a partner laboratory.
export const DEMO_SWITCH_ACCOUNTS: readonly DemoAccount[] = [
  { email: "vlasnik@lab.test", name: "Vlasnik Demo", role: "owner" },
  { email: "zaposlenik@lab.test", name: "Zaposlenik Demo", role: "employee" },
  { email: "doktor@lab.test", name: "Doktor Demo", role: "dentist" },
  { email: "partner@lab.test", name: "Partner Demo", role: "dentist", kind: "laboratory" },
];

export function isDemoEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.toLowerCase().endsWith(DEMO_DOMAIN);
}
