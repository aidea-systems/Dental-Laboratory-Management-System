import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { loginSchema, newPasswordSchema, registrationSchema } from "./schemas";

const registration = {
  fullName: "Doktor Proba",
  email: "Doktor.Proba@Lab.Test",
  phone: "",
  clinicName: "Ordinacija Proba",
  password: "Probna-lozinka-1",
  passwordConfirm: "Probna-lozinka-1",
};

describe("registration form", () => {
  it("accepts a filled-in form and tidies the values", () => {
    expect(registrationSchema.parse(registration)).toMatchObject({
      email: "doktor.proba@lab.test",
      phone: null,
      clinicName: "Ordinacija Proba",
    });
  });

  it("drops anything it does not know, such as a role sent by a hand-made request", () => {
    const parsed = registrationSchema.parse({ ...registration, role: "owner", status: "active" });
    expect(Object.keys(parsed).sort()).toEqual(
      ["clinicName", "email", "fullName", "password", "passwordConfirm", "phone"].sort(),
    );
  });

  it("reports two different passwords on the repeated field", () => {
    const result = registrationSchema.safeParse({ ...registration, passwordConfirm: "drugo" });
    if (result.success) throw new Error("expected a failure");
    expect(fieldErrors(result.error)).toEqual({ passwordConfirm: t("auth.password.mismatch") });
  });

  it("needs a name, a clinic, an e-mail address and a long enough password", () => {
    const result = registrationSchema.safeParse({
      fullName: " ",
      email: "nije-eposta",
      phone: "",
      clinicName: "",
      password: "kratka",
      passwordConfirm: "kratka",
    });
    if (result.success) throw new Error("expected a failure");
    expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(
      ["clinicName", "email", "fullName", "password"].sort(),
    );
  });
});

describe("login and new password forms", () => {
  it("login does not judge the length of an existing password", () => {
    expect(loginSchema.safeParse({ email: "ana@lab.test", password: "abc" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "ana@lab.test", password: "" }).success).toBe(false);
  });

  it("a new password must be long enough and typed the same twice", () => {
    expect(
      newPasswordSchema.safeParse({ password: "Nova-lozinka-1", passwordConfirm: "Nova-lozinka-1" })
        .success,
    ).toBe(true);
    expect(
      newPasswordSchema.safeParse({ password: "kratka", passwordConfirm: "kratka" }).success,
    ).toBe(false);
    expect(
      newPasswordSchema.safeParse({ password: "Nova-lozinka-1", passwordConfirm: "Nova-lozinka-2" })
        .success,
    ).toBe(false);
  });
});
