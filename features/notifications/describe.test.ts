import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { describeNotification } from "./describe";

describe("describeNotification", () => {
  it("names the dentist who is waiting", () => {
    expect(describeNotification("dentist_pending", { full_name: "Doktor Proba" })).toBe(
      "Doktor Proba čeka odobrenje računa.",
    );
  });

  it("describes the other Phase 1 notifications", () => {
    expect(describeNotification("account_approved", {})).toBe(
      t("notifications.types.accountApproved"),
    );
    expect(describeNotification("invitation_accepted", { full_name: "Ana Proba" })).toContain(
      "Ana Proba",
    );
  });

  it("copes with a payload that is not what it expects", () => {
    for (const payload of [null, "text", 5, ["a"], { full_name: 7 }, {}]) {
      expect(() => describeNotification("dentist_pending", payload)).not.toThrow();
    }
  });

  it("gives a type from a newer version a neutral sentence, not a blank row", () => {
    expect(describeNotification("something_from_phase_9", { a: 1 })).toBe(
      t("notifications.types.unknown"),
    );
    expect(t("notifications.types.unknown").length).toBeGreaterThan(0);
  });
});
