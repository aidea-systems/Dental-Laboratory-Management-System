/**
 * A clinic is a dental practice or another laboratory that orders work here (the owner,
 * 2026-12-30: "that profile will be given to another laboratories so they can order work
 * from each other"). The second kind is stored as a clinic, and its people as dentists;
 * the words on screen differ (`tk` in `@/lib/i18n`) and its jobs need no patient.
 */
export type ClinicKind = "clinic" | "laboratory";

export const CLINIC_KINDS = ["clinic", "laboratory"] as const satisfies readonly ClinicKind[];

/** What the database holds, as a kind: anything unknown is a clinic. */
export function toClinicKind(value: string | null | undefined): ClinicKind {
  return value === "laboratory" ? "laboratory" : "clinic";
}
