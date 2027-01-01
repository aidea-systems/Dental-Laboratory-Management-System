import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import messages from "@/messages/hr.json";
import {
  CLINIC_STATE_TONE,
  clinicJobState,
  isFinishedForClinic,
  isWaitingForClinic,
  describeJobEvent,
  isOpenInquiry,
  JOB_PRIORITIES,
  JOB_STATUS_TONE,
  jobPhaseName,
  PRIORITY_TONE,
  STAGE_STATUS_TONE,
} from "./labels";

describe("how far a job is, in words", () => {
  it("a finished job is finished, and a job being made names the stage it is at", () => {
    expect(jobPhaseName({ status: "done", stage: null })).toBe("Završeno");
    expect(jobPhaseName({ status: "started", stage: "Modelacija" })).toBe("U izradi: Modelacija");
    // A stage without a name to show, and a job waiting for a decision about a correction.
    expect(jobPhaseName({ status: "started", stage: null })).toBe("U izradi");
    expect(jobPhaseName({ status: "correction", stage: "Modelacija" })).toBe("Korekcija");
  });

  it("every job status has such a name", () => {
    expect(Object.keys(messages.jobs.phase).sort()).toEqual(
      [...Object.keys(JOB_STATUS_TONE), "stage"].sort(),
    );
  });
});

describe("names of statuses and priorities", () => {
  it("every job status, priority and stage status has both a name and a colour", () => {
    expect(Object.keys(messages.jobs.status).sort()).toEqual(Object.keys(JOB_STATUS_TONE).sort());
    expect(Object.keys(messages.jobs.priority).sort()).toEqual(Object.keys(PRIORITY_TONE).sort());
    expect(Object.keys(messages.stages.status).sort()).toEqual(
      Object.keys(STAGE_STATUS_TONE).sort(),
    );
  });

  it("job statuses are written the way the laboratory writes them (SRS 5.1)", () => {
    expect(messages.jobs.status).toEqual({
      inquiry: "UPIT",
      started: "ZAPOČETO",
      correction: "KOREKCIJA",
      done: "GOTOVO",
    });
  });

  it("priorities are offered from the usual one to the most pressing", () => {
    expect(JOB_PRIORITIES).toEqual(["normal", "high", "urgent"]);
  });
});

