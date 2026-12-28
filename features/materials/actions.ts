"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { baseName } from "@/features/files/rules";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { numericParam } from "@/lib/supabase/numeric";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  fieldErrorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { getJobMaterialCosts } from "./queries";
import { purchaseDocumentProblem } from "./rules";
import {
  adjustSchema,
  lotCostSchema,
  lotSchema,
  materialSchema,
  missingLotSchema,
  missingMaterialSchema,
  purchaseSchema,
  reverseSchema,
  stageMaterialSchema,
  type AddedLot,
  type AddedMaterial,
  type DocumentLink,
  type JobMaterialCosts,
  type ReceivedMaterial,
  type StartedDocument,
} from "./schemas";

// Materials, LOTs and stock (SRS 12; BUILD_PHASES Phase 6, 4.5). A quantity changes only
// through a database function, which writes the transaction in the same step; nothing here
// writes to `material_lots` or `inventory_transactions`. A wrong entry is corrected with a
// reversal, never by editing it.
//
// Everything is the owner's, except the two actions an employee uses while completing a
// stage: adding a material or a LOT that is missing (D23).

/** How long a download link works: long enough for the browser to start the download. */
const DOWNLOAD_SECONDS = 60;

function materialFields(formData: FormData) {
  return {
    name: text(formData, "name"),
    unit: text(formData, "unit"),
    category: text(formData, "category"),
    manufacturer: text(formData, "manufacturer"),
    description: text(formData, "description"),
    minStock: text(formData, "minStock"),
  };
}

