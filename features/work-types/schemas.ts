import { z } from "@/lib/validation/zod";
import { requiredText } from "@/lib/validation/fields";

export const workTypeSchema = z.object({
  name: requiredText(120),
});
