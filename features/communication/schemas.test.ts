import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { COMMENT_MAX_LENGTH, commentSchema } from "./schemas";

describe("a message of a job's thread", () => {
  it("is trimmed", () => {
    expect(commentSchema.parse({ body: "  Boja je A2.\n" }).body).toBe("Boja je A2.");
  });

  it("cannot be empty, and says so in plain words", () => {
    for (const body of ["", "   ", "\n\n"]) {
      const result = commentSchema.safeParse({ body });
      expect(result.success).toBe(false);
      if (!result.success) expect(fieldErrors(result.error).body).toBe(t("comments.bodyRequired"));
    }
  });

  it("is no longer than the database keeps", () => {
    expect(commentSchema.safeParse({ body: "a".repeat(COMMENT_MAX_LENGTH) }).success).toBe(true);
    const result = commentSchema.safeParse({ body: "a".repeat(COMMENT_MAX_LENGTH + 1) });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrors(result.error).body).toBe(t("validation.tooLong"));
  });
});
