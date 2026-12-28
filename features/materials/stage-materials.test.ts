import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import {
  checkStageMaterials,
  isUntouchedMaterials,
  materialRowKey,
  MATERIALS_FIELD,
  NO_MATERIALS_CHOSEN,
  readStageMaterials,
} from "./stage-materials";

const MATERIAL = "11111111-1111-4111-8111-111111111111";
const LOT = "22222222-2222-4222-8222-222222222222";
const OTHER_LOT = "33333333-3333-4333-8333-333333333333";

describe("the material step of a completion form", () => {
  it("must be chosen explicitly: rows, or 'no material was used'", () => {
    expect(checkStageMaterials(NO_MATERIALS_CHOSEN)).toEqual({
      ok: false,
      errors: { [MATERIALS_FIELD]: t("materials.step.required") },
    });
    expect(checkStageMaterials({ none: true, rows: [] })).toEqual({ ok: true, list: [] });
  });

  it("sends the quantity as the exact text, never as a float", () => {
    const checked = checkStageMaterials({
      none: false,
      rows: [
        { materialId: MATERIAL, lotId: LOT, quantity: "2,5" },
        { materialId: MATERIAL, lotId: OTHER_LOT, quantity: " 0,125 " },
      ],
    });

    expect(checked).toEqual({
      ok: true,
      list: [
        { lot_id: LOT, quantity: "2.5" },
        { lot_id: OTHER_LOT, quantity: "0.125" },
      ],
    });
  });

  it("says which row is wrong, and what is wrong with it", () => {
    const checked = checkStageMaterials({
      none: false,
      rows: [
        { materialId: "", lotId: "", quantity: "" },
        { materialId: MATERIAL, lotId: "", quantity: "1" },
        { materialId: MATERIAL, lotId: LOT, quantity: "" },
        { materialId: MATERIAL, lotId: LOT, quantity: "0" },
        { materialId: MATERIAL, lotId: LOT, quantity: "1.500" },
        { materialId: MATERIAL, lotId: LOT, quantity: "1,2345" },
        { materialId: MATERIAL, lotId: LOT, quantity: "-2" },
        { materialId: MATERIAL, lotId: LOT, quantity: "dva" },
      ],
    });

    expect(checked.ok).toBe(false);
    if (checked.ok) return;
    expect(checked.errors[materialRowKey(0)]).toBe(t("materials.step.materialRequired"));
    expect(checked.errors[materialRowKey(1)]).toBe(t("materials.step.lotRequired"));
    expect(checked.errors[materialRowKey(2)]).toBe(t("materials.step.quantityRequired"));
    expect(checked.errors[materialRowKey(3)]).toBe(t("materials.errors.quantityPositive"));
    expect(checked.errors[materialRowKey(4)]).toBe(t("validation.number.ambiguous"));
    expect(checked.errors[materialRowKey(5)]).toContain("3");
    expect(checked.errors[materialRowKey(6)]).toBe(t("materials.errors.quantityPositive"));
    expect(checked.errors[materialRowKey(7)]).toBe(t("validation.number.invalid"));
  });

  it("refuses the same LOT twice", () => {
    const checked = checkStageMaterials({
      none: false,
      rows: [
        { materialId: MATERIAL, lotId: LOT, quantity: "1" },
        { materialId: MATERIAL, lotId: LOT, quantity: "2" },
      ],
    });

    expect(checked).toEqual({
      ok: false,
      errors: { [materialRowKey(1)]: t("materials.step.duplicateLot") },
    });
  });

  it("ignores rows once 'no material was used' is chosen", () => {
    expect(
      checkStageMaterials({
        none: true,
        rows: [{ materialId: MATERIAL, lotId: LOT, quantity: "1" }],
      }),
    ).toEqual({ ok: true, list: [] });
  });

  it("refuses more rows than the database takes", () => {
    const rows = Array.from({ length: 31 }, (_, index) => ({
      materialId: MATERIAL,
      lotId: `${String(index).padStart(8, "0")}-2222-4222-8222-222222222222`,
      quantity: "1",
    }));

    const checked = checkStageMaterials({ none: false, rows });
    expect(checked.ok).toBe(false);
  });
});

describe("reading a stored or sent step", () => {
  it("gives back what was written", () => {
    const value = { none: false, rows: [{ materialId: MATERIAL, lotId: LOT, quantity: "2,5" }] };
    expect(readStageMaterials(JSON.stringify(value))).toEqual(value);
    expect(readStageMaterials(value)).toEqual(value);
  });

  it("treats anything unreadable as 'nothing chosen yet'", () => {
    for (const raw of ["", "{", "null", "[]", "7", undefined, null]) {
      expect(isUntouchedMaterials(readStageMaterials(raw)), String(raw)).toBe(true);
    }
  });

  it("drops ids that are not ids and keeps the row", () => {
    expect(
      readStageMaterials({
        none: "yes",
        rows: [{ materialId: "x", lotId: 7, quantity: 3 }, null],
      }),
    ).toEqual({
      none: false,
      rows: [
        { materialId: "", lotId: "", quantity: "" },
        { materialId: "", lotId: "", quantity: "" },
      ],
    });
  });
});
