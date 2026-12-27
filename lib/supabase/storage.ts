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
