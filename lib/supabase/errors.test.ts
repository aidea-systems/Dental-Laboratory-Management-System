import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n";
import { authErrorMessage, databaseErrorMessage, KNOWN_DATABASE_CODES } from "./errors";

afterEach(() => vi.restoreAllMocks());

describe("the codes raised by our database functions", () => {
  // Codes the application is not expected to meet. Each falls back to the neutral
  // sentence, and is logged, if it ever does.
  const NOT_SHOWN: Record<string, string> = {
    append_only: "a direct write to the audit log or the job history; no screen does that",
    counter_missing: "a number series that was never set up: a fault in a migration",
    owner_exists: "raised to `npm run setup:owner`, which prints its own message",
    token_invalid: "a malformed invitation hash; the application always sends a real one",
    value_required:
      "an empty setting, a yes/no left out of a file call, or a completed stage without the key of its request; no screen sends any of them",
    clinic_not_allowed: "a clinic on a staff invitation; the form does not offer one",
    phone_invalid: "the form refuses the same phone numbers before the call",
    backup_status_invalid: "raised to the backup script (`npm run backup`), never to a screen",
    backup_time_invalid: "raised to the backup script (`npm run backup`), never to a screen",
    laboratory_fixed:
      "a row or a person moved from one laboratory to another; no screen and no function does that",
    laboratory_required:
      "a row that would belong to no laboratory; while there is one laboratory everything belongs to it, and nothing can make a second one yet",
  };

  const migrations = path.resolve(__dirname, "..", "..", "supabase", "migrations");
  const raised = new Set<string>();
  for (const file of readdirSync(migrations)) {
    const sql = readFileSync(path.join(migrations, file), "utf8");
    for (const match of sql.matchAll(/raise exception '([a-z_]+)'/g))
      raised.add(match[1] as string);
  }

  it("all have a plain sentence, or a stated reason for not needing one", () => {
    expect(raised.size).toBeGreaterThan(20);
    const unexplained = [...raised].filter(
      (code) => !KNOWN_DATABASE_CODES.includes(code) && !(code in NOT_SHOWN),
    );
    expect(unexplained).toEqual([]);
  });

  it("the two lists hold nothing the database no longer raises", () => {
    const stale = [...KNOWN_DATABASE_CODES, ...Object.keys(NOT_SHOWN)].filter(
      (code) => !raised.has(code),
    );
    expect(stale).toEqual([]);
  });

  it("each sentence exists in the translation file", () => {
    for (const code of KNOWN_DATABASE_CODES) {
      const sentence = databaseErrorMessage({ message: code });
      expect(sentence, code).not.toBe(t("errors.generic"));
      expect(sentence, code).toMatch(/\s/);
    }
  });
});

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

  it("names the LOT that is short, with what is left and its unit (BUILD_PHASES 4.3)", () => {
    const details = JSON.stringify({
      material: "Cirkon disk",
      lot: "L-100",
      remaining: 4.5,
      unit: "g",
    });
    expect(databaseErrorMessage({ message: "lot_stock_too_low", details })).toBe(
      "Na LOT-u L-100 (Cirkon disk) nema dovoljno: preostalo je 4,5\u00a0g. Ništa nije spremljeno. Ispravite količinu ili odaberite drugi LOT.",
    );
    expect(
      databaseErrorMessage({
        message: "lot_expired",
        details: JSON.stringify({ material: "Cirkon disk", lot: "X1" }),
      }),
    ).toBe("LOT-u X1 (Cirkon disk) istekao je rok. Odaberite drugi LOT ili se javite vlasniku.");
    expect(
      databaseErrorMessage({
        message: "material_not_active",
        details: JSON.stringify({ material: "Akrilat" }),
      }),
    ).toBe("Materijal „Akrilat“ više nije u upotrebi. Odaberite drugi.");
  });

  it("falls back to the general sentence when the details are missing or unreadable", () => {
    const general = t("materials.errors.stockTooLow");
    expect(databaseErrorMessage({ message: "lot_stock_too_low" })).toBe(general);
    expect(databaseErrorMessage({ message: "lot_stock_too_low", details: "nije JSON" })).toBe(
      general,
    );
    expect(databaseErrorMessage({ message: "lot_stock_too_low", details: '"tekst"' })).toBe(
      general,
    );
    expect(
      databaseErrorMessage({ message: "lot_stock_too_low", details: JSON.stringify({ lot: 5 }) }),
    ).toBe(general);
    expect(general).toContain("Ništa nije spremljeno.");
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
    expect(authErrorMessage({ code: "user_already_exists" })).toBe(t("auth.accountExists"));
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
