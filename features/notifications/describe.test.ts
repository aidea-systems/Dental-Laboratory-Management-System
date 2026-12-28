import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { describeNotification, materialNotificationPath } from "./describe";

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

  it("tells the owner about a new inquiry: number, clinic and dentist", () => {
    expect(
      describeNotification("inquiry_new", {
        number: "JOB-0042",
        clinic: "Ordinacija Proba",
        dentist: "dr. Iva Proba",
      }),
    ).toBe("Novi upit JOB-0042: Ordinacija Proba, dr. Iva Proba.");
    expect(
      describeNotification("inquiry_info_answered", {
        number: "JOB-0042",
        clinic: "Ordinacija Proba",
        dentist: "dr. Iva Proba",
      }),
    ).toBe("Ordinacija Ordinacija Proba odgovorila je na vaše pitanje o upitu JOB-0042.");
  });

  it("tells the dentist what the laboratory decided, by the number of the inquiry", () => {
    for (const type of ["inquiry_accepted", "inquiry_rejected", "inquiry_info_requested"]) {
      const sentence = describeNotification(type, { number: "JOB-0042" });
      expect(sentence).toContain("JOB-0042");
      expect(sentence).not.toBe(t("notifications.types.unknown"));
    }
  });

  it("tells an employee about a stage: the job, the stage and the colleague", () => {
    const payload = { number: "JOB-0042", stage: "Modelacija", from: "Ana Proba", by: "Ana Proba" };
    expect(describeNotification("stage_assigned", payload)).toBe(
      "Dodijeljena vam je faza „Modelacija“ na poslu JOB-0042.",
    );
    expect(describeNotification("stage_handed_over", payload)).toBe(
      "Ana Proba vam je predao/la fazu „Modelacija“ na poslu JOB-0042.",
    );
    expect(describeNotification("stage_reassigned", payload)).toBe(
      "Faza „Modelacija“ na poslu JOB-0042 više nije kod vas.",
    );
    expect(describeNotification("stage_taken_over", payload)).toBe(
      "Ana Proba je preuzeo/la vašu fazu „Modelacija“ na poslu JOB-0042.",
    );
  });

  it("tells the owner about materials: what an employee added, and what is running low", () => {
    const id = "3f2b8c1e-5a7d-4e9f-8b1a-2c3d4e5f6a7b";
    const payload = { material: "Cirkon disk", lot: "L-100", material_id: id };
    expect(describeNotification("material_needs_review", payload)).toBe(
      "Zaposlenik je dodao novi materijal „Cirkon disk“. Pregledajte ga.",
    );
    expect(describeNotification("lot_needs_review", payload)).toBe(
      "Zaposlenik je dodao LOT L-100 za materijal „Cirkon disk“. Pregledajte ga.",
    );
    expect(describeNotification("material_low_stock", payload)).toBe(
      "Materijala „Cirkon disk“ ima manje od najmanje zalihe.",
    );
    // No price is ever part of a notification (BUILD_PHASES 3.4).
    for (const type of ["material_needs_review", "lot_needs_review", "material_low_stock"]) {
      expect(describeNotification(type, payload)).not.toContain("€");
    }

    expect(materialNotificationPath("material_needs_review", payload)).toBe(
      "/vlasnik/materijali/pregled",
    );
    expect(materialNotificationPath("lot_needs_review", payload)).toBe(
      "/vlasnik/materijali/pregled",
    );
    expect(materialNotificationPath("material_low_stock", payload)).toBe(
      `/vlasnik/materijali/${id}`,
    );
    // An address is built only from an id that looks like one.
    expect(materialNotificationPath("material_low_stock", { material_id: "../korisnici" })).toBe(
      null,
    );
    expect(materialNotificationPath("stage_assigned", payload)).toBe(null);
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
