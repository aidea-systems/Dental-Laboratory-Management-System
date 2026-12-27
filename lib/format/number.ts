/**
 * Numbers the way they are written in Croatia (BUILD_PHASES 3.4).
 *
 * Parsing: a decimal comma is accepted (`2,5`). A dot must never silently change the value,
 * so an input that could be read two ways (`1.500` is 1500 in Croatia and 1.5 elsewhere)
 * is refused and the user is asked to retype it.
 *
 * Formatting is done by hand rather than with `Intl.NumberFormat`, so the server and every
 * browser produce exactly the same text.
 */

export type DecimalParseError =
  "empty" | "invalid" | "ambiguous" | "too_many_decimals" | "negative";

export type DecimalParseResult =
  /** `normalized` is the canonical form (`"1500.25"`) to send to the database, never a float. */
  { ok: true; value: number; normalized: string } | { ok: false; error: DecimalParseError };

export interface ParseDecimalOptions {
  /** Most decimals allowed after trailing zeros are dropped. Default 3 (quantities). */
  maxDecimals?: number;
  /** Negative values are refused unless this is set. Default false. */
  allowNegative?: boolean;
}

const DIGITS = /^\d+$/;
/** Dots used as thousands separators: `1.500`, `12.345.678`. */
const GROUPED_INTEGER = /^[1-9]\d{0,2}(\.\d{3})+$/;
/** The database stores numeric(12,x). Longer integers are a typing mistake. */
const MAX_INTEGER_DIGITS = 12;

function fail(error: DecimalParseError): DecimalParseResult {
  return { ok: false, error };
}

export function parseDecimal(input: string, options: ParseDecimalOptions = {}): DecimalParseResult {
  const { maxDecimals = 3, allowNegative = false } = options;

  let text = input.trim();
  if (text === "") return fail("empty");

  let negative = false;
  if (text.startsWith("-") || text.startsWith("\u2212")) {
    negative = true;
    text = text.slice(1);
  }

  if (!/^[\d.,]+$/.test(text)) return fail("invalid");

  const commaParts = text.split(",");
  if (commaParts.length > 2) return fail("invalid");

  let integerPart: string;
  let fractionPart = "";

  if (commaParts.length === 2) {
    // A comma is always the decimal sign. Dots before it may only group thousands.
    const [left = "", right = ""] = commaParts;
    if (!DIGITS.test(right)) return fail("invalid");
    if (left === "") integerPart = "0";
    else if (DIGITS.test(left)) integerPart = left;
    else if (GROUPED_INTEGER.test(left)) integerPart = left.split(".").join("");
    else return fail("invalid");
    fractionPart = right;
  } else {
    const dotParts = text.split(".");
    if (dotParts.length === 1) {
      integerPart = text;
    } else if (dotParts.length === 2) {
      const [left = "", right = ""] = dotParts;
      if (!DIGITS.test(right) || (left !== "" && !DIGITS.test(left))) return fail("invalid");
      // `1.500` could mean 1500 or 1.5. Refuse rather than guess.
      if (right.length === 3 && /^[1-9]\d{0,2}$/.test(left)) return fail("ambiguous");
      integerPart = left === "" ? "0" : left;
      fractionPart = right;
    } else {
      // Two or more dots can only be thousands separators: `1.234.567`.
      if (!GROUPED_INTEGER.test(text)) return fail("invalid");
      integerPart = text.split(".").join("");
    }
  }

  integerPart = integerPart.replace(/^0+(?=\d)/, "");
  fractionPart = fractionPart.replace(/0+$/, "");

  if (integerPart.length > MAX_INTEGER_DIGITS) return fail("invalid");
  if (fractionPart.length > maxDecimals) return fail("too_many_decimals");

  const isZero = integerPart === "0" && fractionPart === "";
  if (negative && !isZero && !allowNegative) return fail("negative");

  const sign = negative && !isZero ? "-" : "";
  const normalized = `${sign}${integerPart}${fractionPart ? `.${fractionPart}` : ""}`;
  return { ok: true, value: Number(normalized), normalized };
}

