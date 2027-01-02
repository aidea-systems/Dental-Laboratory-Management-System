// The draft of an inquiry a dentist has started and not yet sent (BUILD_PHASES Phase 4:
// "the draft is kept if the page closes").
//
// It is kept in the browser, on the device it was typed on, under the id of the account:
// an inquiry has no row in the database until it is sent, because that is when it gets its
// number (BUILD_PHASES 4.6). Only text is kept. Files cannot be: they are added to the
// inquiry once it exists.
//
// A draft can hold a patient's name, so it does not outlive the session it belongs to: it
// is removed when the inquiry is sent and when the person logs out, and ignored after 30
// days.

/** The fields of the form, by the names the form sends them under. */
/** `workTypes` is the list of kinds as the form sends it (features/work-types/job-kinds.ts). */
export const INQUIRY_FIELDS = [
  "workTypes",
  "requestedDate",
  "description",
  "patientName",
  "patientReference",
  "caseDescription",
] as const;

export type InquiryField = (typeof INQUIRY_FIELDS)[number];
export type InquiryValues = Record<InquiryField, string>;

export const EMPTY_INQUIRY: InquiryValues = {
  workTypes: "",
  requestedDate: "",
  description: "",
  patientName: "",
  patientReference: "",
  caseDescription: "",
};

/** The same limits as the form and the database, so a damaged draft cannot exceed them. */
const MAX_LENGTH: Record<InquiryField, number> = {
  // Twenty kinds at most, each about seventy characters.
  workTypes: 2000,
  requestedDate: 20,
  description: 4000,
  patientName: 160,
  patientReference: 80,
  caseDescription: 4000,
};

export interface InquiryDraft {
  values: InquiryValues;
  /** The step the person was on, counted from 0. */
  step: number;
}

const PREFIX = "dental-lab.inquiry-draft.";
// 2: the kinds of work are a list (a draft of version 1 held one kind, under another name).
const VERSION = 2;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** What the functions below need of `window.localStorage`. */
export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function draftKey(userId: string): string {
  return `${PREFIX}${userId}`;
}

export function isEmptyInquiry(values: InquiryValues): boolean {
  return INQUIRY_FIELDS.every((field) => values[field].trim() === "");
}

/**
 * Reads what was stored. Anything that is not a draft of this version, is too old or was
 * tampered with gives null: the form then simply starts empty.
 */
export function parseDraft(
  raw: string | null,
  lastStep: number,
  now = Date.now(),
): InquiryDraft | null {
  if (!raw) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof stored !== "object" || stored === null) return null;
  const { version, savedAt, step, values } = stored as Record<string, unknown>;
  if (version !== VERSION || typeof savedAt !== "number" || now - savedAt > MAX_AGE_MS) return null;
  if (typeof values !== "object" || values === null) return null;

  const result = { ...EMPTY_INQUIRY };
  for (const field of INQUIRY_FIELDS) {
    const value = (values as Record<string, unknown>)[field];
    if (typeof value === "string") result[field] = value.slice(0, MAX_LENGTH[field]);
  }
  if (isEmptyInquiry(result)) return null;

  const wholeStep = typeof step === "number" && Number.isInteger(step) ? step : 0;
  return { values: result, step: Math.min(Math.max(wholeStep, 0), lastStep) };
}

/** Keeps the draft, or removes it when nothing is typed. A full or blocked storage is not an error. */
export function saveDraft(
  storage: DraftStorage,
  userId: string,
  draft: InquiryDraft,
  now = Date.now(),
): void {
  try {
    if (isEmptyInquiry(draft.values)) {
      storage.removeItem(draftKey(userId));
      return;
    }
    storage.setItem(
      draftKey(userId),
      JSON.stringify({ version: VERSION, savedAt: now, step: draft.step, values: draft.values }),
    );
  } catch {
    // Private browsing or a full storage: the form still works, only the draft is not kept.
  }
}

export function loadDraft(
  storage: DraftStorage,
  userId: string,
  lastStep: number,
): InquiryDraft | null {
  try {
    return parseDraft(storage.getItem(draftKey(userId)), lastStep);
  } catch {
    return null;
  }
}

export function clearDraft(storage: DraftStorage, userId: string): void {
  try {
    storage.removeItem(draftKey(userId));
  } catch {
    // Nothing to do: see saveDraft.
  }
}

/** At log-out: the drafts of every account that used this browser. */
export function clearAllDrafts(storage: DraftStorage): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Nothing to do: see saveDraft.
  }
}
