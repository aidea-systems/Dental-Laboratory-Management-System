import { t } from "@/lib/i18n";
import { requiredDateField } from "@/lib/validation/fields";
import { z } from "@/lib/validation/zod";

// The declaration of a product made to order (Annex XIII) that goes with an invoice: what
// its sheet is drawn from. It names the patient on purpose, so it is the owner's alone.

export const DECLARATION_NUMBER_MAX = 999999;
/** As long as the form's line "Mjesto, datum" holds beside a date. */
export const DECLARATION_PLACE_MAX = 80;

/**
 * What the owner confirms before the sheet is drawn: "Redni broj izjave" (a whole number
 * from 1), and the place and the day that go on the line "Mjesto, datum".
 */
export const declarationSchema = z.object({
  number: z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, t("declarations.errors.numberInvalid"))
    .transform(Number)
    .refine((value) => value >= 1 && value <= DECLARATION_NUMBER_MAX, {
      error: t("declarations.errors.numberInvalid"),
    }),
  place: z
    .string()
    .trim()
    .min(1, t("declarations.errors.placeRequired"))
    .max(DECLARATION_PLACE_MAX, t("validation.tooLong")),
  issuedOn: requiredDateField,
});

export interface DeclarationMaterial {
  name: string;
  lot: string;
}

export interface DeclarationProductLine {
  jobNumber: string;
  /** The kind of work, as the invoice's line names it. */
  name: string;
  /** What was used on the job and stayed in it, with the LOT of each. */
  materials: DeclarationMaterial[];
}

export interface DeclarationDocument {
  invoiceId: string;
  invoiceNumber: string;
  /** The declaration's number; null until the owner confirmed one. */
  number: number | null;
  /** One more than the number the laboratory used last. */
  proposedNumber: number;
  /** The clinic as the invoice names it. */
  orderer: string;
  /** The number of the clinic's purchase order for the invoice, once it was made. */
  orderNumber: string | null;
  laboratoryName: string | null;
  laboratoryAddress: string | null;
  /**
   * The place for the line "Mjesto, datum": the one the owner saved, else the city of
   * the laboratory's address; null when the address names none.
   */
  place: string | null;
  /** The day for that line (`2027-01-02`): the one the owner saved, else today. */
  issuedOn: string;
  patient: string | null;
  products: DeclarationProductLine[];
}

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/** Reads what `declaration_document` returns. Null when it is not what was expected. */
export function readDeclarationDocument(value: unknown): DeclarationDocument | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  if (
    typeof data.invoice_id !== "string" ||
    typeof data.invoice_number !== "string" ||
    typeof data.proposed_number !== "number" ||
    typeof data.orderer !== "string" ||
    typeof data.issued_on !== "string" ||
    !Array.isArray(data.products)
  ) {
    return null;
  }
  const products: DeclarationProductLine[] = [];
  for (const raw of data.products) {
    if (typeof raw !== "object" || raw === null) return null;
    const product = raw as Record<string, unknown>;
    if (
      typeof product.job_number !== "string" ||
      typeof product.name !== "string" ||
      !Array.isArray(product.materials)
    ) {
      return null;
    }
    const materials: DeclarationMaterial[] = [];
    for (const item of product.materials) {
      if (typeof item !== "object" || item === null) return null;
      const material = item as Record<string, unknown>;
      if (typeof material.name !== "string" || typeof material.lot !== "string") return null;
      materials.push({ name: material.name, lot: material.lot });
    }
    products.push({ jobNumber: product.job_number, name: product.name, materials });
  }
  return {
    invoiceId: data.invoice_id,
    invoiceNumber: data.invoice_number,
    number: typeof data.number === "number" ? data.number : null,
    proposedNumber: data.proposed_number,
    orderer: data.orderer,
    orderNumber: textOrNull(data.order_number),
    laboratoryName: textOrNull(data.laboratory_name),
    laboratoryAddress: textOrNull(data.laboratory_address),
    place: textOrNull(data.place),
    issuedOn: data.issued_on,
    patient: textOrNull(data.patient),
    products,
  };
}
