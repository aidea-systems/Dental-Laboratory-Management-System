import "server-only";
import { jobNamed } from "@/features/jobs/labels";
import { patientNamesByNumber, patientNamesOf } from "@/features/jobs/patient-names";
import { todayInZagreb } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { partKey } from "./money";
import {
  isPaymentStatus,
  type ClinicFinanceData,
  type FinanceOverviewData,
  type JobFinanceData,
  type PriceListData,
} from "./schemas";

// Everything here is the owner's alone: the database functions refuse everybody else, and
// the tables have a policy for the owner only (BUILD_PHASES 4.8). None of it is read while
// a page is rendered: an action asks for it when the owner opens a closed section
// (BUILD_PHASES 3.4).

/** The financial section of a job: its price, what was paid, and its external costs. */
export async function getJobFinance(jobId: string): Promise<JobFinanceData | null> {
  const supabase = await createClient();
  const [finance, payments, costs, invoices, statement, lines] = await Promise.all([
    supabase.rpc("job_finance", { p_job_id: jobId }),
    supabase.rpc("job_payments", { p_job_id: jobId }),
    supabase
      .from("external_costs")
      .select("id, description, amount, cost_date, cancel_reason, created_at")
      .eq("job_id", jobId)
      .order("cost_date")
      .order("created_at"),
    supabase.rpc("job_invoices", { p_job_id: jobId }),
    // The obračun the job is on now, if it is on one.
    supabase
      .from("statement_jobs")
      .select("statements(number)")
      .eq("job_id", jobId)
      .is("removed_at", null)
      .maybeSingle(),
    supabase.rpc("job_price_lines", { p_job_id: jobId }),
  ]);
  if (
    finance.error ||
    payments.error ||
    costs.error ||
    invoices.error ||
    statement.error ||
    lines.error
  ) {
    throw new Error("Could not read the finances of the job");
  }
  const row = finance.data[0];
  if (!row) return null;

  return {
    clinicId: row.clinic_id,
    price: row.price,
    priceSource: row.price_source,
    listPrice: row.list_price,
    dueDate: row.due_date,
    paid: row.paid,
    outstanding: row.outstanding,
    status: isPaymentStatus(row.payment_status) ? row.payment_status : null,
    overdue: row.overdue,
    payments: payments.data.map((payment) => ({
      paymentId: payment.payment_id,
      paidOn: payment.paid_on,
      method: payment.method,
      amount: payment.amount,
      reversed: payment.reversed,
    })),
    costs: costs.data.map((cost) => ({
      id: cost.id,
      description: cost.description,
      amount: cost.amount,
      costDate: cost.cost_date,
      cancelReason: cost.cancel_reason,
    })),
    invoices: invoices.data.map((invoice) => ({
      id: invoice.invoice_id,
      number: invoice.number,
      issueDate: invoice.issue_date,
      ready: invoice.ready,
      voided: invoice.voided,
    })),
    statementNumber: statement.data?.statements?.number ?? null,
    lines: lines.data.map((line) => ({
      workTypeId: line.work_type_id,
      name: line.name,
      quantity: line.quantity,
      amount: line.amount,
      listAmount: line.list_amount,
    })),
  };
}

