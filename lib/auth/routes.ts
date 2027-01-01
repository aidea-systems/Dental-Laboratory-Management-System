import type { Route } from "next";
import { OWNER_SECOND_STEP, SECOND_STEP_ROLES } from "./second-step-switch";

/**
 * The four roles of a laboratory, and the system administrator ("admin"): whoever runs
 * the platform, not somebody of a laboratory. It manages accounts and reads nothing of a
 * laboratory's work (20270122110000_system_admin.sql).
 */
export type UserRole = "owner" | "employee" | "dentist" | "accountant" | "admin";
export type AccountStatus = "pending" | "active" | "rejected" | "deactivated";

export const LOGIN_PATH = "/prijava";
/**
 * Where a signed-in person is sent to be sent on: to the home of their role, to the
 * waiting page or to the second step. "/" itself is the public website; the proxy sends
 * a signed-in visitor from there to here.
 */
export const ENTRY_PATH = "/ulaz";
/** The public website: the one page that says what the platform is. */
export const WEBSITE_PATH = "/";
export const PENDING_PATH = "/ceka-odobrenje";
export const BLOCKED_PATH = "/pristup-onemogucen";
export const NEW_PASSWORD_PATH = "/nova-lozinka";
/** Where the owner types the code of the authenticator app, or sets one up. */
export const SECOND_STEP_PATH = "/dva-koraka";

/** Each role has its own area and its own home screen. */
export const ROLE_HOME = {
  owner: "/vlasnik",
  employee: "/zaposlenik",
  dentist: "/doktor",
  accountant: "/racunovodstvo",
  admin: "/admin",
} as const satisfies Record<UserRole, Route>;

/** Reachable without being signed in. Everything else needs a session. */
const PUBLIC_PATHS = [
  "/prijava",
  "/zaboravljena-lozinka",
  "/pozivnica",
  "/auth/confirm",
  "/odjava",
  "/dev",
  // Where the partner laboratory's button "Demo" leads. It shows nothing unless
  // DEMO_VIEWER is on (features/demo-viewer).
  "/demo",
];

/** Pages a signed-in user has no use for; they are sent to their home screen instead. */
const SIGNED_OUT_ONLY_PATHS = ["/prijava", "/zaboravljena-lozinka"];

/**
 * Public as exactly this address, with nothing below it: the website, and what tells a
 * search engine which of the site's pages it may list (the website, and nothing else).
 */
const PUBLIC_EXACT_PATHS: readonly string[] = [WEBSITE_PATH, "/robots.txt"];

function matches(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT_PATHS.includes(pathname) || matches(pathname, PUBLIC_PATHS);
}

export function isSignedOutOnlyPath(pathname: string): boolean {
  return matches(pathname, SIGNED_OUT_ONLY_PATHS);
}

/**
 * Whether the second step is this account's business at all: an owner's, a system
 * administrator's and a dentist's (SECOND_STEP_ROLES), where it is switched on
 * (OWNER_SECOND_STEP). Never the demo's visitor's: that account is shared by everybody
 * who presses "Demo", so nobody could hold its device, and its requests can change
 * nothing whatever it is signed in with. The database says the same
 * (private.active_role, 20270202100000_clinic_second_step.sql).
 */
export function hasSecondStep(account: { role: UserRole; viewOnly?: boolean }): boolean {
  return OWNER_SECOND_STEP && SECOND_STEP_ROLES.includes(account.role) && !account.viewOnly;
}

/**
 * The owner signs in in two steps (BUILD_PHASES Phase 10), and so do the system
 * administrator and the people of a clinic. Until the second one is passed the session
 * opens nothing: the database gives such a session no role at all.
 */
export function needsSecondStep(account: {
  role: UserRole;
  status: AccountStatus;
  secondStep: boolean;
  viewOnly?: boolean;
}): boolean {
  return hasSecondStep(account) && account.status === "active" && !account.secondStep;
}

/** Where an account belongs, given its status, its role and how far it has signed in. */
export function homePathFor(account: {
  role: UserRole;
  status: AccountStatus;
  secondStep: boolean;
  viewOnly?: boolean;
}): Route {
  if (account.status === "pending") return PENDING_PATH;
  if (account.status !== "active") return BLOCKED_PATH;
  if (needsSecondStep(account)) return SECOND_STEP_PATH;
  return ROLE_HOME[account.role];
}

/**
 * A path to return to after signing in, taken from the address bar. Only paths inside this
 * application are accepted: `//evil.example` and `https://evil.example` are refused, so the
 * login page cannot be used to send someone to another site.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\"))
    return null;
  try {
    const url = new URL(value, "http://internal.invalid");
    if (url.origin !== "http://internal.invalid") return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}
