import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { toClinicKind, type ClinicKind } from "@/features/clinics/kind";
import { createClient } from "@/lib/supabase/server";
import {
  homePathFor,
  LOGIN_PATH,
  needsSecondStep,
  type AccountStatus,
  type UserRole,
} from "./routes";
import { SECOND_STEP_ROLES } from "./second-step-switch";
import { LOCKED_PATH, toLaboratoryTier, type LaboratoryTier } from "./tiers";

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
   * For a dentist with a clinic: whether it is a dental practice or a partner laboratory.
   * It chooses words and whether a patient is asked for, and is no right to anything: the
   * database decides what a job of a laboratory needs. Null for every other account.
   */
  clinicKind: ClinicKind | null;
  /**
   * The visitor of the demo: an owner who reads and can change nothing. It chooses what is
   * shown (a notice, no menu of accounts); the refusing is the database's, which makes
   * every request of such an account read-only (20270118100000_demo_viewer.sql).
   */
  viewOnly: boolean;
  /**
   * For a laboratory's person: the tier of the laboratory (`lib/auth/tiers.ts`). It
   * chooses what is shown (locked items, the simple job), and is no right to anything:
   * the database refuses what a free laboratory cannot write. Null for a dentist and
   * the administrator.
   */
  laboratoryTier: LaboratoryTier | null;
  /**
   * An employee the owner let create jobs ("Može kreirati poslove"). It chooses what is
   * shown (the item "Novi posao"); the database decides again when a job is made.
   */
  canCreateJobs: boolean;
  /**
   * True when this session has passed a second factor: the `aal` claim of the verified
   * token is `aal2`. The owner, the system administrator and the people of a clinic
   * are asked for one (`hasSecondStep`); for them nothing opens without it, here or in
   * the database.
   */
  secondStep: boolean;
}

/**
 * Whose session this is, from the verified token alone (`getClaims`, never `getSession`).
 * It says who is asking and nothing about what they may do: role and status are read from
 * `profiles` by `getSessionUser`. Shared by everything that renders the same request.
 */
const sessionClaims = cache(async (): Promise<{ userId: string; secondStep: boolean } | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  return { userId, secondStep: data?.claims?.aal === "aal2" };
});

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
  const claims = await sessionClaims();
  if (!claims) return null;
  const { userId, secondStep } = claims;

  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    // The dentist's own record and clinic come in the same request. Row Level Security
    // gives them to a dentist only; every other role gets none.
    .select(
      `id, email, full_name, phone, role, status, requested_clinic_name, view_only,
       can_create_jobs,
       dentist:dentists!dentists_profile_id_fkey(clinic:clinics(kind)),
       laboratory:laboratories!profiles_laboratory_id_fkey(tier)`,
    )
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
      clinicKind: null,
      viewOnly: false,
      laboratoryTier: null,
      canCreateJobs: false,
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
    clinicKind:
      profile.role === "dentist" && profile.dentist?.clinic
        ? toClinicKind(profile.dentist.clinic.kind)
        : null,
    viewOnly: profile.view_only,
    laboratoryTier: toLaboratoryTier(profile.laboratory?.tier),
    canCreateJobs: profile.role === "employee" && profile.can_create_jobs,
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
 * An account that signs in in two steps (the owner, the system administrator, a
 * dentist), signed in with the password, whether or not the second step is passed. ONLY
 * for the page and the actions of the second step itself: they are what such an account
 * can reach before it. Everything else asks `requireRole(...)`, which insists on the
 * second step. (The name is from the time when only the owner had a second step.)
 */
export async function requireOwnerBeforeSecondStep(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || !SECOND_STEP_ROLES.includes(user.role)) {
    redirect(homePathFor(user));
  }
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

/**
 * For a page of the full tier, on the line after its role check: the owner of a free
 * laboratory is sent to the page that says what the full tier holds. It chooses what is
 * shown; an action behind such a page is refused by the database (`full_tier_required`).
 */
export function requireFullTier(user: SessionUser): void {
  if (user.laboratoryTier === "free") redirect(LOCKED_PATH);
}

/** An active user of any role. For pages every role has, such as the profile. */
export async function requireActiveUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.status !== "active" || needsSecondStep(user)) redirect(homePathFor(user));
  return user;
}

/**
 * Starts a page's reads at once, to be awaited after the role check, so that the check
 * and the reads travel to the database together and not one after the other:
 *
 *   const reading = begin(() => listClinics());
 *   await requireRole("owner");
 *   const clinics = await reading;
 *
 * The reads run with the visitor's own session, so the database gives a visitor without
 * the role nothing (Row Level Security), and nothing of what was read is used: the check
 * leaves the page first. A read that fails is reported where it is awaited, not here.
 *
 * For reads only, and only in a page (or a route handler that does nothing but read, as
 * the number on the bell): a Server Action still starts with its check.
 * `lib/auth/guards.test.ts` fails when a page awaits anything but its address before
 * the check.
 *
 * A part of a page that reads by itself (the files of a job, a conversation) is started
 * the same way: its read is wrapped in React's `cache`, the page calls its `preload…`
 * function, and the part gets the read that is already on its way.
 */
export function begin<T>(read: () => Promise<T>): Promise<T> {
  // `io()` first: nothing of the read runs while a page is prepared ahead of a request,
  // not even the part before its first `await` (a read that looks at the clock).
  const reading = io().then(read);
  reading.catch(() => {
    // Reported by whoever awaits it. Without this, a read that fails while the check is
    // sending the visitor away would count as an error nobody handled.
  });
  return reading;
}

/**
 * `begin` for a read that needs to know who is asking: which jobs are the person's own,
 * which messages they have read.
 *
 *   const reading = beginAs((me) => listClinicJobs(me));
 *   const user = await requireRole("dentist");
 *   const jobs = await reading;
 *
 * The id is the one in the verified token, the same that `requireRole` returns. It marks
 * rows as the person's own and is no right to anything: the check and the database decide
 * what may be read.
 */
export function beginAs<T>(read: (userId: string) => Promise<T>): Promise<T> {
  return begin(async () => {
    const claims = await sessionClaims();
    // Nobody is signed in: the check sends the visitor to the login page, and nothing
    // awaits this.
    if (!claims) throw new Error("Nobody is signed in");
    return read(claims.userId);
  });
}
