import "server-only";

import { createClient } from "@/lib/supabase/server";
import { toClinicKind, type ClinicKind } from "./kind";

export interface ClinicSummary {
  id: string;
  name: string;
  kind: ClinicKind;
  address: string | null;
  isActive: boolean;
  dentistCount: number;
  /** The laboratory of whoever reads works with it today; false once they parted. */
  connected: boolean;
}

/** The connection of a clinic with the laboratory of whoever reads. */
export interface ClinicConnection {
  id: string;
  /** False once the two parted: what there is stays, nothing new begins. */
  current: boolean;
  /** Whether this laboratory shows the clinic its invoices (a switch of the pair). */
  sharesInvoices: boolean;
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
  /** A dental practice, or a partner laboratory. */
  kind: ClinicKind;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  /**
   * The clinic stands on its own: it connected by code, or the administrator added it.
   * No laboratory adds, invites or deactivates its people then. Otherwise the
   * laboratory that added it by hand keeps it.
   */
  standsAlone: boolean;
  /** Somebody of the clinic has a login: its details are the clinic's own to change. */
  hasAccount: boolean;
  /**
   * For the owner: the connection with the owner's laboratory (the only one the
   * database gives). A dentist reads every connection of the clinic, so for a dentist
   * this is not asked: `listMyLaboratories` is.
   */
  connection: ClinicConnection | null;
  /**
   * For a dentist: how many laboratories the clinic works with or did. With more than
   * one, a job, an obračun and an invoice say whose they are: each laboratory numbers
   * its own by itself, so two of a clinic's jobs can carry the same number.
   */
  laboratoryCount: number;
  dentists: DentistRecord[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/**
 * Every query here runs as the signed-in user. What comes back is decided by Row Level
 * Security: the owner gets the clinics the laboratory works with or did, a dentist their
 * own clinic, everyone else nothing.
 */
export async function listClinics(): Promise<ClinicSummary[]> {
  const supabase = await createClient();
  const [clinics, dentists] = await Promise.all([
    supabase
      .from("clinics")
      .select(
        `id, name, kind, address, is_active,
         connections:laboratory_clinics!laboratory_clinics_clinic_id_fkey(disconnected_at)`,
      )
      .order("name"),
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
    kind: toClinicKind(clinic.kind),
    address: clinic.address,
    isActive: clinic.is_active,
    dentistCount: counts.get(clinic.id) ?? 0,
    connected: clinic.connections.some((connection) => connection.disconnected_at === null),
  }));
}

/**
 * A clinic with its dentists by name, in one request. Row Level Security decides about
 * the dentists as it does about the clinic: a dentist gets those of the own clinic.
 */
const CLINIC_WITH_DENTISTS = `id, name, kind, address, oib, email, phone, is_active, independent_since,
  dentists:dentists!dentists_clinic_id_fkey(id, full_name, email, phone, is_active, profile_id),
  connections:laboratory_clinics!laboratory_clinics_clinic_id_fkey(id, disconnected_at, shares_invoices)`;

interface ClinicRow {
  id: string;
  name: string;
  kind: string;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  independent_since: string | null;
  connections: { id: string; disconnected_at: string | null; shares_invoices: boolean }[];
  dentists: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    is_active: boolean;
    profile_id: string | null;
  }[];
}

function toClinicDetail(data: ClinicRow): ClinicDetail {
  // One row per pair, so the owner gets one at most; the current one first all the same.
  const connection =
    data.connections.find((row) => row.disconnected_at === null) ?? data.connections[0] ?? null;
  return {
    id: data.id,
    name: data.name,
    kind: toClinicKind(data.kind),
    address: data.address,
    oib: data.oib,
    email: data.email,
    phone: data.phone,
    isActive: data.is_active,
    standsAlone: data.independent_since !== null,
    hasAccount: data.dentists.some((dentist) => dentist.profile_id !== null),
    connection: connection
      ? {
          id: connection.id,
          current: connection.disconnected_at === null,
          sharesInvoices: connection.shares_invoices,
        }
      : null,
    laboratoryCount: data.connections.length,
    dentists: data.dentists.map((dentist) => ({
      id: dentist.id,
      fullName: dentist.full_name,
      email: dentist.email,
      phone: dentist.phone,
      isActive: dentist.is_active,
      hasAccount: dentist.profile_id !== null,
    })),
  };
}

export async function getClinic(id: string): Promise<ClinicDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .select(CLINIC_WITH_DENTISTS)
    .eq("id", id)
    .order("full_name", { referencedTable: "dentists" })
    .maybeSingle();
  if (error) throw new Error(`Could not load the clinic: ${error.message}`);
  return data ? toClinicDetail(data) : null;
}

/** The signed-in dentist's own clinic: the only clinic row they can read. */
export async function getOwnClinic(): Promise<ClinicDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .select(CLINIC_WITH_DENTISTS)
    .order("full_name", { referencedTable: "dentists" })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load the clinic: ${error.message}`);
  return data ? toClinicDetail(data) : null;
}
