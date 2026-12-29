import "server-only";

import { createClient } from "@/lib/supabase/server";

export interface ClinicSummary {
  id: string;
  name: string;
  address: string | null;
  isActive: boolean;
  dentistCount: number;
}

export interface DentistRecord {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  hasAccount: boolean;
}

export interface ClinicDetail {
  id: string;
  name: string;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  /** Whether the clinic's dentists see the invoices issued to it (Phase 12). */
  sharesInvoices: boolean;
  dentists: DentistRecord[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/**
 * Every query here runs as the signed-in user. What comes back is decided by Row Level
 * Security: the owner gets everything, a dentist their own clinic, everyone else nothing.
 */
export async function listClinics(): Promise<ClinicSummary[]> {
  const supabase = await createClient();
  const [clinics, dentists] = await Promise.all([
    supabase.from("clinics").select("id, name, address, is_active").order("name"),
    supabase.from("dentists").select("clinic_id").eq("is_active", true),
  ]);
  if (clinics.error) throw new Error(`Could not load clinics: ${clinics.error.message}`);
  if (dentists.error) throw new Error(`Could not load dentists: ${dentists.error.message}`);

  const counts = new Map<string, number>();
  for (const dentist of dentists.data) {
    counts.set(dentist.clinic_id, (counts.get(dentist.clinic_id) ?? 0) + 1);
  }

  return clinics.data.map((clinic) => ({
    id: clinic.id,
    name: clinic.name,
    address: clinic.address,
    isActive: clinic.is_active,
    dentistCount: counts.get(clinic.id) ?? 0,
  }));
}

async function dentistsOf(clinicId: string): Promise<DentistRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dentists")
    .select("id, full_name, email, phone, is_active, profile_id")
    .eq("clinic_id", clinicId)
    .order("full_name");
  if (error) throw new Error(`Could not load dentists: ${error.message}`);

  return data.map((dentist) => ({
    id: dentist.id,
    fullName: dentist.full_name,
    email: dentist.email,
    phone: dentist.phone,
    isActive: dentist.is_active,
    hasAccount: dentist.profile_id !== null,
  }));
}

export async function getClinic(id: string): Promise<ClinicDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .select("id, name, address, oib, email, phone, is_active, shares_invoices")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the clinic: ${error.message}`);
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    address: data.address,
    oib: data.oib,
    email: data.email,
    phone: data.phone,
    isActive: data.is_active,
    sharesInvoices: data.shares_invoices,
    dentists: await dentistsOf(data.id),
  };
}

/** The signed-in dentist's own clinic: the only clinic row they can read. */
export async function getOwnClinic(): Promise<ClinicDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .select("id, name, address, oib, email, phone, is_active, shares_invoices")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load the clinic: ${error.message}`);
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    address: data.address,
    oib: data.oib,
    email: data.email,
    phone: data.phone,
    isActive: data.is_active,
    sharesInvoices: data.shares_invoices,
    dentists: await dentistsOf(data.id),
  };
}
