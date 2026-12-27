import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { clinicSchema, dentistSchema } from "./schemas";

describe("clinic form", () => {
  it("needs only a name; everything else is stored as empty", () => {
    expect(
      clinicSchema.parse({
        name: " Ordinacija Proba ",
        address: "",
        oib: "",
        email: "",
        phone: "",
      }),
    ).toEqual({ name: "Ordinacija Proba", address: null, oib: null, email: null, phone: null });
  });

  it("checks the OIB and the e-mail address when they are filled in", () => {
    const result = clinicSchema.safeParse({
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
    const result = clinicSchema.safeParse({ name: "", address: "", oib: "", email: "", phone: "" });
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
