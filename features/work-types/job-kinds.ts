import { t } from "@/lib/i18n";
import { z } from "@/lib/validation/zod";

// A job has one or several kinds of work, each with a quantity (the owner, 2027-01-02:
// "1 patient can need multiple vrsta radova"). A form sends them as one hidden field, the
// way a list of stages is sent; the database takes the first as the job's main kind and
// the whole list beside it.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string) => UUID.test(value);

/** The name of the hidden field in every form that has the list. */
export const KINDS_FIELD = "workTypes";

/** The limits of `private.read_work_types` and of `job_work_types`. */
export const MAX_JOB_KINDS = 20;
export const MAX_KIND_QUANTITY = 999;

/** A row of the form: what is chosen and what is typed, both as text. */
export interface KindRow {
  workTypeId: string;
  quantity: string;
}

/** A kind of a job, checked. */
export interface JobKind {
  workTypeId: string;
  quantity: number;
}

/** A kind of a job as it is read back, with its name. */
export interface NamedJobKind extends JobKind {
  name: string;
}

export const EMPTY_KIND_ROW: KindRow = { workTypeId: "", quantity: "1" };

/** The rows a form starts with: the job's own, or one row with nothing chosen. */
export function kindRows(kinds: JobKind[] | null | undefined, only?: string): KindRow[] {
  if (kinds && kinds.length > 0) {
    return kinds.map((kind) => ({ workTypeId: kind.workTypeId, quantity: String(kind.quantity) }));
  }
  return [{ ...EMPTY_KIND_ROW, workTypeId: only ?? "" }];
}

/**
 * The rows as the text a form or a draft keeps. A form nobody has touched keeps nothing,
 * so that an untouched draft is an empty one.
 */
export function writeKindRows(rows: KindRow[]): string {
  const [only] = rows;
  const untouched = rows.length === 1 && only?.workTypeId === "" && only.quantity === "1";
  return rows.length === 0 || untouched ? "" : JSON.stringify(rows);
}

/** The rows of a form that is shown again after an error, or nothing when it has none. */
export function readKindRows(raw: string | null | undefined): KindRow[] | null {
  if (!raw) return null;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length === 0) return null;
    return list.slice(0, MAX_JOB_KINDS).map((item) => {
      const row = (item ?? {}) as Record<string, unknown>;
      return {
        workTypeId: typeof row.workTypeId === "string" ? row.workTypeId : "",
        quantity: typeof row.quantity === "string" ? row.quantity : "1",
      };
    });
  } catch {
    return null;
  }
}

export type ParsedKinds = { ok: true; kinds: JobKind[] } | { ok: false; message: string };

/**
 * Reads the hidden field. A row with nothing chosen is the same as no row, so a person
 * who pressed "Dodaj vrstu rada" once too often is not stopped; a job without any kind,
 * a kind chosen twice and a quantity that is not a whole number from 1 are.
 */
export function parseJobKinds(raw: string): ParsedKinds {
  const rows = readKindRows(raw);
  if (!rows) return { ok: false, message: t("jobs.kinds.required") };

  const kinds: JobKind[] = [];
  for (const row of rows) {
    if (row.workTypeId === "") continue;
    if (!isUuid(row.workTypeId)) return { ok: false, message: t("jobs.kinds.required") };
    if (kinds.some((kind) => kind.workTypeId === row.workTypeId)) {
      return { ok: false, message: t("jobs.kinds.twice") };
    }
    const typed = row.quantity.trim();
    const quantity = /^\d{1,3}$/.test(typed) ? Number(typed) : 0;
    if (quantity < 1 || quantity > MAX_KIND_QUANTITY) {
      return { ok: false, message: t("jobs.kinds.quantityInvalid") };
    }
    kinds.push({ workTypeId: row.workTypeId, quantity });
  }
  if (kinds.length === 0) return { ok: false, message: t("jobs.kinds.required") };
  return { ok: true, kinds };
}

/** The hidden field in a form's schema: the checked list, or the sentence that says what is wrong. */
export const jobKindsField = z.string().transform((raw, context): JobKind[] => {
  const parsed = parseJobKinds(raw);
  if (parsed.ok) return parsed.kinds;
  context.addIssue({ code: "custom", message: parsed.message });
  return z.NEVER;
});

/** What the database functions take beside the first kind. */
export function kindsParam(kinds: JobKind[]): { work_type_id: string; quantity: number }[] {
  return kinds.map((kind) => ({ work_type_id: kind.workTypeId, quantity: kind.quantity }));
}

/** "Keramička krunica × 3": the quantity is said only when it is more than one. */
export function kindLabel(kind: { name: string; quantity: number }): string {
  return kind.quantity > 1 ? `${kind.name} × ${kind.quantity}` : kind.name;
}

/** A job's kinds as one text, as `private.job_work_label` writes them. */
export function workLabel(kinds: { name: string; quantity: number }[]): string {
  return kinds.map(kindLabel).join(", ");
}

/** The rows of `job_work_types` as a query embeds them with the kind's name. */
export interface KindRecord {
  work_type_id: string;
  position: number;
  quantity: number;
  work_type: { name: string } | null;
}

/** The text a query asks for to get a job's kinds: `kinds:${KINDS_SELECT}`. */
export const KINDS_SELECT =
  "job_work_types(work_type_id, position, quantity, work_type:work_types(name))";

/** A job's kinds in their order. */
export function kindsOf(records: KindRecord[] | null | undefined): NamedJobKind[] {
  return [...(records ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((record) => ({
      workTypeId: record.work_type_id,
      quantity: record.quantity,
      name: record.work_type?.name ?? "",
    }));
}