describe("describeJobEvent", () => {
  it("says what happened in one plain sentence", () => {
    expect(describeJobEvent("job.created", { number: "JOB-0001" })).toBe(t("jobs.history.created"));
    expect(describeJobEvent("job.patient_updated", {})).toBe(t("jobs.history.patientUpdated"));
    expect(describeJobEvent("job.stages_changed", { pending: 3 })).toBe(
      t("jobs.history.stagesChanged"),
    );
  });

  it("lists what was changed by name", () => {
    expect(describeJobEvent("job.updated", { fields: ["priority", "expected_date"] })).toBe(
      "Promijenjeno: prioritet, očekivani završetak.",
    );
  });

  it("names every field the database can report", () => {
    // The same names as in public.update_job and public.update_inquiry ("patient").
    const reported = [
      "dentist",
      "work_type",
      "description",
      "lab_instruction",
      "requested_date",
      "expected_date",
      "priority",
      "patient",
    ];
    expect(Object.keys(messages.jobs.history.fields).sort()).toEqual([...reported].sort());
    const sentence = describeJobEvent("job.updated", { fields: reported });
    for (const name of Object.values(messages.jobs.history.fields)) {
      expect(sentence).toContain(name);
    }
  });

  it("tells the story of an inquiry", () => {
    expect(describeJobEvent("inquiry.submitted", {})).toBe(t("jobs.history.inquirySubmitted"));
    expect(describeJobEvent("inquiry.info_requested", {})).toBe(
      t("jobs.history.inquiryInfoRequested"),
    );
    expect(describeJobEvent("inquiry.info_answered", {})).toBe(
      t("jobs.history.inquiryInfoAnswered"),
    );
    expect(describeJobEvent("inquiry.accepted", { stages: 6 })).toBe(
      t("jobs.history.inquiryAccepted"),
    );
    expect(describeJobEvent("inquiry.rejected", {})).toBe(t("jobs.history.inquiryRejected"));
  });

  it("says what the clinic changed in an inquiry, by name and never by value", () => {
    expect(describeJobEvent("inquiry.updated", { fields: ["work_type", "patient"] })).toBe(
      "Ordinacija je promijenila: vrsta rada, podaci o pacijentu.",
    );
    expect(describeJobEvent("inquiry.updated", { fields: [] })).toBe(
      t("jobs.history.inquiryUpdatedPlain"),
    );
    expect(describeJobEvent("inquiry.updated", null)).toBe(t("jobs.history.inquiryUpdatedPlain"));
  });

  it("tells a job of a partner laboratory in its words", () => {
    expect(
      describeJobEvent("inquiry.updated", { fields: ["dentist", "work_type"] }, "laboratory"),
    ).toBe("Partnerski laboratorij je promijenio: kontakt osoba, vrsta rada.");
    expect(describeJobEvent("inquiry.updated", { fields: ["dentist"] }, "clinic")).toBe(
      "Ordinacija je promijenila: doktor.",
    );
    // A sentence that names neither a clinic nor a doctor is the same for both.
    expect(describeJobEvent("job.created", null, "laboratory")).toBe(t("jobs.history.created"));
  });

  it("says what kind of file an entry is about, and never its name", () => {
    expect(describeJobEvent("file.added", { category: "stl", version: 1 })).toBe(
      "Dodana je STL datoteka.",
    );
    expect(describeJobEvent("file.added", { category: "photo", version: 1 })).toBe(
      "Dodana je fotografija.",
    );
    expect(describeJobEvent("file.version_added", { category: "stl", version: 3 })).toBe(
      "Dodana je verzija 3 STL datoteke.",
    );
    expect(describeJobEvent("file.shared", { category: "attachment" })).toBe(
      "Privitak je podijeljen s ordinacijom.",
    );
    expect(describeJobEvent("file.unshared", { category: "photo" })).toBe(
      "Fotografija više nije podijeljena s ordinacijom.",
    );
    expect(describeJobEvent("file.final_marked", { category: "stl", version: 2 })).toBe(
      "Verzija 2 STL datoteke označena je kao konačna.",
    );
    expect(describeJobEvent("file.final_unmarked", { category: "stl", version: 2 })).toBe(
      t("jobs.history.fileFinalUnmarked"),
    );
    // A kind this version does not know is still a sentence.
    expect(describeJobEvent("file.added", { category: "video" })).toBe("Dodan je privitak.");
    expect(describeJobEvent("file.added", null)).toBe("Dodan je privitak.");
  });

  it("describes production by the name of the stage, never by a person or a note", () => {
    expect(describeJobEvent("stage.taken", { stage: "Modelacija" })).toBe(
      "Preuzeta je faza „Modelacija“.",
    );
    expect(describeJobEvent("stage.taken_over", { stage: "Modelacija" })).toBe(
      "Faza „Modelacija“ preuzeta je od kolege.",
    );
    expect(describeJobEvent("stage.assigned", { stage: "Modelacija" })).toBe(
      "Faza „Modelacija“ dodijeljena je zaposleniku.",
    );
    expect(describeJobEvent("stage.reassigned", { stage: "Modelacija" })).toBe(
      "Faza „Modelacija“ premještena je drugom zaposleniku.",
    );
    expect(describeJobEvent("stage.released", { stage: "Modelacija" })).toBe(
      "Faza „Modelacija“ vraćena je među dostupne.",
    );
    expect(
      describeJobEvent("stage.completed", {
        stage: "Modelacija",
        next: "Glazura",
        handover: "queue",
      }),
    ).toBe("Završena je faza „Modelacija“. Slijedi „Glazura“.");
    expect(
      describeJobEvent("stage.completed", { stage: "Glazura", next: null, handover: "none" }),
    ).toBe("Završena je faza „Glazura“.");
    expect(describeJobEvent("job.completed", {})).toBe("Posao je gotov.");
    // An entry without its stage says nothing rather than half a sentence.
    for (const type of ["stage.taken", "stage.assigned", "stage.completed"]) {
      expect(describeJobEvent(type, { stage: 7 })).toBe(t("jobs.history.unknown"));
    }
  });

  it("copes with entries it does not understand, without showing anything technical", () => {
    expect(describeJobEvent("job.updated", { fields: ["nepoznato_polje"] })).toBe(
      t("jobs.history.updatedPlain"),
    );
    expect(describeJobEvent("job.updated", null)).toBe(t("jobs.history.updatedPlain"));
    expect(describeJobEvent("job.updated", ["priority"])).toBe(t("jobs.history.updatedPlain"));
    expect(describeJobEvent("stage.completed", {})).toBe(t("jobs.history.unknown"));
  });
});

