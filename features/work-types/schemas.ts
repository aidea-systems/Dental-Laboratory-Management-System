import { z } from "zod";
import { requiredText } from "@/lib/validation/fields";

export const workTypeSchema = z.object({
  name: requiredText(120),
});
