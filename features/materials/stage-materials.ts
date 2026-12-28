import { parseQuantity } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { MAX_STAGE_MATERIALS } from "./rules";

// The material step of "Završi fazu" (SRS 7.3, 12.3; BUILD_PHASES Phase 6): what the stage
// used, as rows of material, LOT and quantity, or the explicit "no material was used".
// Shared by the form, its draft and the action that reads the form.

export interface MaterialRow {
  materialId: string;
  lotId: string;
  /** As typed: `2,5`. */
  quantity: string;
}

export interface StageMaterials {
  /** "Nije korišten materijal" was chosen. */
  none: boolean;
  rows: MaterialRow[];
}

export const NO_MATERIALS_CHOSEN: StageMaterials = { none: false, rows: [] };
export const EMPTY_MATERIAL_ROW: MaterialRow = { materialId: "", lotId: "", quantity: "" };

/** The name of the hidden field the form sends the step in. */
export const MATERIALS_FIELD = "materials";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUntouchedMaterials(value: StageMaterials): boolean {
  return !value.none && value.rows.length === 0;
}

/** Whatever was stored or sent, as a step; anything unreadable is "nothing chosen yet". */
export function readStageMaterials(raw: unknown): StageMaterials {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return NO_MATERIALS_CHOSEN;
    }
  }
  if (typeof value !== "object" || value === null) return NO_MATERIALS_CHOSEN;
  const { none, rows } = value as Record<string, unknown>;
  const list = Array.isArray(rows) ? rows.slice(0, MAX_STAGE_MATERIALS + 1) : [];
  return {
    none: none === true,
    rows: list.map((row) => {
      const { materialId, lotId, quantity } = (row ?? {}) as Record<string, unknown>;
      return {
        materialId: typeof materialId === "string" && UUID.test(materialId) ? materialId : "",
        lotId: typeof lotId === "string" && UUID.test(lotId) ? lotId : "",
        quantity: typeof quantity === "string" ? quantity.slice(0, 20) : "",
      };
    }),
  };
}

/** What `complete_stage` takes: the LOT and the quantity as exact text, never a float. */
export interface ConsumedLot {
  lot_id: string;
  quantity: string;
}

export type CheckedMaterials =
  { ok: true; list: ConsumedLot[] } | { ok: false; errors: Record<string, string> };

/** The key of the error of one row: `materials.0`. */
export function materialRowKey(index: number): string {
  return `${MATERIALS_FIELD}.${index}`;
}

/**
 * Checks the step before it is sent to the database. The choice must be explicit: rows,
 * or "no material was used", never neither.
 */
export function checkStageMaterials(value: StageMaterials): CheckedMaterials {
  if (value.none) return { ok: true, list: [] };
  if (value.rows.length === 0) {
    return { ok: false, errors: { [MATERIALS_FIELD]: t("materials.step.required") } };
  }
  if (value.rows.length > MAX_STAGE_MATERIALS) {
    return {
      ok: false,
      errors: {
        [MATERIALS_FIELD]: tPlural("materials.step.tooMany", MAX_STAGE_MATERIALS),
      },
    };
  }

  const errors: Record<string, string> = {};
  const list: ConsumedLot[] = [];
  const seen = new Set<string>();
  value.rows.forEach((row, index) => {
    const key = materialRowKey(index);
    if (row.materialId === "") {
      errors[key] = t("materials.step.materialRequired");
      return;
    }
    if (row.lotId === "") {
      errors[key] = t("materials.step.lotRequired");
      return;
    }
    const quantity = parseQuantity(row.quantity);
    if (!quantity.ok) {
      errors[key] =
        quantity.error === "empty"
          ? t("materials.step.quantityRequired")
          : quantity.error === "too_many_decimals"
            ? tPlural("validation.number.tooManyDecimals", 3)
            : quantity.error === "negative"
              ? t("materials.errors.quantityPositive")
              : t(`validation.number.${quantity.error}`);
      return;
    }
    if (quantity.value <= 0) {
      errors[key] = t("materials.errors.quantityPositive");
      return;
    }
    if (seen.has(row.lotId)) {
      errors[key] = t("materials.step.duplicateLot");
      return;
    }
    seen.add(row.lotId);
    list.push({ lot_id: row.lotId, quantity: quantity.normalized });
  });

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, list };
}