/** SRS 18.6: the financial profile of a clinic. Only that clinic, and no cost or margin. */
export async function getClinicFinance(clinicId: string): Promise<ClinicFinanceData | null> {
  const supabase = await createClient();
  const [summary, jobs, payments] = await Promise.all([
    supabase.rpc("clinic_finance", { p_clinic_id: clinicId }),
    supabase.rpc("clinic_open_jobs", { p_clinic_id: clinicId }),
    supabase.rpc("clinic_payments", { p_clinic_id: clinicId }),
  ]);
  if (summary.error || jobs.error || payments.error) {
    throw new Error("Could not read the finances of the clinic");
  }
  const row = summary.data[0];
  if (!row) return null;
  // A job is called by its patient: the names of the open jobs, and of the jobs the
  // payments name by number.
  const [patients, byNumber] = await Promise.all([
    patientNamesOf(jobs.data.map((job) => job.job_id)),
    patientNamesByNumber(payments.data.flatMap((payment) => payment.job_numbers ?? [])),
  ]);

  return {
    jobsValue: row.jobs_value,
    invoiced: row.invoiced,
    paid: row.paid,
    outstanding: row.outstanding,
    overdue: row.overdue,
    credit: row.credit,
    unpaidJobs: row.unpaid_jobs,
    unpricedJobs: row.unpriced_jobs,
    openJobs: jobs.data.map((job) => ({
      key: partKey(job.job_id, job.work_type_id),
      jobId: job.job_id,
      workTypeId: job.work_type_id ?? null,
      number: job.job_number,
      patientName: patients.get(job.job_id) ?? null,
      workTypeName: job.work_type_name,
      receivedDate: job.received_date,
      isClosed: job.is_closed,
      price: job.price,
      paid: job.paid,
      outstanding: job.outstanding,
      dueDate: job.due_date,
      overdue: job.overdue,
    })),
    payments: payments.data.map((payment) => ({
      paymentId: payment.payment_id,
      paidOn: payment.paid_on,
      method: payment.method,
      amount: payment.amount,
      unallocated: payment.unallocated,
      invoiceNumber: payment.invoice_number,
      invoicePending: payment.invoice_pending,
      note: payment.note,
      reversed: payment.reversed,
      reversedOn: payment.reversed_on,
      reversalReason: payment.reversal_reason,
      // Each job by its patient's name with the number beside, or by the number alone.
      jobNumbers: (payment.job_numbers ?? []).map((number) =>
        jobNamed({ number, patientName: byNumber.get(number) }),
      ),
    })),
    today: todayInZagreb(),
  };
}

/**
 * The price list of a clinic (SRS 18.2): every work type in use, and one that is no longer
 * in use while it still has a price.
 */
export async function getPriceList(clinicId: string): Promise<PriceListData> {
  const supabase = await createClient();
  const [workTypes, prices] = await Promise.all([
    supabase.from("work_types").select("id, name, is_active").order("name"),
    supabase.from("clinic_prices").select("work_type_id, price").eq("clinic_id", clinicId),
  ]);
  if (workTypes.error || prices.error) throw new Error("Could not read the price list");

  const priceOf = new Map(prices.data.map((row) => [row.work_type_id, row.price]));
  return {
    rows: workTypes.data
      .map((workType) => ({
        workTypeId: workType.id,
        name: workType.name,
        isActive: workType.is_active,
        price: priceOf.get(workType.id) ?? null,
      }))
      .filter((row) => row.isActive || row.price !== null),
  };
}

/** SRS 16.2: the figures of the laboratory, and what waits for the owner. */
export async function getFinanceOverview(): Promise<FinanceOverviewData> {
  const supabase = await createClient();
  const [totals, clinics, cash, unpriced] = await Promise.all([
    supabase.rpc("finance_overview"),
    supabase.rpc("finance_clinics"),
    supabase.rpc("cash_without_invoice"),
    supabase.rpc("jobs_without_price"),
  ]);
  const row = totals.data?.[0];
  if (totals.error || clinics.error || cash.error || unpriced.error || !row) {
    throw new Error("Could not read the financial overview");
  }
  const [patients, byNumber] = await Promise.all([
    patientNamesOf(unpriced.data.map((job) => job.job_id)),
    patientNamesByNumber(cash.data.flatMap((payment) => payment.job_numbers ?? [])),
  ]);

  return {
    outstanding: row.outstanding,
    overdue: row.overdue,
    credit: row.credit,
    unpaidJobs: row.unpaid_jobs,
    clinics: clinics.data.map((clinic) => ({
      clinicId: clinic.clinic_id,
      clinicName: clinic.clinic_name,
      outstanding: clinic.outstanding,
      overdue: clinic.overdue,
      credit: clinic.credit,
      unpaidJobs: clinic.unpaid_jobs,
    })),
    cash: cash.data.map((payment) => ({
      paymentId: payment.payment_id,
      clinicId: payment.clinic_id,
      clinicName: payment.clinic_name,
      paidOn: payment.paid_on,
      amount: payment.amount,
      jobNumbers: (payment.job_numbers ?? []).map((number) =>
        jobNamed({ number, patientName: byNumber.get(number) }),
      ),
    })),
    unpriced: unpriced.data.map((job) => ({
      jobId: job.job_id,
      number: job.job_number,
      patientName: patients.get(job.job_id) ?? null,
      clinicName: job.clinic_name,
      workTypeName: job.work_type_name,
    })),
  };
}
