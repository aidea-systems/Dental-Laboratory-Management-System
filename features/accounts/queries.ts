import "server-only";

import type { AccountStatus, UserRole } from "@/lib/auth/routes";
import { toClinicKind, type ClinicKind } from "@/features/clinics/kind";
import { createClient } from "@/lib/supabase/server";

// The owner's screens of accounts, and the system administrator's. Each query runs as
// the signed-in user; for anyone else, Row Level Security returns nothing (or only that
// person's own profile). An owner is given no administrator.

export interface PendingDentist {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  requestedClinicName: string | null;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: AccountStatus;
  requestedClinicName: string | null;
  /** The laboratory of an owner, an employee or an accountant; nothing for the others. */
  laboratoryId: string | null;
  /** An employee the owner let create jobs ("Može kreirati poslove"). */
  canCreateJobs: boolean;
}

export type InvitationState = "open" | "expired" | "used" | "revoked";

export interface InvitationItem {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  clinicName: string | null;
  /** The laboratory the invited person joins; nothing for a dentist. */
  laboratoryId: string | null;
  state: InvitationState;
  expiresAt: string;
}

/** An active clinic, with its dentist records that have no login yet. */
export interface ClinicOption {
  id: string;
  name: string;
  /** A dental practice, or a partner laboratory. */
  kind: ClinicKind;
  unlinkedDentists: { id: string; fullName: string }[];
}

export async function listPendingDentists(): Promise<PendingDentist[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, phone, requested_clinic_name, created_at")
    .eq("role", "dentist")
    .eq("status", "pending")
    .order("created_at");
  if (error) throw new Error(`Could not load waiting dentists: ${error.message}`);

  return data.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    requestedClinicName: row.requested_clinic_name,
    createdAt: row.created_at,
  }));
}

const ROLE_ORDER: Record<UserRole, number> = {
  admin: 0,
  owner: 1,
  employee: 2,
  accountant: 3,
  dentist: 4,
};

export async function listUsers(): Promise<UserAccount[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, email, phone, role, status, requested_clinic_name, laboratory_id, can_create_jobs",
    )
    // The demo's visitor is nobody of the laboratory.
    .eq("view_only", false)
    .order("full_name");
  if (error) throw new Error(`Could not load users: ${error.message}`);

  return data
    .map((row) => ({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      status: row.status,
      requestedClinicName: row.requested_clinic_name,
      laboratoryId: row.laboratory_id,
      canCreateJobs: row.role === "employee" && row.can_create_jobs,
    }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
}

export async function listInvitations(now: Date = new Date()): Promise<InvitationItem[]> {
  const supabase = await createClient();
  const [invitations, clinics] = await Promise.all([
    supabase
      .from("invitations")
      .select(
        "id, full_name, email, role, clinic_id, laboratory_id, expires_at, used_at, revoked_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("clinics").select("id, name"),
  ]);
  if (invitations.error)
    throw new Error(`Could not load invitations: ${invitations.error.message}`);
  if (clinics.error) throw new Error(`Could not load clinics: ${clinics.error.message}`);

  const clinicNames = new Map(clinics.data.map((clinic) => [clinic.id, clinic.name]));

  return invitations.data.map((row) => {
    let state: InvitationState = "open";
    if (row.used_at) state = "used";
    else if (row.revoked_at) state = "revoked";
    else if (new Date(row.expires_at).getTime() <= now.getTime()) state = "expired";

    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      clinicName: row.clinic_id ? (clinicNames.get(row.clinic_id) ?? null) : null,
      laboratoryId: row.role === "dentist" ? null : row.laboratory_id,
      state,
      expiresAt: row.expires_at,
    };
  });
}

/**
 * The clinics somebody can be invited into. The administrator invites into any; an owner
 * only into a clinic the laboratory keeps ("kept": it added the clinic by hand, works
 * with it today, and the clinic does not stand on its own). The database refuses the
 * rest (`clinic_independent`, `clinic_not_connected`), so the list only saves a refusal.
 */
export async function listClinicOptions(scope: "all" | "kept" = "all"): Promise<ClinicOption[]> {
  const supabase = await createClient();
  const [clinics, dentists] = await Promise.all([
    supabase
      .from("clinics")
      .select(
        `id, name, kind, independent_since,
         connections:laboratory_clinics!laboratory_clinics_clinic_id_fkey(disconnected_at)`,
      )
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("dentists")
      .select("id, clinic_id, full_name")
      .eq("is_active", true)
      .is("profile_id", null)
      .order("full_name"),
  ]);
  if (clinics.error) throw new Error(`Could not load clinics: ${clinics.error.message}`);
  if (dentists.error) throw new Error(`Could not load dentists: ${dentists.error.message}`);

  const offered =
    scope === "all"
      ? clinics.data
      : clinics.data.filter(
          (clinic) =>
            clinic.independent_since === null &&
            clinic.connections.some((connection) => connection.disconnected_at === null),
        );

  return offered.map((clinic) => ({
    id: clinic.id,
    name: clinic.name,
    kind: toClinicKind(clinic.kind),
    unlinkedDentists: dentists.data
      .filter((dentist) => dentist.clinic_id === clinic.id)
      .map((dentist) => ({ id: dentist.id, fullName: dentist.full_name })),
  }));
}
