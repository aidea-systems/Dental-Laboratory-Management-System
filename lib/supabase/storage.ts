/**
 * Supabase Storage: what the browser needs to send a file straight to it (BUILD_PHASES 4.7).
 * Files never pass through this application's own server: a hosting platform limits the
 * size of a request, and an STL file is larger than that limit.
 */

/** The one private bucket for files of jobs (STL files, photographs, attachments). */
export const CLINIC_FILES_BUCKET = "clinic-files";

/**
 * Supabase accepts a resumable upload in pieces of exactly this size (the last piece may
 * be smaller). Its documentation says not to change it.
 */
export const RESUMABLE_CHUNK_BYTES = 6 * 1024 * 1024;

/**
 * What a stored file tells a browser: do not answer from your own copy without asking
 * again. Files of jobs can be patient data and should not linger as fresh cache entries.
 *
 * This does NOT govern Supabase's own CDN. Measured on the hosted project (Phase 3): a
 * session that has downloaded a file directly goes on getting it from the CDN for minutes
 * after its permission was withdrawn, with "0" as much as with "3600" (PROGRESS.md, "Known
 * issues and risks"). A new session, and everyone else, is refused at once.
 */
export const OBJECT_CACHE_SECONDS = "0";

/**
 * Where resumable uploads go. A hosted project has an address of its own for Storage
 * (`<project>.storage.supabase.co`), which Supabase recommends for large files; anything
 * else (the local stack, a self-hosted server) serves Storage under the project address.
 */
export function resumableUploadEndpoint(projectUrl: string): string {
  const url = new URL(projectUrl);
  const hosted = /^([a-z0-9]+)\.supabase\.co$/.exec(url.hostname);
  if (hosted) url.hostname = `${hosted[1]}.storage.supabase.co`;
  return `${url.origin}/storage/v1/upload/resumable`;
}
