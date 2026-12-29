import { parseDate } from "@/lib/format";

// The list of invoices is driven by the address, like the owner's list of jobs: the number
// searched for, the clinic, the two dates and the page are query parameters (SRS 2.4:
// "filter by date, invoice number and dentist/clinic"). The parameters are Croatian, like
// the paths. Anything that is not understood is ignored: a hand-edited address never
// breaks the page.

export interface InvoiceFilters {
  /** Part of the invoice number. */
  number: string;
  clinicId: string | null;
  /** Issued on this day or later: `2026-12-27`. */
  from: string | null;
  /** Issued on this day or earlier. */
  to: string | null;
  /** Only invoices past their day of payment that are not paid. The owner's list only. */
  overdue: boolean;
  /** Starts at 1. */
  page: number;
}

export const NO_INVOICE_FILTERS: InvoiceFilters = {
  number: "",
  clinicId: null,
  from: null,
  to: null,
  overdue: false,
  page: 1,
};

type RawParams = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function first(params: RawParams, name: string): string {
  const value = params[name];
  return (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim();
}

/** `2026-12-27` or `27.12.2026.` becomes `2026-12-27`; anything else is no date. */
export function readFilterDate(value: string): string | null {
  const text = value.trim();
  if (ISO_DATE.test(text)) {
    const [year, month, day] = text.split("-").map(Number);
    const date = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
    return date.getUTCMonth() === (month ?? 0) - 1 && date.getUTCDate() === day ? text : null;
  }
  const typed = parseDate(text);
  return typed.ok ? typed.value : null;
}

export function parseInvoiceFilters(params: RawParams): InvoiceFilters {
  const clinic = first(params, "ordinacija");
  const page = Number(first(params, "stranica"));
  return {
    number: first(params, "broj").slice(0, 40),
    clinicId: UUID.test(clinic) ? clinic.toLowerCase() : null,
    from: readFilterDate(first(params, "od")),
    to: readFilterDate(first(params, "do")),
    overdue: first(params, "stanje") === "dospjeli",
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
  };
}

export function hasInvoiceFilters(filters: InvoiceFilters): boolean {
  return (
    filters.number !== "" ||
    filters.clinicId !== null ||
    filters.from !== null ||
    filters.to !== null ||
    filters.overdue
  );
}

/** The address of a list with these filters. Only what differs from "everything" is written. */
export function invoiceListPath(base: string, filters: Partial<InvoiceFilters> = {}): string {
  const query = new URLSearchParams();
  if (filters.number?.trim()) query.set("broj", filters.number.trim());
  if (filters.clinicId) query.set("ordinacija", filters.clinicId);
  if (filters.from) query.set("od", filters.from);
  if (filters.to) query.set("do", filters.to);
  if (filters.overdue) query.set("stanje", "dospjeli");
  if (filters.page && filters.page > 1) query.set("stranica", String(filters.page));
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

/**
 * The text searched for, as a pattern of `ilike`: the wildcards a person may have typed
 * are taken literally.
 */
export function numberPattern(text: string): string {
  const literal = text
    .trim()
    .replace(/\*/g, "")
    .replace(/[\\%_]/g, (character) => `\\${character}`);
  return `%${literal}%`;
}

/** The first and the last day of a month: `2027-01` gives January 2027. */
export function monthRange(month: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const index = Number(match[2]);
  if (index < 1 || index > 12) return null;
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** The month the two dates of a filter cover exactly, or null when they cover something else. */
export function monthOf(filters: Pick<InvoiceFilters, "from" | "to">): string | null {
  if (!filters.from || !filters.to) return null;
  const month = filters.from.slice(0, 7);
  const range = monthRange(month);
  return range && range.from === filters.from && range.to === filters.to ? month : null;
}

/** The last `count` months, newest first, starting with the month of `today`. */
export function recentMonths(today: string, count: number): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return Array.from({ length: count }, (_, back) => {
    const date = new Date(Date.UTC(year, month - 1 - back, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}
