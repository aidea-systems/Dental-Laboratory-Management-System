import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { connectSchema, ownClinicSchema } from "./schemas";

describe("connectSchema", () => {
  it("takes a code however it was written", () => {
    expect(connectSchema.parse({ code: " abcd-2345 " })).toEqual({ code: "ABCD2345" });
  });

  it("asks for a code when nothing was typed", () => {
    const result = connectSchema.safeParse({ code: " - " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(t("connections.connect.codeRequired"));
  });

  it("says that a code has eight characters, in Croatian", () => {
    for (const code of ["ABCD", "ABCD23456"]) {
      const result = connectSchema.safeParse({ code });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(t("connections.connect.codeShape"));
    }
  });
});

describe("ownClinicSchema", () => {
  it("needs a name and leaves the rest optional", () => {
    expect(
      ownClinicSchema.parse({
        name: " Ordinacija Proba ",
        address: "",
        oib: "",
        email: "",
        phone: "",
      }),
    ).toEqual({ name: "Ordinacija Proba", address: null, oib: null, email: null, phone: null });
    expect(
      ownClinicSchema.safeParse({ name: " ", address: "", oib: "", email: "", phone: "" }).success,
    ).toBe(false);
  });

  it("has no field for the kind: that is not the clinic's to say", () => {
    expect(Object.keys(ownClinicSchema.shape)).toEqual([
      "name",
      "address",
      "oib",
      "email",
      "phone",
    ]);
  });
});
