import "server-only";

import type { AccountStatus } from "@/lib/auth/routes";
import { toLaboratoryTier, type LaboratoryTier } from "@/lib/auth/tiers";
import { createClient } from "@/lib/supabase/server";

// The laboratories, for the system administrator: what an account needs to know about
// one (its name, who owns it, how many people and clinics it has). Nothing of its work:
// the database gives the administrator none of that. Everybody else gets, from the same
// queries, the own laboratory or nothing.

export interface LaboratoryOption {
  id: string;
  name: string;
}

export interface LaboratoryItem extends LaboratoryOption {
  /** Free: a partner laboratory, which the administrator can unlock. */
  tier: LaboratoryTier;
  createdAt: string;
  owners: { id: string; fullName: string; status: AccountStatus }[];
  /** The people whose invitation to become an owner is still open. */
  invitedOwners: string[];
  peopleCount: number;
  clinicCount: number;
}

export async function listLaboratoryOptions(): Promise<LaboratoryOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("laboratories").select("id, name").order("name");
  if (error) throw new Error("Could not read the laboratories");
  return data;
}

/**
 * For each clinic, the names of the laboratories it works with today. The administrator
 * reads every connection; an owner would get the own laboratory's, a dentist the own
 * clinic's.
 */
export async function listClinicLaboratories(): Promise<Record<string, string[]>> {
  const supabase = await createClient();
  const [laboratories, connections] = await Promise.all([
    supabase.from("laboratories").select("id, name").order("name"),
    supabase
      .from("laboratory_clinics")
      .select("laboratory_id, clinic_id")
      .is("disconnected_at", null),
  ]);
  if (laboratories.error || connections.error) {
    throw new Error("Could not read the laboratories of the clinics");
  }

  const result: Record<string, string[]> = {};
  for (const laboratory of laboratories.data) {
    for (const connection of connections.data) {
      if (connection.laboratory_id !== laboratory.id) continue;
      (result[connection.clinic_id] ??= []).push(laboratory.name);
    }
  }
  return result;
}

export async function listLaboratories(now: Date = new Date()): Promise<LaboratoryItem[]> {
  const supabase = await createClient();
  const [laboratories, people, invitations, clinics] = await Promise.all([
    supabase.from("laboratories").select("id, name, tier, created_at").order("name"),
    supabase
      .from("profiles")
      .select("id, full_name, role, status, laboratory_id")
      .not("laboratory_id", "is", null)
      // The demo's visitor is nobody of the laboratory.
      .eq("view_only", false)
      .order("full_name"),
    supabase
      .from("invitations")
      .select("full_name, laboratory_id, expires_at")
      .eq("role", "owner")
      .is("used_at", null)
      .is("revoked_at", null)
      .order("created_at"),
    supabase.from("laboratory_clinics").select("laboratory_id").is("disconnected_at", null),
  ]);
  if (laboratories.error || people.error || invitations.error || clinics.error) {
    throw new Error("Could not read the laboratories");
  }

  return laboratories.data.map((laboratory) => {
    const own = people.data.filter((person) => person.laboratory_id === laboratory.id);
    return {
      id: laboratory.id,
      name: laboratory.name,
      tier: toLaboratoryTier(laboratory.tier) ?? "full",
      createdAt: laboratory.created_at,
      owners: own
        .filter((person) => person.role === "owner")
        .map((person) => ({ id: person.id, fullName: person.full_name, status: person.status })),
      invitedOwners: invitations.data
        .filter(
          (invitation) =>
            invitation.laboratory_id === laboratory.id &&
            new Date(invitation.expires_at).getTime() > now.getTime(),
        )
        .map((invitation) => invitation.full_name),
      peopleCount: own.length,
      clinicCount: clinics.data.filter((row) => row.laboratory_id === laboratory.id).length,
    };
  });
}