export async function createMaterialAction(
  _previous: FormState<AddedMaterial>,
  formData: FormData,
): Promise<FormState<AddedMaterial>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = materialSchema.safeParse(materialFields(formData));
  if (!parsed.success) return invalidState(parsed.error, values);
  const material = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_material", {
    p_name: material.name,
    p_unit: material.unit,
    p_category: material.category ?? undefined,
    p_manufacturer: material.manufacturer ?? undefined,
    p_description: material.description ?? undefined,
    p_min_stock: material.minStock === null ? undefined : numericParam(material.minStock),
  });
  if (error?.message === "material_exists") {
    return fieldErrorState("name", t("materials.errors.exists"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.form.created"), { materialId: data });
}

export async function updateMaterialAction(
  materialId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(materialId)) return errorState(t("materials.errors.notFound"), values);
  const parsed = materialSchema.safeParse(materialFields(formData));
  if (!parsed.success) return invalidState(parsed.error, values);
  const material = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_material", {
    p_material_id: materialId,
    p_name: material.name,
    p_unit: material.unit,
    p_category: material.category ?? undefined,
    p_manufacturer: material.manufacturer ?? undefined,
    p_description: material.description ?? undefined,
    p_min_stock: material.minStock === null ? undefined : numericParam(material.minStock),
  });
  if (error?.message === "material_exists") {
    return fieldErrorState("name", t("materials.errors.exists"), values);
  }
  if (error?.message === "unit_in_use") {
    return fieldErrorState("unit", t("materials.errors.unitInUse"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.form.saved"));
}

/** A material that is no longer bought is taken out of use, never deleted. */
export async function setMaterialActiveAction(
  materialId: string,
  active: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(materialId)) return errorState(t("materials.errors.notFound"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("materials")
    .update({ is_active: active === true })
    .eq("id", materialId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("materials.errors.notFound"));

  refresh();
  return successState();
}

/** "Pregledano": the owner has looked at a material an employee entered. */
export async function confirmMaterialAction(materialId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(materialId)) return errorState(t("materials.errors.notFound"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("materials")
    .update({ needs_review: false })
    .eq("id", materialId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("materials.errors.notFound"));

  refresh();
  return successState();
}

/** "Pregledano" for a LOT, without a price: its cost stays incomplete (D24). */
export async function confirmLotAction(lotId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(lotId)) return errorState(t("materials.errors.lotNotFound"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("material_lots")
    .update({ needs_review: false })
    .eq("id", lotId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("materials.errors.lotNotFound"));

  refresh();
  return successState();
}

/**
 * "Zaprimi materijal" (SRS 12.5): the owner registers a purchase. The quantity is added to
 * the LOT with that number, and the LOT's unit cost becomes the average of its purchases.
 */
export async function receiveMaterialAction(
  materialId: string,
  _previous: FormState<ReceivedMaterial>,
  formData: FormData,
): Promise<FormState<ReceivedMaterial>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(materialId)) return errorState(t("materials.errors.notFound"), values);
  const parsed = purchaseSchema.safeParse({
    lotNumber: text(formData, "lotNumber"),
    quantity: text(formData, "quantity"),
    expiryDate: text(formData, "expiryDate"),
    supplier: text(formData, "supplier"),
    unitPrice: text(formData, "unitPrice"),
    purchaseDate: text(formData, "purchaseDate"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const purchase = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("receive_material", {
      p_material_id: materialId,
      p_lot_number: purchase.lotNumber,
      p_quantity: numericParam(purchase.quantity),
      p_expiry_date: purchase.expiryDate ?? undefined,
      p_supplier: purchase.supplier,
      p_unit_price: numericParam(purchase.unitPrice),
      p_purchase_date: purchase.purchaseDate,
    })
    .single();
  if (error?.message === "date_in_future") {
    return fieldErrorState("purchaseDate", t("materials.errors.dateInFuture"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.receive.done"), {
    lotId: data.received_lot_id,
    purchaseId: data.recorded_purchase_id,
  });
}

/**
 * An employee adds a material that is missing from the list while completing a stage
 * (SRS 12.3). The owner is told, and sees it in the review list (D23).
 */
export async function addMissingMaterialAction(
  _previous: FormState<AddedMaterial>,
  formData: FormData,
): Promise<FormState<AddedMaterial>> {
  await requireRole("employee");
  const values = formValues(formData);
  const parsed = missingMaterialSchema.safeParse({
    name: text(formData, "name"),
    unit: text(formData, "unit"),
    manufacturer: text(formData, "manufacturer"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_material", {
    p_name: parsed.data.name,
    p_unit: parsed.data.unit,
    p_manufacturer: parsed.data.manufacturer ?? undefined,
  });
  if (error?.message === "material_exists") {
    return fieldErrorState("name", t("materials.errors.existsForEmployee"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.missing.materialAdded"), { materialId: data });
}

/**
 * An employee adds a LOT that is missing (D23): its number, what was received and its
 * expiry date. Never a price or a supplier. It can be used at once.
 */
export async function addMissingLotAction(
  _previous: FormState<AddedLot>,
  formData: FormData,
): Promise<FormState<AddedLot>> {
  await requireRole("employee");
  const values = formValues(formData);
  const parsed = missingLotSchema.safeParse({
    materialId: text(formData, "materialId"),
    lotNumber: text(formData, "lotNumber"),
    quantity: text(formData, "quantity"),
    expiryDate: text(formData, "expiryDate"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const lot = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("receive_material", {
      p_material_id: lot.materialId,
      p_lot_number: lot.lotNumber,
      p_quantity: numericParam(lot.quantity),
      p_expiry_date: lot.expiryDate ?? undefined,
    })
    .single();
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.missing.lotAdded"), {
    materialId: lot.materialId,
    lotId: data.received_lot_id,
  });
}

/** "Ispravi stanje" (SRS 12.4): the owner says how much is really there, and why. */
export async function adjustStockAction(
  lotId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(lotId)) return errorState(t("materials.errors.lotNotFound"), values);
  const parsed = adjustSchema.safeParse({
    newQuantity: text(formData, "newQuantity"),
    reason: text(formData, "reason"),
    allowNegative: formData.get("allowNegative") === "on",
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("adjust_stock", {
    p_lot_id: lotId,
    p_new_quantity: numericParam(parsed.data.newQuantity),
    p_reason: parsed.data.reason,
    p_allow_negative: parsed.data.allowNegative,
  });
  if (error?.message === "stock_unchanged") {
    return fieldErrorState("newQuantity", t("materials.errors.stockUnchanged"), values);
  }
  if (error?.message === "stock_would_be_negative") {
    return fieldErrorState("newQuantity", t("materials.errors.wouldBeNegative"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.adjust.done"));
}

/**
 * "Storniraj" (BUILD_PHASES Phase 6): takes back one entry with a new, opposite one. The
 * wrong entry stays in the history, marked.
 */
export async function reverseTransactionAction(
  transactionId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(transactionId)) return errorState(t("materials.errors.entryNotFound"), values);
  const parsed = reverseSchema.safeParse({
    reason: text(formData, "reason"),
    allowNegative: formData.get("allowNegative") === "on",
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_inventory_transaction", {
    p_transaction_id: transactionId,
    p_reason: parsed.data.reason,
    p_allow_negative: parsed.data.allowNegative,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("materials.reverse.done"));
}

/** The owner adds what a completed stage used, for example after reversing a wrong entry. */
export async function addStageMaterialAction(
  stageId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(stageId)) return errorState(t("errors.stageNotFound"), values);
  const parsed = stageMaterialSchema.safeParse({
    lotId: text(formData, "lotId"),
    quantity: text(formData, "quantity"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_stage_material", {
    p_stage_id: stageId,
    p_lot_id: parsed.data.lotId,
    p_quantity: numericParam(parsed.data.quantity),
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.job.added"));
}

/** The expiry date of a LOT, and the owner's exception for an expired one (D25). */
export async function updateLotAction(
  lotId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(lotId)) return errorState(t("materials.errors.lotNotFound"), values);
  const parsed = lotSchema.safeParse({
    expiryDate: text(formData, "expiryDate"),
    expiredUseAllowed: formData.get("expiredUseAllowed") === "on",
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_lot", {
    p_lot_id: lotId,
    p_expiry_date: parsed.data.expiryDate ?? undefined,
    p_expired_use_allowed: parsed.data.expiredUseAllowed,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.lot.saved"));
}

/** What a LOT cost when nobody registered its purchase. This is also its review. */
export async function setLotCostAction(
  lotId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(lotId)) return errorState(t("materials.errors.lotNotFound"), values);
  const parsed = lotCostSchema.safeParse({
    unitCost: text(formData, "unitCost"),
    supplier: text(formData, "supplier"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_lot_cost", {
    p_lot_id: lotId,
    p_unit_cost: numericParam(parsed.data.unitCost),
    p_supplier: parsed.data.supplier ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("materials.cost.saved"));
}

/**
 * What a job's materials cost (SRS 20.2, D24). Asked for only when the owner opens the
 * section: a financial figure is never sent with the page (BUILD_PHASES 3.4).
 */
export async function getJobMaterialCostsAction(
  jobId: string,
): Promise<FormState<JobMaterialCosts>> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  try {
    return successState(undefined, await getJobMaterialCosts(jobId));
  } catch (error) {
    console.error(error);
    return errorState(t("materials.cost.loadFailed"));
  }
}

/** Step 1 of attaching a document to a purchase: records it and says where the bytes go. */
export async function startPurchaseDocumentAction(
  purchaseId: string,
  file: { name: string; size: number; mimeType: string },
): Promise<FormState<StartedDocument>> {
  await requireRole("owner");
  if (!isUuid(purchaseId)) return errorState(t("materials.errors.purchaseNotFound"));
  const name = baseName(String(file?.name ?? ""));
  const size = Number(file?.size);
  const problem = purchaseDocumentProblem({ name, size: Number.isFinite(size) ? size : 0 });
  if (problem) return errorState(t(`materials.documents.problems.${problem}`));

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_purchase_document", {
      p_purchase_id: purchaseId,
      p_original_name: name,
      p_size_bytes: size,
      p_mime_type: String(file.mimeType ?? "").slice(0, 200) || undefined,
    })
    .single();
  if (error) return errorState(databaseErrorMessage(error));

  return successState(undefined, {
    documentId: data.document_id,
    bucket: data.bucket_name,
    path: data.object_path,
  });
}

/** Step 3: the bytes have arrived, show the document. */
export async function finishPurchaseDocumentAction(documentId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(documentId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_purchase_document", {
    p_document_id: documentId,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/** The upload did not finish: the pending record is removed. */
export async function cancelPurchaseDocumentAction(documentId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(documentId)) return successState();

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_purchase_document", {
    p_document_id: documentId,
  });
  if (error) return errorState(databaseErrorMessage(error));
  return successState();
}

/** A short-lived link that downloads a purchase's document under its original name. */
export async function getPurchaseDocumentUrlAction(
  documentId: string,
): Promise<FormState<DocumentLink>> {
  await requireRole("owner");
  if (!isUuid(documentId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const document = await supabase
    .from("purchase_documents")
    .select("bucket, storage_path, original_name")
    .eq("id", documentId)
    .eq("status", "ready")
    .maybeSingle();
  if (document.error) return errorState(databaseErrorMessage(document.error));
  if (!document.data) return errorState(t("files.errors.notFound"));

  const link = await supabase.storage
    .from(document.data.bucket)
    .createSignedUrl(document.data.storage_path, DOWNLOAD_SECONDS, {
      download: document.data.original_name,
    });
  if (link.error) {
    console.error("Could not make a download link:", link.error.message);
    return errorState(t("files.errors.downloadFailed"));
  }

  return successState(undefined, { url: link.data.signedUrl });
}
