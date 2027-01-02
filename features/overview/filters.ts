import type { JobPriority, JobStatus } from "@/features/jobs/labels";

// The owner's list of jobs is driven by the address: every filter, the search, the order
// and the page are query parameters, so a number on the dashboard can link to exactly the
// list it counts (SRS 16.1, 16.3) and a list can be bookmarked or sent to a colleague.
//
// The parameters are Croatian, like the paths. Anything that is not understood is ignored:
// a hand-edited address never breaks the page.

export const PAGE_SIZE = 50;

/** "production" is both statuses of a job that is being made: ZAPOČETO and KOREKCIJA. */
export type StatusFilter = "production" | "started" | "correction" | "done";
export type DueFilter = "overdue" | "soon" | "none";
export type DeliveryFilter = "waiting" | "delivered";

export const SORT_KEYS = [
  "default",
  "number",
  "patient",
  "clinic",
  "dentist",
  "work_type",
  "status",
  "stage",
  "assignee",
  "deadline",
  "priority",
  "received",
  "archived",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface JobFilters {
  query: string;
  status: StatusFilter | null;
  clinicId: string | null;
  workTypeId: string | null;
  assigneeId: string | null;
  priority: JobPriority | null;
  due: DueFilter | null;
  /** D22: the name of a stage without case, extra spaces and marks. */
  stageKey: string | null;
  delivery: DeliveryFilter | null;
  /** Jobs finished since the first day of this month. */
  completedThisMonth: boolean;
  sort: SortKey;
  descending: boolean;
  /** Starts at 1. */
  page: number;
}

export const NO_FILTERS: JobFilters = {
  query: "",
  status: null,
  clinicId: null,
  workTypeId: null,
  assigneeId: null,
  priority: null,
  due: null,
  stageKey: null,
  delivery: null,
  completedThisMonth: false,
  sort: "default",
  descending: false,
  page: 1,
};

const STATUS_WORDS: Record<StatusFilter, string> = {
  production: "u-izradi",
  started: "zapoceto",
  correction: "korekcija",
  done: "gotovo",
};
const PRIORITY_WORDS: Record<JobPriority, string> = {
  normal: "normalno",
  high: "visoki",
  urgent: "hitno",
};
const DUE_WORDS: Record<DueFilter, string> = { overdue: "kasni", soon: "uskoro", none: "bez" };
const DELIVERY_WORDS: Record<DeliveryFilter, string> = {
  waiting: "ceka",
  delivered: "isporuceno",
};
const SORT_WORDS: Record<SortKey, string> = {
  default: "",
  number: "broj",
  patient: "pacijent",
  clinic: "ordinacija",
  dentist: "doktor",
  work_type: "vrsta",
  status: "status",
  stage: "faza",
  assignee: "zaposlenik",
  deadline: "rok",
  priority: "prioritet",
  received: "zaprimljeno",
  archived: "arhivirano",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_QUERY_LENGTH = 100;

export type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, name: string): string {
  const value = params[name];
  return (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim();
}

function fromWord<Value extends string>(words: Record<Value, string>, word: string): Value | null {
  const found = (Object.keys(words) as Value[]).find(
    (value) => words[value] !== "" && words[value] === word,
  );
  return found ?? null;
}

/** Reads the filters out of an address. Unknown values count as "not set". */
export function parseJobFilters(params: SearchParams): JobFilters {
  const id = (name: string) => {
    const value = first(params, name);
    return UUID.test(value) ? value.toLowerCase() : null;
  };
  const page = Number(first(params, "str"));
  return {
    query: first(params, "q").slice(0, MAX_QUERY_LENGTH),
    status: fromWord(STATUS_WORDS, first(params, "status")),
    clinicId: id("ordinacija"),
    workTypeId: id("vrsta"),
    assigneeId: id("zaposlenik"),
    priority: fromWord(PRIORITY_WORDS, first(params, "prioritet")),
    due: fromWord(DUE_WORDS, first(params, "rok")),
    stageKey: first(params, "faza").slice(0, 120) || null,
    delivery: fromWord(DELIVERY_WORDS, first(params, "isporuka")),
    completedThisMonth: first(params, "zavrseno") === "mjesec",
    sort: fromWord(SORT_WORDS, first(params, "poredak")) ?? "default",
    descending: first(params, "smjer") === "silazno",
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
  };
}

/** The query string of an address for these filters, without the question mark. */
export function jobFiltersQuery(filters: Partial<JobFilters>): string {
  const params = new URLSearchParams();
  const set = (name: string, value: string | null | undefined) => {
    if (value) params.set(name, value);
  };
  set("q", filters.query?.trim());
  set("status", filters.status ? STATUS_WORDS[filters.status] : null);
  set("ordinacija", filters.clinicId);
  set("vrsta", filters.workTypeId);
  set("zaposlenik", filters.assigneeId);
  set("prioritet", filters.priority ? PRIORITY_WORDS[filters.priority] : null);
  set("rok", filters.due ? DUE_WORDS[filters.due] : null);
  set("faza", filters.stageKey);
  set("isporuka", filters.delivery ? DELIVERY_WORDS[filters.delivery] : null);
  set("zavrseno", filters.completedThisMonth ? "mjesec" : null);
  if (filters.sort && filters.sort !== "default") {
    set("poredak", SORT_WORDS[filters.sort]);
    set("smjer", filters.descending ? "silazno" : null);
  }
  set("str", filters.page && filters.page > 1 ? String(filters.page) : null);
  return params.toString();
}

/** The address of a list with these filters. */
export function jobListPath(base: string, filters: Partial<JobFilters> = {}): string {
  const query = jobFiltersQuery(filters);
  return query ? `${base}?${query}` : base;
}

/** True when the list is narrowed by anything: the order and the page do not count. */
export function isFiltered(filters: JobFilters): boolean {
  return (
    filters.query !== "" ||
    filters.status !== null ||
    filters.clinicId !== null ||
    filters.workTypeId !== null ||
    filters.assigneeId !== null ||
    filters.priority !== null ||
    filters.due !== null ||
    filters.stageKey !== null ||
    filters.delivery !== null ||
    filters.completedThisMonth
  );
}

/** The statuses a status filter stands for. */
export function statusesOf(status: StatusFilter | null): JobStatus[] | null {
  if (status === null) return null;
  return status === "production" ? ["started", "correction"] : [status];
}

/**
 * Where a list looks. A search looks everywhere, the archive and closed jobs included
 * (D10: closed jobs stay searchable), and so does "finished this month", which a job does
 * not stop being when it is archived. Otherwise a list keeps to its own part.
 */
export function scopeOf(filters: JobFilters, base: "active" | "archived"): string {
  if (base === "archived") return "archived";
  return filters.query !== "" || filters.completedThisMonth ? "all" : "active";
}

/** Clicking a column: first ascending, then descending; a new column starts ascending. */
export function nextSort(
  filters: JobFilters,
  column: SortKey,
): Pick<JobFilters, "sort" | "descending" | "page"> {
  const same = filters.sort === column;
  return { sort: column, descending: same ? !filters.descending : false, page: 1 };
}

/** How many pages a number of rows makes; at least one. */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}
