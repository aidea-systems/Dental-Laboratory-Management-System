// A connection code: eight characters out of 32 that cannot be mistaken for one another
// (no 0 and O, no 1 and I). A laboratory and a clinic each have one; typing the other
// side's code connects the two (the owner, 2026-12-31). The database makes and compares
// the codes; these helpers only tidy what a person typed and how a code is shown.

export const CODE_LENGTH = 8;

/** What was typed, as the database compares it: capitals, letters and digits only. */
export function normalizeCode(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** `ABCD-EFGH`: easier to read aloud and to copy from a screen than eight in a row. */
export function formatCode(code: string): string {
  return code.length === CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Who looks at a code or types one: a laboratory's owner, or a clinic's doctor. */
export type ConnectionSide = "owner" | "clinic";
