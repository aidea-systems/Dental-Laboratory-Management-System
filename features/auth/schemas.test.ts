import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { acceptInvitationSchema, loginSchema, newPasswordSchema } from "./schemas";

// Nobody registers by themselves any more (2026-12-31): an account begins with an
// invitation, and this is the form the invited person fills in.
const accepting = {
  fullName: "Doktor Proba",
  phone: "",
  password: "Probna-lozinka-1",
  passwordConfirm: "Probna-lozinka-1",
};

describe("the form of an invited person", () => {
  it("accepts a filled-in form and tidies the values", () => {
    expect(acceptInvitationSchema.parse(accepting)).toMatchObject({
      fullName: "Doktor Proba",
      phone: null,
    });
  });

  it("drops anything it does not know, such as a role sent by a hand-made request", () => {
    const parsed = acceptInvitationSchema.parse({ ...accepting, role: "owner", status: "active" });
    expect(Object.keys(parsed).sort()).toEqual(
      ["fullName", "password", "passwordConfirm", "phone"].sort(),
    );
  });

  it("reports two different passwords on the repeated field", () => {
    const result = acceptInvitationSchema.safeParse({ ...accepting, passwordConfirm: "drugo" });
    if (result.success) throw new Error("expected a failure");
    expect(fieldErrors(result.error)).toEqual({ passwordConfirm: t("auth.password.mismatch") });
  });

  it("needs a name and a long enough password", () => {
    const result = acceptInvitationSchema.safeParse({
      fullName: " ",
      phone: "",
      password: "kratka",
      passwordConfirm: "kratka",
    });
    if (result.success) throw new Error("expected a failure");
    expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(["fullName", "password"].sort());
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
