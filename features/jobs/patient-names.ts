import "server-only";

import { createClient } from "@/lib/supabase/server";

// A job is known by its patient (the owner, 2027-01-01). A list that holds jobs by id or
// by number asks here for the names, and shows the number where there is none: a partner
// laboratory's job without a patient, a patient whose data was deleted, a job the asker
// may not know the patient of.
//
// The database decides whose names come back (`job_patient_names`): the owner's for the
// laboratory's jobs, a dentist's for the own clinic's, an employee's for the jobs in
// production and for those the employee completed a stage of. The name is never stored
// anywhere else: a notification and a history entry keep the job's number.

/**
 * The patient's name of each job, by the job's id. A job without a name is not in the
 * map. A read that fails gives an empty map: the list is still right with the numbers.
 */
export async function patientNamesOf(jobIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(jobIds)];
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_patient_names", { p_job_ids: ids });
  if (error) return new Map();
  return new Map(data.map((row) => [row.job_id, row.patient_name]));
}

/**
 * The same by the job's number, for the few lists that name their jobs by number alone.
 * Only for a laboratory's person: a number is a laboratory's, and a clinic can work with
 * several.
 */
export async function patientNamesByNumber(
  numbers: readonly string[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(numbers)];
  if (wanted.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_patient_names", { p_job_numbers: wanted });
  if (error) return new Map();
  return new Map(data.map((row) => [row.job_number, row.patient_name]));
}
