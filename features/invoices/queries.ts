import { patientNamesOf } from "@/features/jobs/patient-names";
import { createClient } from "@/lib/supabase/server";
import { numberPattern, type InvoiceFilters } from "./filters";
import { INVOICES_PER_PAGE, MAX_INVOICES_PER_DOWNLOAD } from "./rules";
import {
  type ClinicDebtJob,
  DEFAULT_NUMBER_FORMAT,
  type ClinicInvoice,
  type InvoiceEmailing,
  type InvoiceFileList,
  type InvoiceKind,
  type InvoiceSettings,
} from "./schemas";

// The invoices: uploaded PDFs (D27) and invoices made from jobs (Phase 12). Both readers go
// through Row Level Security: the owner sees every invoice, the accountant those whose PDF
// has arrived, nobody else any. A dentist reads a clinic's invoices through a function.

export interface InvoiceRow {
  id: string;
  number: string;
  /** An invoice, or a record of a cash sale (never on the accountant's list). */
  kind: InvoiceKind;
  clinicId: string;
  clinicName: string;
  issueDate: string;
  dueDate: string | null;
  /** Only where the reader's list shows it as it loads (the accountant's). */
  amount: string | null;
  note: string | null;
  fileName: string;
  sizeBytes: number;
  /** Made here from jobs, or an uploaded PDF. */
  source: "created" | "uploaded";
  /** Made, with its number, but its PDF has not arrived: only the owner sees such a row. */
  pending: boolean;
  voidedAt: string | null;
  voidReason: string | null;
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
  "id, clinic_id, number, kind, clinic_name, issue_date, due_date, note, original_name, size_bytes, source, status, voided_at, void_reason" as const;

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * The filters of the list as conditions of a query. The owner also sees an invoice that
 * was made and still waits for its PDF; "overdue" is the owner's filter alone.
 */
async function matching(supabase: Client, filters: InvoiceFilters, reader: "owner" | "accountant") {
  let overdue: string[] | null = null;
  if (reader === "owner" && filters.overdue) {
    const answer = await supabase.rpc("overdue_invoices");
    if (answer.error) throw new Error("Could not read the overdue invoices");
    overdue = answer.data;
  }
  return <Query extends { eq: unknown }>(start: Query): Query => {
    // The builder's own type is recursive; the calls below exist on every step of it.
    let query = start as unknown as ReturnType<ReturnType<Client["from"]>["select"]>;
    query =
      reader === "owner"
        ? query.or("status.eq.ready,source.eq.created")
        : query.eq("status", "ready");
    if (filters.number !== "") query = query.ilike("number", numberPattern(filters.number));
    if (filters.clinicId) query = query.eq("clinic_id", filters.clinicId);
    if (filters.from) query = query.gte("issue_date", filters.from);
    if (filters.to) query = query.lte("issue_date", filters.to);
    if (overdue) query = query.in("id", overdue.length > 0 ? overdue : [NO_INVOICE]);
    return query as unknown as Query;
  };
}

/** An id no invoice has: "in this empty list" as a condition that matches nothing. */
const NO_INVOICE = "00000000-0000-0000-0000-000000000000";

/**
 * One page of the list, newest first. `withAmounts` is the accountant's list; the owner's
 * amounts are read only when asked for (BUILD_PHASES 3.4).
 */
export async function listInvoices(
  filters: InvoiceFilters,
  options: { reader: "owner" | "accountant" },
): Promise<InvoiceList> {
  const supabase = await createClient();
  const where = await matching(supabase, filters, options.reader);
  const query = where(supabase.from("invoices").select(COLUMNS, { count: "exact" }));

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
  if (options.reader === "accountant" && data && data.length > 0) {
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
      kind: row.kind === "cash" ? "cash" : "r1",
      clinicId: row.clinic_id,
      clinicName: row.clinic_name,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      amount: amounts.get(row.id) ?? null,
      note: row.note,
      fileName: row.original_name,
      sizeBytes: row.size_bytes,
      source: row.source === "created" ? "created" : "uploaded",
      pending: row.status !== "ready",
      voidedAt: row.voided_at,
      voidReason: row.void_reason,
    })),
  };
}

/**
 * Every listed invoice that matches the filters, for a download of the whole list (the
 * accountant's month): the data of each and the name of its file, oldest first.
 */
export async function listInvoiceFiles(
  filters: InvoiceFilters,
  reader: "owner" | "accountant",
): Promise<InvoiceFileList> {
  const supabase = await createClient();
  const where = await matching(supabase, filters, reader);
  const { data, error } = await where(
    supabase
      .from("invoices")
      .select(
        "id, number, clinic_name, customer_oib, issue_date, delivery_date, due_date, amount, note, source, status, voided_at, original_name",
      ),
  )
    .eq("status", "ready")
    // The download is the accountant's month: invoices, never a record of cash.
    .eq("kind", "r1")
    .order("issue_date")
    .order("created_at")
    .order("id")
    .limit(MAX_INVOICES_PER_DOWNLOAD + 1);
  if (error) throw new Error("Could not read the invoices of the list");

  return {
    tooMany: data.length > MAX_INVOICES_PER_DOWNLOAD,
    invoices: data.slice(0, MAX_INVOICES_PER_DOWNLOAD).map((row) => ({
      id: row.id,
      number: row.number,
      clinicName: row.clinic_name,
      customerOib: row.customer_oib,
      issueDate: row.issue_date,
      deliveryDate: row.delivery_date,
      dueDate: row.due_date,
      amount: String(row.amount),
      note: row.note,
      source: row.source === "created" ? "created" : "uploaded",
      voided: row.voided_at !== null,
      fileName: row.original_name,
    })),
  };
}

