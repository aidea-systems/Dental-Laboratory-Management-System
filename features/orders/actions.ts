"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import {
  createJobOrderSchema,
  ORDER_KIND_FIELD,
  readJobOrderDocument,
  type JobOrderDocument,
} from "./schemas";

async function readOrder(orderId: string): Promise<FormState<JobOrderDocument>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_order_document", { p_order_id: orderId });
  if (error) return errorState(databaseErrorMessage(error));
  const order = readJobOrderDocument(data);
  if (!order) return errorState(t("orders.notFound"));
  return successState(undefined, order);
}

/**
 * "Kreiraj narudžbenicu" on a doctor's page of a job: the clinic's purchase order for the
 * kinds of work that were ticked. Whose clinic it is comes from the account. Answers with
 * what its PDF is drawn from; the doctor's browser draws it.
 */
export async function createJobOrderAction(
  jobId: string,
  _previous: FormState<JobOrderDocument>,
  formData: FormData,
): Promise<FormState<JobOrderDocument>> {
  await requireRole("dentist");
  const parsed = createJobOrderSchema.safeParse({
    jobId,
    workTypeIds: formData.getAll(ORDER_KIND_FIELD).map(String),
  });
  if (!parsed.success) {
    return errorState(parsed.error.issues[0]?.message ?? t("orders.errors.itemsInvalid"));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_job_order", {
    p_job_id: parsed.data.jobId,
    p_work_type_ids: parsed.data.workTypeIds,
  });
  if (error) return errorState(databaseErrorMessage(error));
  refresh();
  return readOrder(data);
}

/**
 * "Poništi": the doctor takes an order back, while the laboratory has invoiced none of
 * what it is for. Its kinds of work can then go on a new order.
 */
export async function cancelJobOrderAction(orderId: string): Promise<FormState> {
  await requireRole("dentist");
  if (!isUuid(orderId)) return errorState(t("orders.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_job_order", { p_order_id: orderId });
  if (error) return errorState(databaseErrorMessage(error));
  refresh();
  return successState(t("orders.cancelled"));
}

/**
 * "Preuzmi": what an order's PDF is drawn from, for the doctors of its clinic and for the
 * owner of the laboratory it was sent to. The database decides whose order it is.
 */
export async function getJobOrderAction(orderId: string): Promise<FormState<JobOrderDocument>> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(orderId)) return errorState(t("orders.notFound"));
  return readOrder(orderId);
}
