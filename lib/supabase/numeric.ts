/**
 * A decimal for a database function, as the text `parseDecimal` produced (`"2.5"`).
 *
 * The generated types call every numeric parameter `number`, but a JavaScript number is a
 * float, and money and quantities are never sent as floats (BUILD_PHASES 3.3). The
 * database reads the text exactly; this only tells TypeScript so.
 */
export function numericParam(normalized: string): number {
  return normalized as unknown as number;
}
