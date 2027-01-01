import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { clinicSchema, dentistSchema, openClinicSchema } from "./schemas";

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

describe("the administrator's form: a clinic with its first person", () => {
  const filled = {
    kind: "laboratory",
    name: "Laboratorij Partner",
    address: "",
    oib: "",
    email: "",
    phone: "",
    personName: " Kontakt Osoba ",
    personEmail: " Kontakt@lab.test ",
    personPhone: "",
  };

  it("takes the clinic's details and the person the invitation goes to", () => {
    expect(openClinicSchema.parse(filled)).toMatchObject({
      kind: "laboratory",
      name: "Laboratorij Partner",
      personName: "Kontakt Osoba",
      personPhone: null,
    });
    expect(openClinicSchema.parse(filled).personEmail.toLowerCase()).toBe("kontakt@lab.test");
  });

  it("is refused without the person's name or address, each with a sentence", () => {
    const result = openClinicSchema.safeParse({ ...filled, personName: "", personEmail: "nije" });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors(result.error);
    expect(errors.personName).toBe(t("validation.required"));
    expect(errors.personEmail).toBe(t("validation.email"));
  });
});
