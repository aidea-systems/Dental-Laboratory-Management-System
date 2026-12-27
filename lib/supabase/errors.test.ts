import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n";
import { authErrorMessage, databaseErrorMessage } from "./errors";

afterEach(() => vi.restoreAllMocks());

describe("databaseErrorMessage", () => {
  it("turns the codes of our own database functions into plain sentences", () => {
    expect(databaseErrorMessage({ message: "email_taken" })).toBe(t("invitations.emailTaken"));
    expect(databaseErrorMessage({ message: "cannot_change_self" })).toBe(
      t("users.cannotChangeSelf"),
    );
    expect(databaseErrorMessage({ message: "not_allowed", code: "42501" })).toBe(
      t("errors.notAllowed"),
    );
  });

  it("explains a refusal by the database's permission rules", () => {
    expect(
      databaseErrorMessage({ code: "42501", message: "permission denied for table profiles" }),
    ).toBe(t("errors.notAllowed"));
    expect(databaseErrorMessage({ code: "PGRST116", message: "0 rows" })).toBe(
      t("errors.notFoundRecord"),
    );
  });

  it("says the service is unavailable when the request never arrived", () => {
    expect(databaseErrorMessage({ message: "TypeError: fetch failed" })).toBe(
      t("errors.unavailable"),
    );
  });

  it("never shows a technical message; it is logged instead", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const technical = 'null value in column "name" violates not-null constraint';
    const message = databaseErrorMessage({ code: "23502", message: technical });
    expect(message).toBe(t("errors.generic"));
    expect(message).not.toContain("constraint");
    expect(log).toHaveBeenCalledOnce();
  });
});

describe("authErrorMessage", () => {
  it("gives the same answer for a wrong password and for a banned account", () => {
    const wrong = authErrorMessage({ code: "invalid_credentials", status: 400 });
    expect(wrong).toBe(t("auth.login.invalid"));
    expect(authErrorMessage({ code: "user_banned", status: 400 })).toBe(wrong);
  });

  it("explains known situations", () => {
    expect(authErrorMessage({ code: "user_already_exists" })).toBe(t("auth.register.exists"));
    expect(authErrorMessage({ code: "weak_password" })).toBe(t("auth.password.weak"));
    expect(authErrorMessage({ code: "same_password" })).toBe(t("auth.password.same"));
    expect(authErrorMessage({ code: "over_email_send_rate_limit" })).toBe(t("errors.rateLimited"));
    expect(authErrorMessage({ code: "something_new", status: 429 })).toBe(t("errors.rateLimited"));
    expect(authErrorMessage({ name: "AuthRetryableFetchError", message: "" })).toBe(
      t("errors.unavailable"),
    );
  });

  it("falls back to a neutral sentence and logs the rest", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(authErrorMessage({ code: "unexpected_failure", status: 500, message: "boom" })).toBe(
      t("errors.generic"),
    );
    expect(log).toHaveBeenCalledOnce();
  });
});
