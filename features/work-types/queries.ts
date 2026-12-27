import "server-only";

import { createClient } from "@/lib/supabase/server";

export interface WorkType {
  id: string;
  name: string;
  isActive: boolean;
}

/** By name, the Croatian way (č after c, not after z). Runs on the server only. */
export function byName<Item extends { name: string }>(a: Item, b: Item): number {
  return a.name.localeCompare(b.name, "hr", { sensitivity: "base" });
}

/** Every work type, active ones first. The owner's list; others see it through a job. */
export async function listWorkTypes(): Promise<WorkType[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("work_types").select("id, name, is_active");
  if (error) throw new Error(`Could not load work types: ${error.message}`);

  return data
    .map((row) => ({ id: row.id, name: row.name, isActive: row.is_active }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || byName(a, b));
}
