import { createClient } from "@/lib/supabase/server";
import { numberPattern, type InvoiceFilters } from "./filters";
import { INVOICES_PER_PAGE } from "./rules";

// The uploaded invoices (D27). Both readers go through Row Level Security: the owner sees
// every invoice, the accountant those whose PDF has arrived, nobody else any.

export interface InvoiceRow {
  id: string;
  number: string;
  clinicName: string;
  issueDate: string;
  dueDate: string | null;
  /** Only where the reader's list shows it as it loads (the accountant's). */
  amount: string | null;
  note: string | null;
  fileName: string;
  sizeBytes: number;
}

export interface InvoiceList {
  invoices: InvoiceRow[];
  total: number;
}

export interface InvoiceClinic {
  id: string;
  name: string;
}

const COLUMNS =
  "id, number, clinic_name, issue_date, due_date, note, original_name, size_bytes" as const;

/**
 * One page of the list, newest first. `withAmounts` is the accountant's list; the owner's
 * amounts are read only when asked for (BUILD_PHASES 3.4).
 */
export async function listInvoices(
  filters: InvoiceFilters,
  options: { withAmounts: boolean },
): Promise<InvoiceList> {
  const supabase = await createClient();
  let query = supabase.from("invoices").select(COLUMNS, { count: "exact" }).eq("status", "ready");
  if (filters.number !== "") query = query.ilike("number", numberPattern(filters.number));
  if (filters.clinicId) query = query.eq("clinic_id", filters.clinicId);
  if (filters.from) query = query.gte("issue_date", filters.from);
  if (filters.to) query = query.lte("issue_date", filters.to);

  const start = (filters.page - 1) * INVOICES_PER_PAGE;
  const { data, error, count } = await query
    .order("issue_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + INVOICES_PER_PAGE - 1);
  // A page past the end is an empty page, not an error.
  if (error && error.code !== "PGRST103") {
    throw new Error(`Could not load invoices: ${error.message}`);
  }

  // The amounts are a read of their own, made only for the list that shows them.
  const amounts = new Map<string, string>();
  if (options.withAmounts && data && data.length > 0) {
    const read = await supabase
      .from("invoices")
      .select("id, amount")
      .in(
        "id",
        data.map((row) => row.id),
      );
    if (read.error) throw new Error(`Could not load the amounts: ${read.error.message}`);
    for (const row of read.data) amounts.set(row.id, String(row.amount));
  }

  return {
    total: count ?? 0,
    invoices: (data ?? []).map((row) => ({
      id: row.id,
      number: row.number,
      clinicName: row.clinic_name,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      amount: amounts.get(row.id) ?? null,
      note: row.note,
      fileName: row.original_name,
      sizeBytes: row.size_bytes,
    })),
  };
}

/** The clinics that have an invoice, for the filter: the names as the invoices carry them. */
export async function listInvoiceClinics(): Promise<InvoiceClinic[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("invoice_clinics");
  if (error) throw new Error(`Could not load the clinics of invoices: ${error.message}`);
  return data
    .map((row) => ({ id: row.clinic_id, name: row.clinic_name }))
    .sort((a, b) => a.name.localeCompare(b.name, "hr"));
}
