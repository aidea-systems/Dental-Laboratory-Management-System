import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { clinicSchema, dentistSchema } from "./schemas";

describe("clinic form", () => {
  it("needs only a kind and a name; everything else is stored as empty", () => {
    expect(
      clinicSchema.parse({
        kind: "clinic",
        name: " Ordinacija Proba ",
        address: "",
        oib: "",
        email: "",
        phone: "",
      }),
    ).toEqual({
      kind: "clinic",
      name: "Ordinacija Proba",
      address: null,
      oib: null,
      email: null,
      phone: null,
    });
  });

  it("is a clinic or a partner laboratory, and nothing else", () => {
    const blank = { name: "Laboratorij Proba", address: "", oib: "", email: "", phone: "" };
    expect(clinicSchema.parse({ ...blank, kind: "laboratory" }).kind).toBe("laboratory");
    for (const kind of ["", "hospital", undefined]) {
      const result = clinicSchema.safeParse({ ...blank, kind });
      if (result.success) throw new Error("expected a failure");
      expect(fieldErrors(result.error)).toEqual({ kind: t("clinics.kindRequired") });
    }
  });

  it("checks the OIB and the e-mail address when they are filled in", () => {
    const result = clinicSchema.safeParse({
      kind: "clinic",
      name: "Ordinacija Proba",
      address: "Izmišljena ulica 1, Zagreb",
      oib: "12345678901",
      email: "nije-eposta",
      phone: "",
    });
    if (result.success) throw new Error("expected a failure");
    expect(fieldErrors(result.error)).toEqual({
      oib: t("validation.oib"),
      email: t("validation.email"),
    });
  });

  it("a missing name is an error", () => {
    const result = clinicSchema.safeParse({
      kind: "clinic",
      name: "",
      address: "",
      oib: "",
      email: "",
      phone: "",
    });
    if (result.success) throw new Error("expected a failure");
    expect(fieldErrors(result.error)).toEqual({ name: t("validation.required") });
  });
});

describe("dentist form", () => {
  it("a dentist without a login needs only a name (D13)", () => {
    expect(dentistSchema.parse({ fullName: "Doktor Proba", email: "", phone: "" })).toEqual({
      fullName: "Doktor Proba",
      email: null,
      phone: null,
    });
    expect(dentistSchema.safeParse({ fullName: "", email: "", phone: "" }).success).toBe(false);
  });
});
