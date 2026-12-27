import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_MAX_FILE_SIZE_MB,
  FILE_CATEGORIES,
  isPreviewable,
  type FileCategory,
} from "./rules";

// Every query runs as the signed-in user, so Row Level Security decides what comes back:
// the owner gets every file, a dentist the files shared with their clinic, an employee or
// the accountant nothing at all. The same holds for the links to the stored bytes: Storage
// makes one only for an object the caller may read.

export interface JobFileVersion {
  id: string;
  number: number;
  /** The name the file had on the uploader's device. */
  name: string;
  description: string | null;
  sizeBytes: number;
  isFinal: boolean;
  uploaderName: string | null;
  uploadedAt: string;
}

export interface JobFile {
  id: string;
  category: FileCategory;
  name: string;
  sharedWithClinic: boolean;
  /** Newest first. Never empty: a file whose first upload is not finished is not listed. */
  versions: [JobFileVersion, ...JobFileVersion[]];
  /** For a photograph the browser can show: a link to the picture, valid for an hour. */
  previewUrl: string | null;
}

export type JobFiles = Record<FileCategory, JobFile[]>;

/** How long the link to a picture shown on the page works. */
const PREVIEW_SECONDS = 60 * 60;

/** The largest file the laboratory accepts, in bytes (the `max_file_size_mb` setting). */
export async function getMaxFileSizeBytes(): Promise<number> {
  const supabase = await createClient();
  const setting = await supabase
    .from("settings")
    .select("value")
    .eq("key", "max_file_size_mb")
    .maybeSingle();
  const megabytes = Number(setting.data?.value);
  const valid = Number.isFinite(megabytes) && megabytes > 0;
  return (valid ? megabytes : DEFAULT_MAX_FILE_SIZE_MB) * 1024 * 1024;
}

/** The files of a job, by section, in the order they were added. */
export async function listJobFiles(jobId: string): Promise<JobFiles> {
  const result: JobFiles = { stl: [], photo: [], attachment: [] };
  if (!isUuid(jobId)) return result;
  const supabase = await createClient();

  const files = await supabase
    .from("job_files")
    .select(
      `id, category, name, visibility, created_at,
       versions:job_file_versions!job_file_versions_file_id_fkey(
         id, version, original_name, extension, description, size_bytes, is_final, status,
         bucket, storage_path, uploaded_by, completed_at
       )`,
    )
    .eq("job_id", jobId)
    .order("created_at")
    .order("id");
  if (files.error) throw new Error(`Could not load the files: ${files.error.message}`);

  const uploaderIds = [
    ...new Set(files.data.flatMap((file) => file.versions.map((version) => version.uploaded_by))),
  ];
  const names = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const people = await supabase.from("profiles").select("id, full_name").in("id", uploaderIds);
    if (people.error) throw new Error(`Could not load names: ${people.error.message}`);
    for (const person of people.data) names.set(person.id, person.full_name);
  }

  // Pictures to show, by bucket (there is one bucket today; the column allows more).
  const previewPaths = new Map<string, string[]>();
  const previewOf = new Map<string, { bucket: string; path: string }>();

  for (const file of files.data) {
    const ready = file.versions
      .filter((version) => version.status === "ready" && version.version !== null)
      .sort((a, b) => (b.version ?? 0) - (a.version ?? 0));
    const [newest, ...older] = ready;
    if (!newest) continue;

    if (file.category === "photo" && isPreviewable(newest.extension)) {
      previewOf.set(file.id, { bucket: newest.bucket, path: newest.storage_path });
      previewPaths.set(newest.bucket, [
        ...(previewPaths.get(newest.bucket) ?? []),
        newest.storage_path,
      ]);
    }

    const toVersion = (version: typeof newest): JobFileVersion => ({
      id: version.id,
      number: version.version ?? 0,
      name: version.original_name,
      description: version.description,
      sizeBytes: version.size_bytes,
      isFinal: version.is_final,
      uploaderName: names.get(version.uploaded_by) ?? null,
      uploadedAt: version.completed_at ?? file.created_at,
    });

    result[file.category].push({
      id: file.id,
      category: file.category,
      name: file.name,
      sharedWithClinic: file.visibility === "clinic",
      versions: [toVersion(newest), ...older.map(toVersion)],
      previewUrl: null,
    });
  }

  // One request per bucket for all the picture links. A link that cannot be made leaves
  // the picture without a preview; the file can still be downloaded.
  const links = new Map<string, string>();
  await Promise.all(
    [...previewPaths].map(async ([bucket, paths]) => {
      const signed = await supabase.storage.from(bucket).createSignedUrls(paths, PREVIEW_SECONDS);
      if (signed.error) {
        console.error("Could not make picture links:", signed.error.message);
        return;
      }
      for (const entry of signed.data) {
        if (entry.path && entry.signedUrl) links.set(`${bucket}/${entry.path}`, entry.signedUrl);
      }
    }),
  );
  for (const category of FILE_CATEGORIES) {
    for (const file of result[category]) {
      const preview = previewOf.get(file.id);
      if (preview) file.previewUrl = links.get(`${preview.bucket}/${preview.path}`) ?? null;
    }
  }

  return result;
}
