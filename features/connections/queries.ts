import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { MyLaboratory } from "./schemas";

/**
 * The code of whoever asks: an owner's is the laboratory's, a doctor's the clinic's. Null
 * for somebody who has none (a doctor without a clinic), so that a page can ask beside
 * its role check and decide afterwards what to show.
 */
export async function getMyCode(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_connection_code");
  if (error) {
    if (error.code === "42501") return null;
    throw new Error("Could not read the connection code");
  }
  return data;
}

/**
 * The laboratories of the signed-in doctor's clinic: those it works with first, then
 * those it parted with (their jobs stay readable). A doctor reads the connections of the
 * own clinic and no other, so nothing here says which clinic.
 */
export async function listMyLaboratories(): Promise<MyLaboratory[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("laboratory_clinics")
    .select(
      "id, disconnected_at, laboratory:laboratories!laboratory_clinics_laboratory_id_fkey(id, name)",
    );
  if (error) throw new Error("Could not read the laboratories of the clinic");
  return data
    .map((row) => ({
      connectionId: row.id,
      laboratoryId: row.laboratory.id,
      name: row.laboratory.name,
      current: row.disconnected_at === null,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name, "hr"));
}
