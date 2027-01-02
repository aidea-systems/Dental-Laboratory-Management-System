import { describe, expect, it } from "vitest";
import {
  clearAllDrafts,
  clearDraft,
  draftKey,
  EMPTY_INQUIRY,
  isEmptyInquiry,
  loadDraft,
  parseDraft,
  saveDraft,
  type DraftStorage,
} from "./draft";

// Invented ids and an invented patient.
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const LAST_STEP = 2;
const NOW = Date.UTC(2026, 11, 28, 9, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const typed = {
  ...EMPTY_INQUIRY,
  workTypes: JSON.stringify([
    { workTypeId: "33333333-3333-4333-8333-333333333333", quantity: "2" },
  ]),
  description: "Krunica 16, cirkon, boja A2",
  patientName: "Pacijent Proba",
};

/** A stand-in for window.localStorage. */
function memoryStorage(): DraftStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const stored = (value: unknown) => JSON.stringify(value);

describe("saveDraft and loadDraft", () => {
  it("give back what was typed and the step the person was on", () => {
    const storage = memoryStorage();
    saveDraft(storage, USER, { values: typed, step: 1 });
    expect(loadDraft(storage, USER, LAST_STEP)).toEqual({ values: typed, step: 1 });
  });

  it("keep one draft per account: another person on the same device starts empty", () => {
    const storage = memoryStorage();
    saveDraft(storage, USER, { values: typed, step: 1 });
    expect(loadDraft(storage, OTHER, LAST_STEP)).toBeNull();
    expect(draftKey(USER)).not.toBe(draftKey(OTHER));
  });

  it("remove the draft when everything was deleted again", () => {
    const storage = memoryStorage();
    saveDraft(storage, USER, { values: typed, step: 1 });
    saveDraft(storage, USER, { values: { ...EMPTY_INQUIRY, description: "   " }, step: 0 });
    expect(storage.map.size).toBe(0);
  });

  it("do not break the form when the browser refuses to store anything", () => {
    const refusing: DraftStorage = {
      length: 0,
      key: () => {
        throw new Error("blocked");
      },
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => saveDraft(refusing, USER, { values: typed, step: 0 })).not.toThrow();
    expect(loadDraft(refusing, USER, LAST_STEP)).toBeNull();
    expect(() => clearDraft(refusing, USER)).not.toThrow();
    expect(() => clearAllDrafts(refusing)).not.toThrow();
  });
});

describe("parseDraft", () => {
  const good = { version: 2, savedAt: NOW - DAY, step: 1, values: typed };

  it("reads a draft of this version", () => {
    expect(parseDraft(stored(good), LAST_STEP, NOW)).toEqual({ values: typed, step: 1 });
  });

  it("ignores a draft older than 30 days", () => {
    expect(parseDraft(stored({ ...good, savedAt: NOW - 29 * DAY }), LAST_STEP, NOW)).not.toBeNull();
    expect(parseDraft(stored({ ...good, savedAt: NOW - 31 * DAY }), LAST_STEP, NOW)).toBeNull();
  });

  it("ignores what is not a draft", () => {
    for (const raw of [
      null,
      "",
      "{not json",
      "null",
      "5",
      stored([]),
      // A draft from before a job could have several kinds: its one kind is not a list.
      stored({ ...good, version: 1 }),
      stored({ ...good, version: 3 }),
      stored({ ...good, savedAt: "yesterday" }),
      stored({ ...good, values: null }),
      stored({ ...good, values: EMPTY_INQUIRY }),
    ]) {
      expect(parseDraft(raw, LAST_STEP, NOW), String(raw)).toBeNull();
    }
  });

  it("keeps only the fields of the form, as text, within their limits", () => {
    const draft = parseDraft(
      stored({
        ...good,
        values: { ...typed, patientName: "P".repeat(500), description: 7, extra: "x" },
      }),
      LAST_STEP,
      NOW,
    );
    expect(draft?.values.patientName).toHaveLength(160);
    expect(draft?.values.description).toBe("");
    expect(draft?.values).not.toHaveProperty("extra");
  });

  it("puts a step that does not exist back inside the form", () => {
    expect(parseDraft(stored({ ...good, step: 9 }), LAST_STEP, NOW)?.step).toBe(LAST_STEP);
    expect(parseDraft(stored({ ...good, step: -3 }), LAST_STEP, NOW)?.step).toBe(0);
    expect(parseDraft(stored({ ...good, step: 1.5 }), LAST_STEP, NOW)?.step).toBe(0);
    expect(parseDraft(stored({ ...good, step: "2" }), LAST_STEP, NOW)?.step).toBe(0);
  });
});

describe("clearing", () => {
  it("clearDraft removes one account's draft", () => {
    const storage = memoryStorage();
    saveDraft(storage, USER, { values: typed, step: 0 });
    saveDraft(storage, OTHER, { values: typed, step: 0 });
    clearDraft(storage, USER);
    expect(loadDraft(storage, USER, LAST_STEP)).toBeNull();
    expect(loadDraft(storage, OTHER, LAST_STEP)).not.toBeNull();
  });

  it("clearAllDrafts (log-out) removes every draft and nothing else", () => {
    const storage = memoryStorage();
    saveDraft(storage, USER, { values: typed, step: 0 });
    saveDraft(storage, OTHER, { values: typed, step: 2 });
    storage.setItem("something-else", "kept");
    clearAllDrafts(storage);
    expect([...storage.map.keys()]).toEqual(["something-else"]);
  });
});

describe("isEmptyInquiry", () => {
  it("counts spaces as nothing typed", () => {
    expect(isEmptyInquiry(EMPTY_INQUIRY)).toBe(true);
    expect(isEmptyInquiry({ ...EMPTY_INQUIRY, caseDescription: "  \n " })).toBe(true);
    expect(isEmptyInquiry({ ...EMPTY_INQUIRY, patientReference: "K-12" })).toBe(false);
  });
});