describe("clinicJobState", () => {
  const open = { closedReason: null, needsInfo: false } as const;

  it("an inquiry waits for the laboratory, or for the clinic when a question is open", () => {
    expect(clinicJobState({ ...open, status: "inquiry" })).toBe("waiting");
    expect(clinicJobState({ ...open, status: "inquiry", needsInfo: true })).toBe("needsInfo");
  });

  it("a closed job says why it closed, whatever its status was", () => {
    expect(clinicJobState({ status: "inquiry", closedReason: "rejected", needsInfo: false })).toBe(
      "rejected",
    );
    expect(clinicJobState({ status: "started", closedReason: "cancelled", needsInfo: false })).toBe(
      "cancelled",
    );
  });

  it("an accepted job is in production, in correction or done", () => {
    expect(clinicJobState({ ...open, status: "started" })).toBe("inProduction");
    expect(clinicJobState({ ...open, status: "correction" })).toBe("correction");
    expect(clinicJobState({ ...open, status: "done" })).toBe("done");
  });

  it("a job whose prototype waits for the dentist says so, while it is in production", () => {
    expect(clinicJobState({ ...open, status: "started", awaitingApproval: true })).toBe(
      "awaitingApproval",
    );
    // A correction that waits for the laboratory comes before anything else.
    expect(clinicJobState({ ...open, status: "correction", awaitingApproval: true })).toBe(
      "correction",
    );
    expect(isWaitingForClinic("awaitingApproval")).toBe(true);
    expect(isWaitingForClinic("needsInfo")).toBe(true);
    expect(isWaitingForClinic("correction")).toBe(false);
    expect(isWaitingForClinic("inProduction")).toBe(false);
  });

  it("a finished job says where its delivery stands (SRS 13.1)", () => {
    const done = { ...open, status: "done" } as const;
    expect(clinicJobState({ ...done, deliveryStatus: "completed" })).toBe("done");
    expect(clinicJobState({ ...done, deliveryStatus: null })).toBe("done");
    expect(clinicJobState({ ...done, deliveryStatus: "ready_for_collection" })).toBe(
      "readyForCollection",
    );
    expect(clinicJobState({ ...done, deliveryStatus: "out_for_delivery" })).toBe("outForDelivery");
    expect(clinicJobState({ ...done, deliveryStatus: "delivered" })).toBe("delivered");
    // The delivery record of an earlier round says nothing about a job back in production.
    expect(clinicJobState({ ...open, status: "started", deliveryStatus: "delivered" })).toBe(
      "inProduction",
    );
    expect(clinicJobState({ ...open, status: "correction", deliveryStatus: "delivered" })).toBe(
      "correction",
    );
    // Work that waits to be collected asks something of the clinic.
    expect(isWaitingForClinic("readyForCollection")).toBe(true);
    expect(isWaitingForClinic("outForDelivery")).toBe(false);
    for (const state of ["done", "readyForCollection", "outForDelivery", "delivered"] as const) {
      expect(isFinishedForClinic(state)).toBe(true);
    }
    expect(isFinishedForClinic("inProduction")).toBe(false);
    expect(isFinishedForClinic("correction")).toBe(false);
  });

  it("every state has a name, an explanation and a colour", () => {
    const states = Object.keys(CLINIC_STATE_TONE).sort();
    expect(Object.keys(messages.dentist.jobs.state).sort()).toEqual(states);
    expect(Object.keys(messages.dentist.jobs.stateHint).sort()).toEqual(states);
  });
});

