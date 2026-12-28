import { baseName, extensionOf, MAX_FILE_NAME_LENGTH } from "@/features/files/rules";
import { t } from "@/lib/i18n";

// What the materials module accepts. The same rules are in the database (the materials
// migration), which has the last word; they are repeated here so a person is told at once.
// A test compares the lists with the migration.

/** The units a material is counted in. Shown beside every quantity (BUILD_PHASES Phase 6). */
export const MATERIAL_UNITS = ["kom", "g", "kg", "mg", "ml", "l", "cm", "m", "pak"] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

export function isMaterialUnit(value: unknown): value is MaterialUnit {
  return typeof value === "string" && (MATERIAL_UNITS as readonly string[]).includes(value);
}

/** "g (gram)": the unit with what it stands for, as the form offers it. */
export function unitName(unit: string): string {
  return isMaterialUnit(unit) ? t(`materials.units.${unit}`) : unit;
}

export const MATERIAL_NAME_MAX = 120;
export const MATERIAL_CATEGORY_MAX = 80;
export const MATERIAL_MANUFACTURER_MAX = 120;
export const MATERIAL_DESCRIPTION_MAX = 1000;
export const LOT_NUMBER_MAX = 60;
export const SUPPLIER_MAX = 160;
export const STOCK_REASON_MAX = 500;

/** How many materials one stage can record. */
export const MAX_STAGE_MATERIALS = 30;

/** What may be attached to a purchase: an invoice or a delivery note, scanned or photographed. */
export const PURCHASE_DOCUMENT_EXTENSIONS = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
] as const;
export const MAX_PURCHASE_DOCUMENT_MB = 20;
export const MAX_PURCHASE_DOCUMENT_BYTES = MAX_PURCHASE_DOCUMENT_MB * 1024 * 1024;

export const PURCHASE_DOCUMENT_ACCEPT = `image/jpeg,image/png,image/webp,image/heic,image/heif,${PURCHASE_DOCUMENT_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(",")}`;

export type DocumentProblem = "name" | "type" | "empty" | "tooLarge";

/** The first reason a document cannot be attached, or null when it can. */
export function purchaseDocumentProblem(file: {
  name: string;
  size: number;
}): DocumentProblem | null {
  const name = baseName(file.name);
  if (name === "" || name.length > MAX_FILE_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
    return "name";
  }
  const extension = extensionOf(name);
  if (!extension || !(PURCHASE_DOCUMENT_EXTENSIONS as readonly string[]).includes(extension)) {
    return "type";
  }
  if (file.size <= 0) return "empty";
  if (file.size > MAX_PURCHASE_DOCUMENT_BYTES) return "tooLarge";
  return null;
}

/**
 * D25: a LOT is good through the day written on it. Both dates are database dates
 * (`2026-12-27`), which compare as text.
 */
export function isExpired(expiryDate: string | null, today: string): boolean {
  return expiryDate !== null && expiryDate < today;
}
