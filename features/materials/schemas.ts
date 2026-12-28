import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import {
  numberField,
  optionalDateField,
  optionalNumberField,
  optionalText,
  requiredDateField,
  requiredText,
} from "@/lib/validation/fields";
import {
  isMaterialUnit,
  LOT_NUMBER_MAX,
  MATERIAL_CATEGORY_MAX,
  MATERIAL_DESCRIPTION_MAX,
  MATERIAL_MANUFACTURER_MAX,
  MATERIAL_NAME_MAX,
  STOCK_REASON_MAX,
  SUPPLIER_MAX,
} from "./rules";

// The limits match the constraints of the materials migration.

const unitField = z
  .string({ error: t("materials.form.unitRequired") })
  .refine(isMaterialUnit, t("materials.form.unitRequired"));

/** A quantity that is received or used: above zero, three decimals at most. */
const positiveQuantity = numberField({ maxDecimals: 3 }).refine(
  (value) => Number(value) > 0,
  t("materials.errors.quantityPositive"),
);

const reasonField = z
  .string({ error: t("errors.reasonRequired") })
  .trim()
  .min(1, t("errors.reasonRequired"))
  .max(STOCK_REASON_MAX, t("validation.tooLong"));

const chosenId = (message: string) =>
  z.string({ error: message }).refine((value) => z.uuid().safeParse(value).success, message);

/** The owner's form of a material (SRS 12.1). */
export const materialSchema = z.object({
  name: requiredText(MATERIAL_NAME_MAX),
  unit: unitField,
  category: optionalText(MATERIAL_CATEGORY_MAX),
  manufacturer: optionalText(MATERIAL_MANUFACTURER_MAX),
  description: optionalText(MATERIAL_DESCRIPTION_MAX),
  minStock: optionalNumberField({ maxDecimals: 3 }),
});

/** What an employee enters for a material that is missing (D23): no minimum, no description. */
export const missingMaterialSchema = z.object({
  name: requiredText(MATERIAL_NAME_MAX),
  unit: unitField,
  manufacturer: optionalText(MATERIAL_MANUFACTURER_MAX),
});

/** A purchase registered by the owner (SRS 12.5). */
export const purchaseSchema = z.object({
  lotNumber: requiredText(LOT_NUMBER_MAX),
  quantity: positiveQuantity,
  expiryDate: optionalDateField,
  supplier: requiredText(SUPPLIER_MAX),
  unitPrice: numberField({ maxDecimals: 2 }),
  purchaseDate: requiredDateField,
});

/** What an employee enters for a LOT that is missing (D23): never a price or a supplier. */
export const missingLotSchema = z.object({
  materialId: chosenId(t("materials.step.materialRequired")),
  lotNumber: requiredText(LOT_NUMBER_MAX),
  quantity: positiveQuantity,
  expiryDate: optionalDateField,
});

/** "Ispravi stanje": what is really on the shelf, and why. */
export const adjustSchema = z.object({
  newQuantity: numberField({ maxDecimals: 3, allowNegative: true }),
  reason: reasonField,
  allowNegative: z.boolean(),
});

/** "Storniraj": why an entry is taken back. */
export const reverseSchema = z.object({
  reason: reasonField,
  allowNegative: z.boolean(),
});

export const lotSchema = z.object({
  expiryDate: optionalDateField,
  expiredUseAllowed: z.boolean(),
});

/** The cost of a LOT nobody registered a purchase for. Four decimals, as the database keeps. */
export const lotCostSchema = z.object({
  unitCost: numberField({ maxDecimals: 4 }),
  supplier: optionalText(SUPPLIER_MAX),
});

/** The owner adds what a completed stage used. */
export const stageMaterialSchema = z.object({
  lotId: chosenId(t("materials.step.lotRequired")),
  quantity: positiveQuantity,
});

/** What registering a purchase hands back: where a document can be attached. */
export interface ReceivedMaterial {
  lotId: string;
  purchaseId: string | null;
}

/** A material or a LOT an employee added while completing a stage. */
export interface AddedMaterial {
  materialId: string;
}
export interface AddedLot {
  materialId: string;
  lotId: string;
}

export interface StartedDocument {
  documentId: string;
  bucket: string;
  path: string;
}

export interface DocumentLink {
  url: string;
}

/** One LOT a job used, with what it cost. `cost` is null while the LOT has no price (D24). */
export interface MaterialCostLine {
  materialName: string;
  unit: string;
  lotNumber: string;
  quantity: number;
  unitCost: number | null;
  cost: number | null;
}

export interface JobMaterialCosts {
  lines: MaterialCostLine[];
  /** The sum of the lines that have a price. */
  total: number;
  /** False: at least one LOT has no price, and the total leaves it out. */
  complete: boolean;
}
