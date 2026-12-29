import type { BundleResult } from "./queries";
import { buildWorkbook, type ExportBook } from "./xlsx";
import { buildZip, ZIP_LIMIT_BYTES } from "./zip";

// The browser's half of an export: making the file and handing it to the person.

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** What one archive may hold. Everything is in memory until the file is saved. */
export const BUNDLE_LIMIT_BYTES = Math.min(1024 ** 3, ZIP_LIMIT_BYTES);

/** Hands a file made in the browser to the person: the browser saves it. */
export function saveFile(parts: Uint8Array[], fileName: string, type: string) {
  const address = URL.createObjectURL(new Blob(parts as BlobPart[], { type }));
  const link = document.createElement("a");
  link.href = address;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has started by then; the address would otherwise keep the file in memory.
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** Saves a workbook; gives back the name of the file. */
export function saveWorkbook(book: ExportBook): string {
  const fileName = `${book.fileName}.xlsx`;
  saveFile([buildWorkbook(book)], fileName, XLSX_TYPE);
  return fileName;
}

export class BundleTooLarge extends Error {}
export class BundleFileFailed extends Error {
  constructor(readonly path: string) {
    super("bundle_file_failed");
  }
}

/**
 * Downloads every file of the jobs, one after another, and saves them with the jobs'
 * workbooks as one archive. `onProgress` is told after each file.
 */
export async function saveBundle(
  bundle: BundleResult,
  fileName: string,
  onProgress: (done: number, total: number) => void,
): Promise<string> {
  const files = bundle.jobs.flatMap((job) => job.files);
  const announced = files.reduce((sum, file) => sum + file.size, 0);
  if (announced > BUNDLE_LIMIT_BYTES) throw new BundleTooLarge();

  const entries = bundle.jobs.map((job) => ({
    path: `${job.folder}/${job.book.fileName}.xlsx`,
    data: buildWorkbook(job.book),
  }));
  let received = 0;
  for (const [index, file] of files.entries()) {
    onProgress(index, files.length);
    let data: Uint8Array;
    try {
      const response = await fetch(file.url);
      if (!response.ok) throw new Error(String(response.status));
      data = new Uint8Array(await response.arrayBuffer());
    } catch {
      throw new BundleFileFailed(file.path);
    }
    received += data.length;
    if (received > BUNDLE_LIMIT_BYTES) throw new BundleTooLarge();
    entries.push({ path: file.path, data });
  }
  onProgress(files.length, files.length);

  const name = `${fileName}.zip`;
  saveFile(buildZip(entries), name, "application/zip");
  return name;
}
