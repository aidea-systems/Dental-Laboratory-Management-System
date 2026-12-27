/**
 * Dates the way they are written in Croatia: `27.12.2026.` (BUILD_PHASES 3.3, 3.4).
 *
 * Two kinds of value arrive from the database:
 * - a `date` (deadlines): the text `2026-12-27`. It has no time zone and is shown as is.
 * - a `timestamptz` (events): a moment in time. It is shown in Europe/Zagreb, which is also
 *   the zone used to decide what "today" is.
 *
 * The text is assembled by hand so the server and every browser produce exactly the same
 * result, whatever locale the device uses.
 */

export const TIME_ZONE = "Europe/Zagreb";

/** Shown when there is no value. */
export const EMPTY_DATE = "–";

export type DateInput = string | Date | null | undefined;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CROATIAN_DATE = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\.?$/;

const zagrebFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

interface ZagrebParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

function zagrebParts(date: Date): ZagrebParts {
  const found: Record<string, string> = {};
  for (const part of zagrebFormatter.formatToParts(date)) {
    found[part.type] = part.value;
  }
  return {
    year: found.year ?? "",
    month: found.month ?? "",
    day: found.day ?? "",
    hour: found.hour ?? "",
    minute: found.minute ?? "",
  };
}

function toDate(value: string | Date): Date | null {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `2026-12-27` or a timestamp becomes `27.12.2026.` */
export function formatDate(value: DateInput): string {
  if (value === null || value === undefined || value === "") return EMPTY_DATE;

  if (typeof value === "string") {
    const dateOnly = ISO_DATE.exec(value);
    if (dateOnly) return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}.`;
  }

  const date = toDate(value);
  if (!date) return EMPTY_DATE;
  const { day, month, year } = zagrebParts(date);
  return `${day}.${month}.${year}.`;
}

/** A timestamp becomes `14:05`, in Europe/Zagreb. */
export function formatTime(value: DateInput): string {
  if (value === null || value === undefined || value === "") return EMPTY_DATE;
  const date = toDate(value);
  if (!date) return EMPTY_DATE;
  const { hour, minute } = zagrebParts(date);
  return `${hour}:${minute}`;
}

/** A timestamp becomes `27.12.2026. 14:05`, in Europe/Zagreb. */
export function formatDateTime(value: DateInput): string {
  if (value === null || value === undefined || value === "") return EMPTY_DATE;
  const date = toDate(value);
  if (!date) return EMPTY_DATE;
  return `${formatDate(date)} ${formatTime(date)}`;
}

/** Today's date in Europe/Zagreb as `2026-12-27`, ready to compare with a deadline. */
export function todayInZagreb(now: Date = new Date()): string {
  const { year, month, day } = zagrebParts(now);
  return `${year}-${month}-${day}`;
}

export type DateParseResult =
  /** `value` is the database form: `2026-12-27`. */
  { ok: true; value: string } | { ok: false; error: "empty" | "invalid" };

/**
 * Reads a date typed by hand: `27.12.2026.`, `27.12.2026` or `27. 12. 2026.`
 * Days that do not exist (`31.02.2026.`) and two-digit years are refused.
 */
export function parseDate(input: string): DateParseResult {
  const text = input.trim();
  if (text === "") return { ok: false, error: "empty" };

  const match = CROATIAN_DATE.exec(text);
  if (!match) return { ok: false, error: "invalid" };

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));
  const exists =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!exists) return { ok: false, error: "invalid" };

  const pad = (part: number, length: number) => String(part).padStart(length, "0");
  return { ok: true, value: `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` };
}
