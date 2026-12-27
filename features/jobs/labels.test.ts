import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import messages from "@/messages/hr.json";
import {
  describeJobEvent,
  JOB_PRIORITIES,
  JOB_STATUS_TONE,
  PRIORITY_TONE,
  STAGE_STATUS_TONE,
} from "./labels";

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
    // The same names as in public.update_job.
    const reported = [
      "dentist",
      "work_type",
      "description",
      "lab_instruction",
      "requested_date",
      "expected_date",
      "priority",
    ];
    expect(Object.keys(messages.jobs.history.fields).sort()).toEqual([...reported].sort());
    const sentence = describeJobEvent("job.updated", { fields: reported });
    for (const name of Object.values(messages.jobs.history.fields)) {
      expect(sentence).toContain(name);
    }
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

  it("copes with entries it does not understand, without showing anything technical", () => {
    expect(describeJobEvent("job.updated", { fields: ["nepoznato_polje"] })).toBe(
      t("jobs.history.updatedPlain"),
    );
    expect(describeJobEvent("job.updated", null)).toBe(t("jobs.history.updatedPlain"));
    expect(describeJobEvent("job.updated", ["priority"])).toBe(t("jobs.history.updatedPlain"));
    expect(describeJobEvent("stage.completed", {})).toBe(t("jobs.history.unknown"));
  });
});