/** The laboratory as an invoice names it (the owner's settings). */
export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoice_settings")
    .select(
      "issuer_name, issuer_address, issuer_oib, issuer_iban, issuer_contact, footer_note, payment_days, number_format",
    )
    .maybeSingle();
  if (error) throw new Error("Could not read the details for invoices");
  return {
    name: data?.issuer_name ?? "",
    address: data?.issuer_address ?? "",
    oib: data?.issuer_oib ?? "",
    iban: data?.issuer_iban ?? "",
    contact: data?.issuer_contact ?? "",
    footer: data?.footer_note ?? "",
    paymentDays: data?.payment_days ?? null,
    numberFormat: data?.number_format ?? DEFAULT_NUMBER_FORMAT,
    ready: Boolean(data?.issuer_name && data.issuer_address && data.issuer_oib),
  };
}

/** How many invoices are past their day of payment and not paid (the owner's warning). */
export async function countOverdueInvoices(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("overdue_invoices");
  if (error) throw new Error("Could not read the overdue invoices");
  return data.length;
}

/**
 * What the signed-in dentist's clinic may see: its records of cash always, its invoices
 * while the laboratory that issued them shows them to it (the database decides, for each
 * laboratory the clinic works with by itself). Null when there is nothing to show and no
 * laboratory shows its invoices: the page then has no such section.
 */
export async function listClinicInvoices(): Promise<ClinicInvoice[] | null> {
  const supabase = await createClient();
  const [connections, invoices] = await Promise.all([
    // A dentist reads the connections of the own clinic and no other.
    supabase.from("laboratory_clinics").select("shares_invoices"),
    supabase.rpc("clinic_invoices"),
  ]);
  if (connections.error) throw new Error("Could not read the laboratories of the clinic");
  if (invoices.error) throw new Error("Could not read the invoices of the clinic");
  const shown = connections.data.some((connection) => connection.shares_invoices);
  if (!shown && invoices.data.length === 0) return null;

  return invoices.data.map((row) => ({
    id: row.invoice_id,
    number: row.number,
    laboratoryName: row.laboratory_name,
    kind: row.kind === "cash" ? "cash" : "r1",
    issueDate: row.issue_date,
    dueDate: row.due_date,
    amount: String(row.amount),
    voided: row.voided,
    orderNumber: row.order_number ?? null,
    canOrder: row.can_order === true,
    payment:
      row.paid === null || row.outstanding === null
        ? null
        : {
            paid: String(row.paid),
            outstanding: String(row.outstanding),
            status:
              row.payment_status === "paid" || row.payment_status === "partial"
                ? row.payment_status
                : "unpaid",
            overdue: row.overdue === true,
          },
  }));
}

/**
 * What the signed-in dentist's clinic owes, job by job (the owner's words of 2026-12-29:
 * the clinic sees what it owes in total and per job). Nothing of how or when was paid.
 */
export async function listClinicDebt(): Promise<ClinicDebtJob[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clinic_debt");
  if (error) throw new Error("Could not read what the clinic owes");
  // The clinic's own patients: what each job is called.
  const patients = await patientNamesOf(data.map((row) => row.job_id));
  return data.map((row) => ({
    jobId: row.job_id,
    number: row.job_number,
    patientName: patients.get(row.job_id) ?? null,
    laboratoryName: row.laboratory_name,
    workTypeName: row.work_type_name,
    price: String(row.price),
    paid: String(row.paid),
    outstanding: String(row.outstanding),
    dueDate: row.due_date,
    overdue: row.overdue,
  }));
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

/**
 * What the owner's list needs to offer "Pošalji e-poštom": the addresses the owner saved,
 * and for each of these invoices where it went last and how often before. The owner's
 * alone: the database refuses everybody else.
 */
export async function getInvoiceEmailing(invoiceIds: string[]): Promise<InvoiceEmailing> {
  const supabase = await createClient();
  const [addresses, history] = await Promise.all([
    supabase.from("invoice_email_addresses").select("id, email").order("email"),
    invoiceIds.length > 0
      ? supabase.rpc("invoice_email_history", { p_invoice_ids: invoiceIds })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (addresses.error) throw new Error("Could not read the saved addresses");
  if (history.error) throw new Error("Could not read where the invoices were sent");

  // Newest first, as the function gives them: the first row of an invoice is its last
  // sending, every further one an earlier one.
  const sent: InvoiceEmailing["sent"] = {};
  for (const row of history.data ?? []) {
    const known = sent[row.invoice_id];
    if (known) known.earlier += 1;
    else sent[row.invoice_id] = { recipient: row.recipient, sentAt: row.sent_at, earlier: 0 };
  }
  return { addresses: addresses.data ?? [], sent };
}
