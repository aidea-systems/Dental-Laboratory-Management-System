"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { numericParam } from "@/lib/supabase/numeric";
import { createClient } from "@/lib/supabase/server";
import { optionalNumberField, text } from "@/lib/validation/fields";
import {
  errorState,
  fieldErrorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { toCents } from "./money";
import { getClinicFinance, getFinanceOverview, getJobFinance, getPriceList } from "./queries";
import {
  allocatedCents,
  externalCostSchema,
  invoiceNumberSchema,
  jobPriceSchema,
  paymentSchema,
  PRICE_LINE_PREFIX,
  readAllocations,
  reasonSchema,
  type AllocationRow,
  type ClinicFinanceData,
  type FinanceOverviewData,
  type JobFinanceData,
  type PriceListData,
} from "./schemas";

// Prices, payments and balances (BUILD_PHASES Phase 11). Everything here is the owner's.
//
// The four actions that begin with "open" are how a financial figure reaches the screen:
// a section is closed when its page loads, and its button calls one of them
// (BUILD_PHASES 3.4). The database functions check the owner again and decide what may be
// recorded; what a job owes is worked out there, never sent from here.

const asRows = (rows: AllocationRow[]) =>
  rows.map((row) =>
    row.workTypeId === undefined
      ? { job_id: row.jobId, amount: row.amount }
      : { job_id: row.jobId, work_type_id: row.workTypeId, amount: row.amount },
  );

// ---------------------------------------------------------------------------------------
// Opening a closed section
// ---------------------------------------------------------------------------------------

/** The financial section of a job. */
export async function openJobFinanceAction(jobId: string): Promise<FormState<JobFinanceData>> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));
  try {
    const data = await getJobFinance(jobId);
    return data ? successState(undefined, data) : errorState(t("errors.notFoundRecord"));
  } catch (error) {
    console.error(error);
    return errorState(t("finance.loadFailed"));
  }
}

/** The financial profile of a clinic (SRS 18.6). */
export async function openClinicFinanceAction(
  clinicId: string,
): Promise<FormState<ClinicFinanceData>> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"));
  try {
    const data = await getClinicFinance(clinicId);
    return data ? successState(undefined, data) : errorState(t("errors.notFoundRecord"));
  } catch (error) {
    console.error(error);
    return errorState(t("finance.loadFailed"));
  }
}

/** The price list of a clinic (SRS 18.2). */
export async function openPriceListAction(clinicId: string): Promise<FormState<PriceListData>> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"));
  try {
    return successState(undefined, await getPriceList(clinicId));
  } catch (error) {
    console.error(error);
    return errorState(t("finance.prices.loadFailed"));
  }
}

/** The figures of the laboratory (SRS 16.2). */
export async function openFinanceOverviewAction(): Promise<FormState<FinanceOverviewData>> {
  await requireRole("owner");
  try {
    return successState(undefined, await getFinanceOverview());
  } catch (error) {
    console.error(error);
    return errorState(t("finance.loadFailed"));
  }
}

// ---------------------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------------------

/**
 * The price list of a clinic, saved as a whole. Each work type is a field named
 * `price:{work type}`; an empty field means "no price".
 */
