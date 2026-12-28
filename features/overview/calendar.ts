// The month of the calendar view (SRS 17). Days are handled as plain "2026-12-27" texts and
// counted in UTC, so nothing here depends on the time zone of the server or of the browser:
// which day "today" is comes from `todayInZagreb()`.

const MONTH_KEY = /^(\d{4})-(\d{2})$/;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDay(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** "2026-12" for a day such as "2026-12-27". */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The month an address asks for, or the month of today when it asks for nothing usable. */
export function parseMonth(value: string | undefined, today: string): string {
  const match = MONTH_KEY.exec(value ?? "");
  if (!match) return monthOf(today);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return monthOf(today);
  return `${match[1]}-${match[2]}`;
}

export function monthParts(month: string): { year: number; month: number } {
  return { year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) };
}

/** The month a number of months before or after. */
export function shiftMonth(month: string, by: number): string {
  const parts = monthParts(month);
  const date = new Date(Date.UTC(parts.year, parts.month - 1 + by, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** The first and the last day of a month. */
export function monthRange(month: string): { from: string; to: string } {
  const parts = monthParts(month);
  return {
    from: `${month}-01`,
    to: isoDay(new Date(Date.UTC(parts.year, parts.month, 0))),
  };
}

/** 1 for Monday to 7 for Sunday. */
export function weekdayOf(day: string): number {
  const date = new Date(`${day}T00:00:00Z`);
  return date.getUTCDay() === 0 ? 7 : date.getUTCDay();
}

/**
 * The weeks of a month, Monday first. A place before the first day or after the last one
 * is null: the calendar shows the month only, not the days around it.
 */
export function monthWeeks(month: string): (string | null)[][] {
  const { from, to } = monthRange(month);
  const days: (string | null)[] = Array.from({ length: weekdayOf(from) - 1 }, () => null);
  const last = Number(to.slice(8, 10));
  for (let day = 1; day <= last; day += 1) days.push(`${month}-${pad(day)}`);
  while (days.length % 7 !== 0) days.push(null);

  const weeks: (string | null)[][] = [];
  for (let start = 0; start < days.length; start += 7) weeks.push(days.slice(start, start + 7));
  return weeks;
}

/** Groups items by their day, keeping the order they came in. */
export function byDay<Item extends { deadline: string | null }>(
  items: Item[],
): Map<string, Item[]> {
  const days = new Map<string, Item[]>();
  for (const item of items) {
    if (!item.deadline) continue;
    const list = days.get(item.deadline);
    if (list) list.push(item);
    else days.set(item.deadline, [item]);
  }
  return days;
}
