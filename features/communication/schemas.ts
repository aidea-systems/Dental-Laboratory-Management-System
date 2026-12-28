import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";

// The same limit as the columns `external_comments.body` and `internal_comments.body`.
export const COMMENT_MAX_LENGTH = 4000;

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, t("comments.bodyRequired"))
    .max(COMMENT_MAX_LENGTH, t("validation.tooLong")),
});

/** One internal file a person chose, described for the server. The bytes do not go this way. */
export interface InternalFileInput {
  name: string;
  size: number;
  mimeType?: string;
}

/** Where the browser must send the bytes, and the record to confirm afterwards. */
export interface StartedInternalFile {
  fileId: string;
  bucket: string;
  path: string;
}