export async function savePriceListAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"), values);

  const priceField = optionalNumberField({ maxDecimals: 2 });
  const prices: { work_type_id: string; price: string | null }[] = [];
  const problems: Record<string, string> = {};
  for (const name of formData.keys()) {
    if (!name.startsWith("price:")) continue;
    const workTypeId = name.slice("price:".length);
    if (!isUuid(workTypeId)) return errorState(t("finance.errors.pricesInvalid"), values);
    const parsed = priceField.safeParse(text(formData, name));
    if (!parsed.success) {
      problems[name] = parsed.error.issues[0]?.message ?? t("finance.errors.priceInvalid");
    } else {
      prices.push({ work_type_id: workTypeId, price: parsed.data });
    }
  }
  if (Object.keys(problems).length > 0) {
    return { status: "error", message: t("errors.formInvalid"), fieldErrors: problems, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_clinic_prices", {
    p_clinic_id: clinicId,
    p_prices: prices,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return successState(data > 0 ? t("finance.prices.saved") : t("finance.prices.unchanged"));
}

/**
 * The amounts of a job with several kinds of work, a field per kind named
 * `line:{work type}`. Every field empty means "not priced"; otherwise each kind has its
 * amount, and the job's price is their sum (the database adds them up).
 */
function readPriceLines(formData: FormData) {
  const amountField = optionalNumberField({ maxDecimals: 2 });
  const lines: { work_type_id: string; amount: string }[] = [];
  const problems: Record<string, string> = {};
  const empty: string[] = [];
  for (const name of formData.keys()) {
    if (!name.startsWith(PRICE_LINE_PREFIX)) continue;
    const workTypeId = name.slice(PRICE_LINE_PREFIX.length);
    if (!isUuid(workTypeId)) return null;
    const parsed = amountField.safeParse(text(formData, name));
    if (!parsed.success) {
      problems[name] = parsed.error.issues[0]?.message ?? t("finance.errors.priceInvalid");
    } else if (parsed.data === null) {
      empty.push(name);
    } else {
      lines.push({ work_type_id: workTypeId, amount: parsed.data });
    }
  }
  // Some kinds with an amount and some without: the sum would not be the job's price.
  if (lines.length > 0) for (const name of empty) problems[name] = t("finance.job.lineRequired");
  return { lines, problems };
}

/** The price of a job and the day it is due (SRS 18.1). */
export async function setJobPriceAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = jobPriceSchema.safeParse({
    price: text(formData, "price"),
    dueDate: text(formData, "dueDate"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  // A job with several kinds sends an amount per kind, and no price of its own.
  const byKind = text(formData, "priceLines") === "on" ? readPriceLines(formData) : undefined;
  if (byKind === null) return errorState(t("finance.errors.pricesInvalid"), values);
  if (byKind && Object.keys(byKind.problems).length > 0) {
    return {
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: byKind.problems,
      values,
    };
  }

  const supabase = await createClient();
  const { error } =
    byKind && byKind.lines.length > 0
      ? await supabase.rpc("set_job_price_lines", {
          p_job_id: jobId,
          // Amounts as the exact text that was typed, never as floats.
          p_lines: byKind.lines,
          p_due_date: parsed.data.dueDate ?? undefined,
        })
      : await supabase.rpc("set_job_price", {
          p_job_id: jobId,
          p_price:
            byKind || parsed.data.price === null ? undefined : numericParam(parsed.data.price),
          p_due_date: parsed.data.dueDate ?? undefined,
        });
  if (error) {
    if (error.message === "price_below_paid") {
      // With a field per kind there is no field of the whole price to put it under.
      return byKind
        ? errorState(databaseErrorMessage(error), values)
        : fieldErrorState("price", databaseErrorMessage(error), values);
    }
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("finance.job.saved"));
}

// ---------------------------------------------------------------------------------------
// External costs (SRS 20.3)
// ---------------------------------------------------------------------------------------

export async function addExternalCostAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = externalCostSchema.safeParse({
    description: text(formData, "description"),
    amount: text(formData, "amount"),
    costDate: text(formData, "costDate"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_external_cost", {
    p_job_id: jobId,
    p_description: parsed.data.description,
    p_amount: numericParam(parsed.data.amount),
    p_cost_date: parsed.data.costDate ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("finance.costs.saved"));
}

/** A cost entered by mistake is cancelled with a reason and stays in the list. */
export async function cancelExternalCostAction(
  costId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(costId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = reasonSchema.safeParse({ reason: text(formData, "reason") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_external_cost", {
    p_cost_id: costId,
    p_reason: parsed.data.reason,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("finance.costs.cancelled"));
}

// ---------------------------------------------------------------------------------------
// Payments (SRS 18.4, 18.5, 18.7)
// ---------------------------------------------------------------------------------------

/**
 * Money received from a clinic and the jobs it pays. The form sends its own request key:
 * the same key twice records one payment.
 */
export async function recordPaymentAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = paymentSchema.safeParse({
    amount: text(formData, "amount"),
    paidOn: text(formData, "paidOn"),
    method: text(formData, "method"),
    invoiceNumber: text(formData, "invoiceNumber"),
    invoicePending: formData.get("invoicePending") === "on",
    note: text(formData, "note"),
    requestKey: text(formData, "requestKey"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const rows = readAllocations(text(formData, "allocations"));
  if (rows === null) return errorState(t("finance.errors.allocationsInvalid"), values);
  if (allocatedCents(rows) > toCents(parsed.data.amount)) {
    return errorState(t("finance.errors.allocationsOverAmount"), values);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_payment", {
    p_clinic_id: clinicId,
    p_amount: numericParam(parsed.data.amount),
    p_method: parsed.data.method,
    p_paid_on: parsed.data.paidOn,
    p_allocations: asRows(rows),
    p_request_key: parsed.data.requestKey,
    p_invoice_number: parsed.data.invoiceNumber ?? undefined,
    p_invoice_pending: parsed.data.method === "cash" ? parsed.data.invoicePending : undefined,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("finance.pay.saved"));
}

/** Pays jobs from what the clinic paid too much before. */
export async function allocateCreditAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"));
  const rows = readAllocations(text(formData, "allocations"));
  if (rows === null) return errorState(t("finance.errors.allocationsInvalid"));
  if (rows.length === 0) return errorState(t("finance.credit.nothing"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("allocate_credit", {
    p_clinic_id: clinicId,
    p_allocations: asRows(rows),
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t("finance.credit.saved"));
}

/** "Cancellation by reversal": the payment stays in the history, marked. */
export async function reversePaymentAction(
  paymentId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(paymentId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = reasonSchema.safeParse({ reason: text(formData, "reason") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_payment", {
    p_payment_id: paymentId,
    p_reason: parsed.data.reason,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("finance.history.reversed"));
}

/** The number of the invoice issued elsewhere for a cash payment (SRS 18.5). */
export async function setPaymentInvoiceAction(
  paymentId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(paymentId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = invoiceNumberSchema.safeParse({
    invoiceNumber: text(formData, "invoiceNumber"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_payment_invoice", {
    p_payment_id: paymentId,
    p_invoice_number: parsed.data.invoiceNumber,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return successState(t("finance.history.invoiceSaved"));
}
