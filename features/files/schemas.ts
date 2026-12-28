import { z } from "@/lib/validation/zod";
import { uuidField } from "@/lib/validation/fields";
import { FILE_CATEGORIES, MAX_VERSION_DESCRIPTION_LENGTH } from "./rules";

// What the browser sends when it asks to upload a file. Nothing here is trusted: the
// database function checks the name, the kind and the size again and has the last word.

export const startUploadSchema = z.object({
  jobId: uuidField,
  category: z.enum(FILE_CATEGORIES),
  name: z.string().min(1).max(1000),
  size: z.number().int().positive(),
  mimeType: z.string().max(300).optional(),
  description: z.string().trim().max(MAX_VERSION_DESCRIPTION_LENGTH).optional(),
  /** Set when the upload is a new version of an STL file that exists. */
  fileId: uuidField.optional(),
});

/** One file a person chose, described for the server. The bytes do not go this way. */
export interface StartUploadInput {
  jobId: string;
  category: (typeof FILE_CATEGORIES)[number];
  name: string;
  size: number;
  mimeType?: string;
  description?: string;
  fileId?: string;
}

/** Where the browser must send the bytes, and the record to confirm afterwards. */
export interface StartedUpload {
  versionId: string;
  fileId: string;
  bucket: string;
  path: string;
}

/** Whether a cancelled upload is gone, or had in fact finished and is now a file. */
export interface CancelledUpload {
  removed: boolean;
}

/** A link that downloads one file. It stops working after a minute. */
export interface DownloadLink {
  url: string;
}
