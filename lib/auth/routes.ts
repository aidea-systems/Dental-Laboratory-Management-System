import type { Route } from "next";

export type UserRole = "owner" | "employee" | "dentist" | "accountant";
export type AccountStatus = "pending" | "active" | "rejected" | "deactivated";

export const LOGIN_PATH = "/prijava";
export const PENDING_PATH = "/ceka-odobrenje";
export const BLOCKED_PATH = "/pristup-onemogucen";
export const NEW_PASSWORD_PATH = "/nova-lozinka";

/** Each role has its own area and its own home screen. */
export const ROLE_HOME = {
  owner: "/vlasnik",
  employee: "/zaposlenik",
  dentist: "/doktor",
  accountant: "/racunovodstvo",
} as const satisfies Record<UserRole, Route>;

/** Reachable without being signed in. Everything else needs a session. */
const PUBLIC_PATHS = [
  "/prijava",
  "/registracija",
  "/zaboravljena-lozinka",
  "/pozivnica",
  "/auth/confirm",
  "/odjava",
  "/dev",
];

/** Pages a signed-in user has no use for; they are sent to their home screen instead. */
const SIGNED_OUT_ONLY_PATHS = ["/prijava", "/registracija", "/zaboravljena-lozinka"];

function matches(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isPublicPath(pathname: string): boolean {
  return matches(pathname, PUBLIC_PATHS);
}

export function isSignedOutOnlyPath(pathname: string): boolean {
  return matches(pathname, SIGNED_OUT_ONLY_PATHS);
}

/** Where an account belongs, given its status and role. */
export function homePathFor(account: { role: UserRole; status: AccountStatus }): Route {
  if (account.status === "pending") return PENDING_PATH;
  if (account.status !== "active") return BLOCKED_PATH;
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
