import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  homePathFor,
  LOGIN_PATH,
  needsSecondStep,
  type AccountStatus,
  type UserRole,
} from "./routes";

/** What the application knows about the person making this request. */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: AccountStatus;
  /** What a self-registered dentist typed as their clinic. Shown back to them while they wait. */
  requestedClinicName: string | null;
  /**
   * True when this session has passed a second factor: the `aal` claim of the verified
   * token is `aal2`. Only the owner is asked for one; for the owner, nothing opens
   * without it, here or in the database.
   */
  secondStep: boolean;
}

/**
 * The signed-in user, or null.
 *
 * Identity comes from a verified token (`getClaims`, never `getSession`). Role and status
 * are read from the `profiles` table on every request and are never cached across requests:
 * that is what makes a deactivation take effect on the user's very next click. Nothing here
 * is taken from `user_metadata`, which the user can edit.
 *
 * `cache` only shares the result between components rendering the same request.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const secondStep = data?.claims?.aal === "aal2";

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, phone, role, status, requested_clinic_name")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    // Do not guess. Showing the error screen is right; treating the user as signed out or,
    // worse, as signed in with unknown rights, is not.
    throw new Error(`Could not read the signed-in user's profile: ${error.message}`);
  }
  if (!profile) {
    // A login without a profile row should not exist (a trigger creates one with every
    // login). If it ever does, give it no rights at all, and a page with a log-out button,
    // rather than bouncing it between the login page and the home page.
    return {
      id: userId,
      email: "",
      fullName: "",
      phone: null,
      role: "dentist",
      status: "deactivated",
      requestedClinicName: null,
      secondStep,
    };
  }

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    phone: profile.phone,
    role: profile.role,
    status: profile.status,
    requestedClinicName: profile.requested_clinic_name,
    secondStep,
  };
});

/** A signed-in user of any status, or a redirect to the login page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
}

/**
 * An ACTIVE user with exactly this role, or a redirect to where the account belongs.
 *
 * Call it at the top of every page and every Server Action in a role's area. A layout is
 * not enough: layouts do not run again when the user moves between pages.
 * The database enforces the same rule on every row regardless (Row Level Security).
 */
export async function requireRole(role: UserRole): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || user.role !== role || needsSecondStep(user)) {
    redirect(homePathFor(user));
  }
  return user;
}

/**
 * The owner, signed in with the password, whether or not the second step is passed. ONLY
 * for the page and the actions of the second step itself: they are what an owner can
 * reach before it. Everything else asks `requireRole("owner")`, which insists on it.
 */
export async function requireOwnerBeforeSecondStep(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || user.role !== "owner") redirect(homePathFor(user));
  return user;
}

/**
 * An ACTIVE user with one of these roles. For an action two roles share: the files of a job
 * are added by the owner and, while it is still an inquiry, by the clinic's dentists. The
 * database function behind the action decides what each of them may do.
 */
export async function requireAnyRole(...roles: UserRole[]): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || !roles.includes(user.role) || needsSecondStep(user)) {
    redirect(homePathFor(user));
  }
  return user;
}

/** An active user of any role. For pages every role has, such as the profile. */
export async function requireActiveUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || needsSecondStep(user)) redirect(homePathFor(user));
  return user;
}
