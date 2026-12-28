import { describe, expect, it } from "vitest";
import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import { errorState, fieldErrors, formValues, invalidState, successState } from "./form-state";

const schema = z.object({
  name: z
    .string()
    .min(2, "too short")
    .regex(/^[a-z]+$/, "letters only"),
  age: z.number({ error: "a number" }),
});

describe("form state", () => {
  it("keeps the first problem of each field", () => {
    const result = schema.safeParse({ name: "1", age: "x" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error)).toEqual({ name: "too short", age: "a number" });
  });

  it("an invalid form gets one plain sentence, the field errors and what was typed", () => {
    const result = schema.safeParse({ name: "", age: 1 });
    if (result.success) throw new Error("expected a failure");
    expect(invalidState(result.error, { name: "" })).toEqual({
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: { name: "too short" },
      values: { name: "" },
    });
  });

  it("builds error and success states", () => {
    expect(errorState("Nije uspjelo.", { a: "1" })).toEqual({
      status: "error",
      message: "Nije uspjelo.",
      values: { a: "1" },
    });
    expect(successState("Spremljeno.", { id: 1 })).toEqual({
      status: "success",
      message: "Spremljeno.",
      data: { id: 1 },
    });
  });

  it("never sends a password, a file or React's own fields back to the page", () => {
    const form = new FormData();
    form.set("email", "ana@lab.test");
    form.set("password", "tajna");
    form.set("passwordConfirm", "tajna");
    form.set("currentPassword", "stara");
    form.set("$ACTION_ID_abc", "1");
    form.set("photo", new File(["x"], "x.png"));
    expect(formValues(form)).toEqual({ email: "ana@lab.test" });
  });
});
