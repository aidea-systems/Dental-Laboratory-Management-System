import type { Enums } from "@/lib/supabase/database.types";

// What may be uploaded. The same rules are in the database (`start_file_upload` and
// `private.file_extension_allowed` in the files migration), which has the last word; they
// are repeated here so a person is told at once, before anything is sent. A test compares
// the two lists.

export type FileCategory = Enums<"file_category">;
export type FileVisibility = Enums<"file_visibility">;

/** The order the sections are shown in. */
export const FILE_CATEGORIES = ["stl", "photo", "attachment"] as const satisfies FileCategory[];

/**
 * The kinds of file each section takes, by extension. The extension decides, not the type
 * the browser reports: an STL file usually arrives as "application/octet-stream" or with no
 * type at all (BUILD_PHASES 4.7).
 */
export const ALLOWED_EXTENSIONS: Record<FileCategory, readonly string[]> = {
  stl: ["stl"],
  photo: ["jpg", "jpeg", "png", "webp", "heic", "heif"],
  attachment: [
    "pdf",
    "jpg",
    "jpeg",
    "png",
    "webp",
    "heic",
    "heif",
    "stl",
    "ply",
    "obj",
    "3mf",
    "dcm",
    "zip",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "odt",
    "ods",
    "txt",
    "csv",
  ],
};

/** Pictures every browser can show. A HEIC photograph from an iPhone is kept, not shown. */
const PREVIEWABLE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

/** Used until the laboratory's own setting is read (Q13). */
export const DEFAULT_MAX_FILE_SIZE_MB = 100;
export const MAX_FILE_NAME_LENGTH = 200;
export const MAX_VERSION_DESCRIPTION_LENGTH = 500;

/** Only STL files have versions; a photograph or an attachment is uploaded once. */
export function hasVersions(category: FileCategory): boolean {
  return category === "stl";
}

/** The last part of a path: some browsers on Windows report `C:\fakepath\model.stl`. */
export function baseName(name: string): string {
  return name.replace(/^.*[/\\]/, "").trim();
}

/** `Model.STL` gives `stl`; a name without an extension gives null. */
export function extensionOf(name: string): string | null {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(baseName(name));
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function isPreviewable(extension: string): boolean {
  return PREVIEWABLE_EXTENSIONS.includes(extension.toLowerCase());
}

/**
 * For the `accept` attribute of a file field: `.jpg,.jpeg,.png`. Photographs are also named
 * by type, which is what makes a phone offer its camera and its photo library.
 */
export function acceptAttribute(category: FileCategory): string {
  const extensions = ALLOWED_EXTENSIONS[category].map((extension) => `.${extension}`).join(",");
  return category === "photo"
    ? `image/jpeg,image/png,image/webp,image/heic,image/heif,${extensions}`
    : extensions;
}

export type FileProblem = "name" | "type" | "empty" | "tooLarge";

/** The first reason a file cannot be uploaded, or null when it can. */
export function fileProblem(
  file: { name: string; size: number },
  category: FileCategory,
  maxBytes: number,
): FileProblem | null {
  const name = baseName(file.name);
  // Control characters (a line break, a tab) do not belong in a file name.
  if (name === "" || name.length > MAX_FILE_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
    return "name";
  }
  const extension = extensionOf(name);
  if (!extension || !ALLOWED_EXTENSIONS[category].includes(extension)) return "type";
  if (file.size <= 0) return "empty";
  if (file.size > maxBytes) return "tooLarge";
  return null;
}
