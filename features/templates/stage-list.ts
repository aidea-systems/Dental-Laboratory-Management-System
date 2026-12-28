import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import type { Enums } from "@/lib/supabase/database.types";
import { optionalText, requiredText } from "@/lib/validation/fields";

// A list of stages, as the stage editor sends it and as the database functions
// `save_template` and `save_job_stages` read it. Used for templates and for the stages of
// one job that have not started yet.

export type StageKind = Enums<"stage_kind">;

export const STAGE_KINDS = ["production", "prototype_approval"] as const satisfies StageKind[];

/** The same limit as in the database (`private.check_stage_list`). */
export const MAX_STAGES = 50;

/** One stage, in the order it runs. A type alias, so it can be sent as JSON as it is. */
export type StageInput = {
  name: string;
  description: string | null;
  kind: StageKind;
};

const stageSchema = z.object({
  name: requiredText(120),
  description: z.preprocess((value) => value ?? "", optionalText(500)),
  kind: z.preprocess((value) => value ?? "production", z.enum(STAGE_KINDS)),
});

export type StageListResult = { ok: true; stages: StageInput[] } | { ok: false; message: string };

/**
 * Reads the hidden `stages` field of the stage editor: a JSON list. A template needs at
 * least one stage (`minimum` 1); a job may be left with no further stages (`minimum` 0).
 */
export function parseStageList(raw: string, minimum: 0 | 1): StageListResult {
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return { ok: false, message: t("stages.invalid") };
  }
  if (!Array.isArray(list)) return { ok: false, message: t("stages.invalid") };
  if (list.length < minimum) return { ok: false, message: t("stages.required") };
  if (list.length > MAX_STAGES) return { ok: false, message: t("stages.tooMany") };

  const stages: StageInput[] = [];
  for (const item of list) {
    const parsed = stageSchema.safeParse(item);
    if (!parsed.success) {
      const nameProblem = parsed.error.issues.some((issue) => issue.path[0] === "name");
      return { ok: false, message: nameProblem ? t("stages.nameRequired") : t("stages.invalid") };
    }
    stages.push(parsed.data);
  }
  return { ok: true, stages };
}

/**
 * Names for the editor to suggest, one per name whatever its capitals and spaces (D22: the
 * production board groups stages by name, so "Dizajn" and "dizajn " must not both exist).
 */
export function uniqueStageNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const name of names) {
    const shown = name.trim().replace(/\s+/g, " ");
    const key = shown.toLowerCase();
    if (shown !== "" && !seen.has(key)) seen.set(key, shown);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "hr", { sensitivity: "base" }));
}
