import { describe, expect, it } from "vitest";
import {
  ALL_KINDS,
  clearAllStageDrafts,
  clearStageDraft,
  EMPTY_COMPLETION,
  isUntouched,
  parseStageDraft,
  saveStageDraft,
  stageDraftKey,
  type DraftStorage,
} from "./draft";

// Invented ids.
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "22222222-2222-4222-8222-222222222222";
const STAGE = "33333333-3333-4333-8333-333333333333";
const OTHER_STAGE = "44444444-4444-4444-8444-444444444444";
const REQUEST = "55555555-5555-4555-8555-555555555555";
const COLLEAGUE = "66666666-6666-4666-8666-666666666666";
const NOW = Date.UTC(2026, 11, 28, 9, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const typed = { ...EMPTY_COMPLETION, note: "Modeli izliveni, artikulirano." };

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

const stored = (storage: DraftStorage, user = USER, stage = STAGE) =>
  storage.getItem(stageDraftKey(user, stage));

describe("the draft of a completion form", () => {
  it("comes back as it was typed, with the key of its request", () => {
    const storage = memoryStorage();
    const values = {
      note: "Krunica glazirana.",
      handover: "person" as const,
      nextAssigneeId: COLLEAGUE,
      materials: {
        none: false,
        rows: [{ materialId: COLLEAGUE, lotId: STAGE, quantity: "2,5" }],
      },
      stageKind: OTHER_STAGE,
    };
    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values }, NOW);

    expect(parseStageDraft(stored(storage), NOW + 1000)).toEqual({ requestId: REQUEST, values });
  });

  it("keeps the kind of work the stage was for, and nothing it does not know", () => {
    const storage = memoryStorage();
    const read = (stageKind: unknown) => {
      saveStageDraft(
        storage,
        USER,
        STAGE,
        { requestId: REQUEST, values: { ...typed, stageKind: stageKind as string } },
        NOW,
      );
      return parseStageDraft(stored(storage), NOW + 1000)?.values.stageKind;
    };
    expect(read(ALL_KINDS)).toBe(ALL_KINDS);
    expect(read(OTHER_STAGE)).toBe(OTHER_STAGE);
    expect(read("something else")).toBe("");
    expect(read(7)).toBe("");
    // A choice alone is worth keeping.
    expect(isUntouched({ ...EMPTY_COMPLETION, stageKind: ALL_KINDS })).toBe(false);
  });

  it("is kept per account and per stage", () => {
    const storage = memoryStorage();
    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values: typed }, NOW);

    expect(stored(storage, OTHER_USER)).toBeNull();
    expect(stored(storage, USER, OTHER_STAGE)).toBeNull();
    expect(stageDraftKey(USER, STAGE)).toContain(USER);
    expect(stageDraftKey(USER, STAGE)).toContain(STAGE);
  });

  it("keeps a choice even when no note is typed yet, and nothing when nothing was touched", () => {
    const storage = memoryStorage();
    const chosen = { ...EMPTY_COMPLETION, handover: "self" as const };
    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values: chosen }, NOW);
    expect(parseStageDraft(stored(storage), NOW)?.values.handover).toBe("self");

    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values: EMPTY_COMPLETION }, NOW);
    expect(stored(storage)).toBeNull();
    expect(isUntouched(EMPTY_COMPLETION)).toBe(true);
    expect(isUntouched({ ...EMPTY_COMPLETION, note: "  " })).toBe(true);
    expect(isUntouched(typed)).toBe(false);
  });

  it("is ignored after a week", () => {
    const storage = memoryStorage();
    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values: typed }, NOW);

    expect(parseStageDraft(stored(storage), NOW + 6 * DAY)).not.toBeNull();
    expect(parseStageDraft(stored(storage), NOW + 8 * DAY)).toBeNull();
  });

  it("gives nothing for anything that is not a draft", () => {
    const draft = (change: Record<string, unknown>) =>
      JSON.stringify({ version: 1, savedAt: NOW, requestId: REQUEST, values: typed, ...change });

    for (const raw of [
      null,
      "",
      "not json",
      "5",
      "null",
      "[]",
      draft({ version: 2 }),
      draft({ savedAt: "yesterday" }),
      draft({ requestId: "not-a-key" }),
      draft({ requestId: undefined }),
      draft({ values: null }),
      draft({ values: { note: 7 } }),
    ]) {
      expect(parseStageDraft(raw, NOW), String(raw)).toBeNull();
    }
  });

  it("repairs what was tampered with instead of trusting it", () => {
    const raw = JSON.stringify({
      version: 1,
      savedAt: NOW,
      requestId: REQUEST,
      values: { note: "a".repeat(5000), handover: "everybody", nextAssigneeId: "<script>" },
    });
    const draft = parseStageDraft(raw, NOW);

    expect(draft?.values.note).toHaveLength(4000);
    expect(draft?.values.handover).toBe("queue");
    expect(draft?.values.nextAssigneeId).toBe("");
  });

  it("is removed when the stage is completed, and all of them at log-out", () => {
    const storage = memoryStorage();
    saveStageDraft(storage, USER, STAGE, { requestId: REQUEST, values: typed }, NOW);
    saveStageDraft(storage, USER, OTHER_STAGE, { requestId: REQUEST, values: typed }, NOW);
    saveStageDraft(storage, OTHER_USER, STAGE, { requestId: REQUEST, values: typed }, NOW);
    storage.setItem("something-else", "kept");

    clearStageDraft(storage, USER, STAGE);
    expect(stored(storage)).toBeNull();
    expect(stored(storage, USER, OTHER_STAGE)).not.toBeNull();

    clearAllStageDrafts(storage);
    expect([...storage.map.keys()]).toEqual(["something-else"]);
  });

  it("does not break the form when the browser refuses storage", () => {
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

    expect(() =>
      saveStageDraft(refusing, USER, STAGE, { requestId: REQUEST, values: typed }),
    ).not.toThrow();
    expect(() => clearStageDraft(refusing, USER, STAGE)).not.toThrow();
    expect(() => clearAllStageDrafts(refusing)).not.toThrow();
  });
});
