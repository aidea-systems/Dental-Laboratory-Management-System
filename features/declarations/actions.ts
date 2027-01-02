"use server";

import { isUuid } from "@/features/clinics/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { declarationSchema, readDeclarationDocument, type DeclarationDocument } from "./schemas";

// The declaration that goes with an invoice (the owner, 2027-01-02). The owner's alone:
// its sheet names the patient. Nothing of the sheet is stored but its number, its place
// and its day.

async function readDeclaration(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invoiceId: string,
  values?: Record<string, string>,
): Promise<FormState<DeclarationDocument>> {
  const { data, error } = await supabase.rpc("declaration_document", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error), values);
  const document = readDeclarationDocument(data);
  return document
    ? successState(undefined, document)
    : errorState(t("declarations.errors.unreadable"), values);
}

/** "Preuzmi izjavu": what the sheet would say, with its number or the one to offer. */
export async function openDeclarationAction(
  invoiceId: string,
): Promise<FormState<DeclarationDocument>> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));
  return readDeclaration(await createClient(), invoiceId);
}

/**
 * The owner confirms or corrects the number, the place and the day, the first time and
 * every time after. The answer is the sheet's data with them, read again: the browser
 * draws the PDF from it.
 */
export async function saveDeclarationAction(
  invoiceId: string,
  _previous: FormState<DeclarationDocument>,
  formData: FormData,
): Promise<FormState<DeclarationDocument>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"), values);
  const parsed = declarationSchema.safeParse({
    number: text(formData, "number"),
    place: text(formData, "place"),
    issuedOn: text(formData, "issuedOn"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_declaration", {
    p_invoice_id: invoiceId,
    p_number: parsed.data.number,
    p_place: parsed.data.place,
    p_issued_on: parsed.data.issuedOn,
  });
  if (error) return errorState(databaseErrorMessage(error), values);
  return readDeclaration(supabase, invoiceId, values);
}
