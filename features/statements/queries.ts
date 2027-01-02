import { cache } from "react";
import { toClinicKind } from "@/features/clinics/kind";
import { partKey } from "@/features/finance/money";
import { createClient } from "@/lib/supabase/server";
import { inProduction, type ClinicStatement, type StatementRow } from "./schemas";

/** `open`: the ones with a job still to invoice or to be paid; `all`: every one. */
export type StatementScope = "open" | "all";

/** The word in the address for "all": `?obracuni=svi`. */
export const ALL_STATEMENTS_WORD = "svi";

export function parseStatementScope(value: string | string[] | undefined): StatementScope {
  const word = Array.isArray(value) ? value[0] : value;
  return word === ALL_STATEMENTS_WORD ? "all" : "open";
}

/**
 * The owner's list of obračuni, of one clinic when the list of invoices is narrowed to
 * one. No amount: the figures come when a row is opened.
 */
export async function listStatements(
  scope: StatementScope,
  clinicId: string | null,
): Promise<StatementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("owner_statements", {
    p_scope: scope,
    p_clinic_id: clinicId ?? undefined,
  });
  if (error) throw new Error("Could not read the statements");
  return data.map((row) => ({
    id: row.statement_id,
    number: row.number,
    createdOn: row.created_on,
    clinicId: row.clinic_id,
    clinicName: row.clinic_name,
    clinicKind: toClinicKind(row.clinic_kind),
    dentistName: row.dentist_name,
    patient: row.patient_name || null,
    cancelled: row.cancelled,
    jobCount: row.job_count,
    openCount: row.open_count,
    payableCount: row.payable_count,
    invoiceableCount: row.invoiceable_count,
  }));
}

/**
 * The obračuni of the dentist's own clinic, each with its jobs. The database takes the
 * clinic from the account. Wrapped in `cache`: the page starts the read beside its role
 * check and the part that shows it gets the same read.
 */
export const listClinicStatements = cache(async (): Promise<ClinicStatement[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clinic_statements");
  if (error) throw new Error("Could not read the statements of the clinic");

  const statements = new Map<string, ClinicStatement>();
  for (const row of data) {
    const statement = statements.get(row.statement_id) ?? {
      id: row.statement_id,
      number: row.number,
      laboratoryName: row.laboratory_name,
      createdOn: row.created_on,
      dentistName: row.dentist_name,
      patient: row.patient_name || null,
      jobs: [],
    };
    statement.jobs.push({
      key: partKey(row.job_id, row.work_type_id),
      id: row.job_id,
      number: row.job_number,
      workType: row.work_type,
      inProduction: inProduction(row.job_status),
      price: row.price ?? null,
      paid: row.paid ?? 0,
      invoiced: row.invoiced,
      invoiceNumber: row.invoice_number || null,
      orderNumbers: row.order_numbers || null,
    });
    statements.set(row.statement_id, statement);
  }
  return [...statements.values()];
});