describe("describeJobEvent for delivery and the archive", () => {
  it("names the method and the status, never a person or a time", () => {
    expect(describeJobEvent("delivery.method_changed", { method: "courier" })).toBe(
      t("jobs.history.deliveryMethodChanged", { method: "Kurir" }),
    );
    expect(describeJobEvent("delivery.status_changed", { status: "ready_for_collection" })).toBe(
      t("jobs.history.deliveryStatusChanged", { status: "Spremno za preuzimanje" }),
    );
    expect(describeJobEvent("job.delivered", { method: "collection" })).toContain(
      "Doktor preuzima u laboratoriju",
    );
    expect(describeJobEvent("job.archived", {})).toBe(t("jobs.history.archived"));
    expect(describeJobEvent("job.restored", null)).toBe(t("jobs.history.restored"));
  });

  it("copes with details it does not know", () => {
    expect(describeJobEvent("delivery.method_changed", { method: "post" })).toBe(
      t("jobs.history.unknown"),
    );
    expect(describeJobEvent("delivery.status_changed", {})).toBe(t("jobs.history.unknown"));
    expect(() => describeJobEvent("job.delivered", null)).not.toThrow();
  });
});

describe("describeJobEvent for approvals and corrections", () => {
  it("says who decided: the dentist, or the laboratory for the dentist", () => {
    expect(describeJobEvent("prototype.ready", { stage: "Proba" })).toBe(
      "Prototip je poslan doktoru na odobrenje.",
    );
    expect(describeJobEvent("prototype.approved", { source: "portal" })).toBe(
      "Doktor je odobrio prototip.",
    );
    expect(describeJobEvent("prototype.approved", { source: "phone" })).toBe(
      "Prototip je odobren. Odobrenje doktora upisao je laboratorij.",
    );
    expect(describeJobEvent("correction.requested", { source: "portal" })).toBe(
      "Doktor je zatražio korekciju.",
    );
    expect(describeJobEvent("correction.requested", { source: "in_person" })).toBe(
      "Zatražena je korekcija. Zahtjev doktora upisao je laboratorij.",
    );
  });

  it("names the stage a job returns to, and never what was written", () => {
    expect(describeJobEvent("correction.returned", { stage: "Glazura" })).toBe(
      "Korekcija je prihvaćena. Posao se nastavlja od faze „Glazura“.",
    );
    expect(describeJobEvent("correction.returned", {})).toBe(
      t("jobs.history.correctionReturnedPlain"),
    );
    expect(describeJobEvent("correction.declined", { reason: "tajno" })).toBe(
      "Laboratorij nije prihvatio korekciju.",
    );
    expect(describeJobEvent("internal_file.added", { name: "pacijent.jpg" })).toBe(
      "Dodana je interna datoteka.",
    );
  });
});

describe("describeJobEvent for materials", () => {
  it("names the stage, never the material or the quantity", () => {
    expect(describeJobEvent("material.reversed", { stage: "Priprema" })).toBe(
      "Storniran je unos materijala na fazi „Priprema“.",
    );
    expect(describeJobEvent("material.added", { stage: "Priprema" })).toBe(
      "Dodan je utrošak materijala na fazi „Priprema“.",
    );
  });
});

describe("isOpenInquiry", () => {
  const inquiry = { status: "inquiry", closedReason: null, isArchived: false } as const;

  it("is true only until the laboratory decides", () => {
    expect(isOpenInquiry(inquiry)).toBe(true);
    expect(isOpenInquiry({ ...inquiry, status: "started" })).toBe(false);
    expect(isOpenInquiry({ ...inquiry, closedReason: "rejected" })).toBe(false);
    expect(isOpenInquiry({ ...inquiry, isArchived: true })).toBe(false);
  });
});
