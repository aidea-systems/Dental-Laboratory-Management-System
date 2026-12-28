import { z } from "@/lib/validation/zod";
import { optionalText, requiredText } from "@/lib/validation/fields";

export const templateSchema = z.object({
  name: requiredText(120),
  description: optionalText(500),
});

export const duplicateTemplateSchema = z.object({
  name: requiredText(120),
});

/** What saving or copying a template hands back: which template to show next. */
export interface SavedTemplate {
  id: string;
}
