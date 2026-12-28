import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import {
  adjustSchema,
  lotCostSchema,
  materialSchema,
  missingLotSchema,
  purchaseSchema,
  stageMaterialSchema,
} from "./schemas";

const MATERIAL = "11111111-1111-4111-8111-111111111111";

function firstIssue(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? null : (result.error?.issues[0]?.message ?? null);
}

describe("the form of a material", () => {
  it("takes a name and a unit; the rest may be left out", () => {
    const parsed = materialSchema.parse({
      name: "  Cirkon disk  ",
      unit: "kom",
      category: "",
      manufacturer: "",
      description: "",
      minStock: "",
    });

    expect(parsed).toEqual({
      name: "Cirkon disk",
      unit: "kom",
      category: null,
      manufacturer: null,
      description: null,
      minStock: null,
    });
  });

  it("asks for the unit in Croatian, not with a technical message", () => {
    const result = materialSchema.safeParse({
      name: "Cirkon",
      unit: "",
      category: "",
      manufacturer: "",
      description: "",
      minStock: "",
    });
    expect(firstIssue(result)).toBe(t("materials.form.unitRequired"));
  });

  it("reads the minimum with a decimal comma and keeps it as text", () => {
    const parsed = materialSchema.parse({
      name: "Keramika",
      unit: "g",
      category: "",
      manufacturer: "",
      description: "",
      minStock: "12,5",
    });
    expect(parsed.minStock).toBe("12.5");
  });
});

describe("a purchase", () => {
  const purchase = {
    lotNumber: "A-123",
    quantity: "10",
    expiryDate: "27.12.2027.",
    supplier: "Dental opskrba d.o.o.",
    unitPrice: "12,50",
    purchaseDate: "01.12.2026.",
  };

  it("gives the database exact text and dates", () => {
    expect(purchaseSchema.parse(purchase)).toEqual({
      lotNumber: "A-123",
      quantity: "10",
      expiryDate: "2027-12-27",
      supplier: "Dental opskrba d.o.o.",
      unitPrice: "12.5",
      purchaseDate: "2026-12-01",
    });
  });

  it("needs a date, a supplier and a quantity above zero", () => {
    expect(firstIssue(purchaseSchema.safeParse({ ...purchase, purchaseDate: "" }))).toBe(
      t("validation.date.empty"),
    );
    expect(firstIssue(purchaseSchema.safeParse({ ...purchase, supplier: " " }))).toBe(
      t("validation.required"),
    );
    expect(firstIssue(purchaseSchema.safeParse({ ...purchase, quantity: "0" }))).toBe(
      t("materials.errors.quantityPositive"),
    );
    expect(firstIssue(purchaseSchema.safeParse({ ...purchase, unitPrice: "12,505" }))).toContain(
      "2",
    );
  });

  it("refuses a number that could be read two ways", () => {
    expect(firstIssue(purchaseSchema.safeParse({ ...purchase, quantity: "1.500" }))).toBe(
      t("validation.number.ambiguous"),
    );
  });
});

describe("a LOT an employee adds", () => {
  it("has no place for a price or a supplier", () => {
    const parsed = missingLotSchema.parse({
      materialId: MATERIAL,
      lotNumber: "B-7",
      quantity: "5",
      expiryDate: "",
      supplier: "Netko",
      unitPrice: "3",
    });
    expect(parsed).toEqual({
      materialId: MATERIAL,
      lotNumber: "B-7",
      quantity: "5",
      expiryDate: null,
    });
  });

  it("asks for the material in Croatian", () => {
    const result = missingLotSchema.safeParse({
      materialId: "",
      lotNumber: "B-7",
      quantity: "5",
      expiryDate: "",
    });
    expect(firstIssue(result)).toBe(t("materials.step.materialRequired"));
  });
});

describe("the owner's corrections", () => {
  it("lets the real quantity be below zero only as a number; the permission is separate", () => {
    expect(
      adjustSchema.parse({ newQuantity: "-2,5", reason: "Inventura", allowNegative: true }),
    ).toEqual({ newQuantity: "-2.5", reason: "Inventura", allowNegative: true });
    expect(
      firstIssue(adjustSchema.safeParse({ newQuantity: "3", reason: " ", allowNegative: false })),
    ).toBe(t("errors.reasonRequired"));
  });

  it("keeps four decimals of a unit cost", () => {
    expect(lotCostSchema.parse({ unitCost: "3,5867", supplier: "" })).toEqual({
      unitCost: "3.5867",
      supplier: null,
    });
  });

  it("asks for the LOT in Croatian when the owner adds what a stage used", () => {
    expect(firstIssue(stageMaterialSchema.safeParse({ lotId: "", quantity: "1" }))).toBe(
      t("materials.step.lotRequired"),
    );
  });
});
