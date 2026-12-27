import { DetailedError, Upload } from "tus-js-client";
import { createClient } from "@/lib/supabase/client";
import { requireSupabaseEnv } from "@/lib/supabase/env";
import {
  OBJECT_CACHE_SECONDS,
  RESUMABLE_CHUNK_BYTES,
  resumableUploadEndpoint,
} from "@/lib/supabase/storage";

// Sends the bytes of one file from the browser straight to Supabase Storage, as a
// resumable upload (the TUS protocol): the file goes in pieces, and after a break in the
// connection it continues from the last piece that arrived, not from the start.
//
// Storage lets a signed-in user write only the one path that `start_file_upload` recorded
// for them, so this module needs no permission logic of its own.

/** Waits between attempts after a failure, in milliseconds (the values Supabase suggests). */
const RETRY_DELAYS = [0, 3000, 5000, 10000, 20000];

export interface FileTarget {
  bucket: string;
  path: string;
}

export type SendOutcome =
  /** Every byte arrived. */
  | { status: "sent" }
  /** The connection failed and the automatic attempts ran out. Trying again continues. */
  | { status: "interrupted" }
  /**
   * Storage refused the upload. Trying the same upload again cannot succeed. `tooLarge`:
   * the file is over the limit of the Supabase project itself, which can be lower than the
   * laboratory's own setting (50 MB on the Free plan).
   */
  | { status: "refused"; tooLarge: boolean }
  /** `abort` was called. */
  | { status: "aborted" };

export interface FileTransfer {
  /** Starts, or continues after an interruption. Resolves when it is over either way. */
  run(): Promise<SendOutcome>;
  /** Stops sending and asks Storage to discard what it holds. */
  abort(): Promise<void>;
}

/** The session token of the signed-in user, refreshed when it is about to expire. */
async function sessionToken(): Promise<string | null> {
  const { data } = await createClient().auth.getSession();
  return data.session?.access_token ?? null;
}

function statusOf(error: Error | DetailedError): number {
  return error instanceof DetailedError ? (error.originalResponse?.getStatus() ?? 0) : 0;
}

/**
 * Whether another attempt can help. No answer at all (status 0) is a broken connection.
 * 409 while sending a piece means the server is further along than we thought: the next
 * attempt asks it where to continue. 409 while creating the upload means the object is
 * already there, which no attempt will change.
 */
function worthRetrying(error: DetailedError): boolean {
  const status = statusOf(error);
  if (status === 0 || status === 423 || status === 408 || status === 429 || status >= 500) {
    return true;
  }
  return status === 409 && error.originalRequest?.getMethod() !== "POST";
}

export function createFileTransfer(
  file: File,
  target: FileTarget,
  onProgress: (bytesSent: number) => void,
): FileTransfer {
  const { url, publishableKey } = requireSupabaseEnv();
  let settle: ((outcome: SendOutcome) => void) | null = null;

  const upload = new Upload(file, {
    endpoint: resumableUploadEndpoint(url),
    retryDelays: RETRY_DELAYS,
    chunkSize: RESUMABLE_CHUNK_BYTES,
    uploadDataDuringCreation: true,
    // Each upload has a path of its own, so there is nothing to find again after a reload.
    storeFingerprintForResuming: false,
    removeFingerprintOnSuccess: true,
    headers: { apikey: publishableKey, "x-upsert": "false" },
    metadata: {
      bucketName: target.bucket,
      objectName: target.path,
      contentType: file.type || "application/octet-stream",
      cacheControl: OBJECT_CACHE_SECONDS,
    },
    // A fresh token for every request: a large file can take longer than a token lives.
    onBeforeRequest: async (request) => {
      const token = await sessionToken();
      if (token) request.setHeader("Authorization", `Bearer ${token}`);
    },
    onShouldRetry: worthRetrying,
    onProgress,
    onSuccess: () => settle?.({ status: "sent" }),
    onError: (error) => {
      const refused = error instanceof DetailedError && !worthRetrying(error);
      settle?.(
        refused
          ? { status: "refused", tooLarge: statusOf(error) === 413 }
          : { status: "interrupted" },
      );
    },
  });

  return {
    run() {
      return new Promise<SendOutcome>((resolve) => {
        settle = (outcome) => {
          settle = null;
          resolve(outcome);
        };
        upload.start();
      });
    },
    async abort() {
      const waiting = settle;
      settle = null;
      await upload.abort(true).catch(() => {});
      waiting?.({ status: "aborted" });
    },
  };
}
