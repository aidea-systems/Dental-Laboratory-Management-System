import {
  isUntouchedMaterials,
  NO_MATERIALS_CHOSEN,
  readStageMaterials,
  type StageMaterials,
} from "@/features/materials/stage-materials";
import { isHandoverChoice, NOTE_MAX_LENGTH, STAGE_FOR_ALL, type HandoverChoice } from "./schemas";

// The "Završi fazu" form before it is sent (BUILD_PHASES Phase 5: "an unsent completion
// form must survive a page refresh").
//
// It is kept in the browser, on the device it was typed on, under the ids of the account
// and of the stage. With it goes the key of the request: the same form sent twice, by a
// double tap or after a lost answer, completes the stage once (BUILD_PHASES 4.3).
//
// A draft holds a production note and the materials chosen, never anything about a patient. It is removed when
// the stage is completed and when the person logs out, and ignored after 7 days.

export interface CompletionValues {
  note: string;
  handover: HandoverChoice;
  /** The colleague chosen for the next stage, when `handover` is "person". */
  nextAssigneeId: string;
  /** What the stage used, or that it used nothing (Phase 6). */
  materials: StageMaterials;
  /**
   * On a job with several kinds of work: the kind this stage was for, `ALL_KINDS` for a
   * stage of the whole job, or nothing while neither is chosen.
   */
  stageKind: string;
}

/** "Sve vrste radova": the stage was for the whole job. */
export const ALL_KINDS = STAGE_FOR_ALL;

export interface CompletionDraft {
  /** The idempotency key the form will be sent with. */
  requestId: string;
  values: CompletionValues;
}

export const EMPTY_COMPLETION: CompletionValues = {
  note: "",
  handover: "queue",
  nextAssigneeId: "",
  materials: NO_MATERIALS_CHOSEN,
  stageKind: "",
};

const PREFIX = "dental-lab.stage-draft.";
const VERSION = 1;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the functions below need of `window.localStorage`. */
export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function stageDraftKey(userId: string, stageId: string): string {
  return `${PREFIX}${userId}.${stageId}`;
}

/** Nothing typed and nothing chosen: there is nothing worth keeping. */
export function isUntouched(values: CompletionValues): boolean {
  return (
    values.note.trim() === "" &&
    values.handover === EMPTY_COMPLETION.handover &&
    values.nextAssigneeId === "" &&
    values.stageKind === "" &&
    isUntouchedMaterials(values.materials)
  );
}

/**
 * Reads what was stored. Anything that is not a draft of this version, is too old or was
 * tampered with gives null: the form then simply starts empty, with a new key.
 */
export function parseStageDraft(raw: string | null, now = Date.now()): CompletionDraft | null {
  if (!raw) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof stored !== "object" || stored === null) return null;
  const { version, savedAt, requestId, values } = stored as Record<string, unknown>;
  if (version !== VERSION || typeof savedAt !== "number" || now - savedAt > MAX_AGE_MS) return null;
  if (typeof requestId !== "string" || !UUID.test(requestId)) return null;
  if (typeof values !== "object" || values === null) return null;

  const { note, handover, nextAssigneeId, materials, stageKind } = values as Record<
    string,
    unknown
  >;
  const result: CompletionValues = {
    note: typeof note === "string" ? note.slice(0, NOTE_MAX_LENGTH) : "",
    handover: isHandoverChoice(handover) ? handover : EMPTY_COMPLETION.handover,
    nextAssigneeId:
      typeof nextAssigneeId === "string" && UUID.test(nextAssigneeId) ? nextAssigneeId : "",
    // A draft written before materials existed has none: nothing is chosen yet.
    materials: readStageMaterials(materials),
    // A draft written before a stage could say its kind has none.
    stageKind:
      typeof stageKind === "string" && (stageKind === ALL_KINDS || UUID.test(stageKind))
        ? stageKind
        : "",
  };
  if (isUntouched(result)) return null;
  return { requestId, values: result };
}

/** Keeps the draft, or removes it when nothing is typed. A full or blocked storage is not an error. */
export function saveStageDraft(
  storage: DraftStorage,
  userId: string,
  stageId: string,
  draft: CompletionDraft,
  now = Date.now(),
): void {
  try {
    if (isUntouched(draft.values)) {
      storage.removeItem(stageDraftKey(userId, stageId));
      return;
    }
    storage.setItem(
      stageDraftKey(userId, stageId),
      JSON.stringify({
        version: VERSION,
        savedAt: now,
        requestId: draft.requestId,
        values: draft.values,
      }),
    );
  } catch {
    // Private browsing or a full storage: the form still works, only the draft is not kept.
  }
}

export function clearStageDraft(storage: DraftStorage, userId: string, stageId: string): void {
  try {
    storage.removeItem(stageDraftKey(userId, stageId));
  } catch {
    // Nothing to do: see saveStageDraft.
  }
}

/** At log-out: the drafts of every account that used this browser. */
export function clearAllStageDrafts(storage: DraftStorage): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Nothing to do: see saveStageDraft.
  }
}
