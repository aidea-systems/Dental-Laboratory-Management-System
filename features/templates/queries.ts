import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { byName } from "@/features/work-types/queries";
import { createClient } from "@/lib/supabase/server";
import { uniqueStageNames, type StageInput } from "./stage-list";

// Templates belong to the owner alone: for everyone else Row Level Security returns
// nothing. Others meet stages only as the copies on a job.

export interface TemplateSummary {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  stageCount: number;
}

export interface TemplateDetail {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  stages: StageInput[];
}

/** Every template, active ones first. */
export async function listTemplates(): Promise<TemplateSummary[]> {
  const supabase = await createClient();
  const [templates, stages] = await Promise.all([
    supabase.from("production_templates").select("id, name, description, is_active"),
    supabase.from("template_stages").select("template_id"),
  ]);
  if (templates.error) throw new Error(`Could not load templates: ${templates.error.message}`);
  if (stages.error) throw new Error(`Could not load template stages: ${stages.error.message}`);

  const counts = new Map<string, number>();
  for (const stage of stages.data) {
    counts.set(stage.template_id, (counts.get(stage.template_id) ?? 0) + 1);
  }

  return templates.data
    .map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      isActive: template.is_active,
      stageCount: counts.get(template.id) ?? 0,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || byName(a, b));
}

export async function getTemplate(id: string): Promise<TemplateDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const [template, stages] = await Promise.all([
    supabase
      .from("production_templates")
      .select("id, name, description, is_active")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("template_stages")
      .select("name, description, kind")
      .eq("template_id", id)
      .order("sequence"),
  ]);
  if (template.error) throw new Error(`Could not load the template: ${template.error.message}`);
  if (stages.error) throw new Error(`Could not load template stages: ${stages.error.message}`);
  if (!template.data) return null;

  return {
    id: template.data.id,
    name: template.data.name,
    description: template.data.description,
    isActive: template.data.is_active,
    stages: stages.data,
  };
}

/** Stage names already in use in templates, for the editor to suggest (D22). */
export async function listStageNames(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("template_stages").select("name");
  if (error) throw new Error(`Could not load stage names: ${error.message}`);
  return uniqueStageNames(data.map((stage) => stage.name));
}