/** Money has two decimals: numeric(12,2). */
export function parseMoney(input: string, options: Omit<ParseDecimalOptions, "maxDecimals"> = {}) {
  return parseDecimal(input, { ...options, maxDecimals: 2 });
}

/** Quantities have three decimals: numeric(12,3). */
export function parseQuantity(
  input: string,
  options: Omit<ParseDecimalOptions, "maxDecimals"> = {},
) {
  return parseDecimal(input, { ...options, maxDecimals: 3 });
}

export type NumericInput = number | string | null | undefined;

export interface FormatDecimalOptions {
  /** Decimals always shown. Default 0. */
  minDecimals?: number;
  /** Decimals kept before rounding. Default 3. */
  maxDecimals?: number;
}

/** Shown when there is no value. Never show a missing amount as zero (BUILD_PHASES D24). */
export const EMPTY_VALUE = "–";

const NO_BREAK_SPACE = "\u00A0";

/** `1234.5` becomes `1.234,5`. Accepts numbers and database numeric strings (`"1234.50"`). */
export function formatDecimal(value: NumericInput, options: FormatDecimalOptions = {}): string {
  const minDecimals = options.minDecimals ?? 0;
  const maxDecimals = Math.max(options.maxDecimals ?? 3, minDecimals);

  if (value === null || value === undefined || value === "") return EMPTY_VALUE;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return EMPTY_VALUE;

  const fixed = Math.abs(number).toFixed(maxDecimals);
  const [integerDigits = "0", allDecimals = ""] = fixed.split(".");

  let decimals = allDecimals;
  while (decimals.length > minDecimals && decimals.endsWith("0")) {
    decimals = decimals.slice(0, -1);
  }

  const grouped = integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const sign = number < 0 && Number(fixed) !== 0 ? "-" : "";
  return `${sign}${grouped}${decimals ? `,${decimals}` : ""}`;
}

/** `1234.5` becomes `1.234,50 €`. */
export function formatMoney(value: NumericInput): string {
  const text = formatDecimal(value, { minDecimals: 2, maxDecimals: 2 });
  return text === EMPTY_VALUE ? text : `${text}${NO_BREAK_SPACE}€`;
}

/** `2.5, "g"` becomes `2,5 g`. Always pass the unit where one exists (BUILD_PHASES Phase 6). */
export function formatQuantity(value: NumericInput, unit?: string): string {
  const text = formatDecimal(value, { maxDecimals: 3 });
  if (text === EMPTY_VALUE || !unit) return text;
  return `${text}${NO_BREAK_SPACE}${unit}`;
}

const FILE_SIZE_STEP = 1024;

/**
 * `1536` becomes `1,5 kB`; `12400000` becomes `11,8 MB`. Sizes are counted the way file
 * managers count them (1 MB = 1024 kB), so the limit a person reads matches what their
 * computer says about the file.
 */
export function formatFileSize(bytes: NumericInput): string {
  if (bytes === null || bytes === undefined || bytes === "") return EMPTY_VALUE;
  const size = typeof bytes === "number" ? bytes : Number(bytes);
  if (!Number.isFinite(size) || size < 0) return EMPTY_VALUE;

  if (size < FILE_SIZE_STEP) return `${formatDecimal(size, { maxDecimals: 0 })}${NO_BREAK_SPACE}B`;
  const units = ["kB", "MB", "GB"];
  let value = size / FILE_SIZE_STEP;
  let unit = 0;
  // 1023,96 kB would be shown as "1.024 kB": move to the next unit a little early.
  while (unit < units.length - 1 && value >= FILE_SIZE_STEP - 0.05) {
    value /= FILE_SIZE_STEP;
    unit += 1;
  }
  return `${formatDecimal(value, { maxDecimals: 1 })}${NO_BREAK_SPACE}${units[unit]}`;
}
