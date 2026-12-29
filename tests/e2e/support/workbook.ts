import { expect } from "@playwright/test";
import { crc32 } from "../../../features/export/zip";

// Reading back what an export made: a ZIP without compression, and the sheets of a
// workbook as text.

/** The files of an archive that was made without compression, by name. */
export function unzip(bytes: Buffer): Map<string, Buffer> {
  const end = bytes.length - 22;
  expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
  const files = new Map<string, Buffer>();
  let at = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < bytes.readUInt16LE(end + 10); index += 1) {
    const size = bytes.readUInt32LE(at + 24);
    const nameLength = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data), name).toBe(bytes.readUInt32LE(at + 16));
    files.set(name, data);
    at += 46 + nameLength;
  }
  return files;
}

/** The text of every sheet of a workbook, in order. */
export function sheets(workbook: Buffer): string[] {
  const files = unzip(workbook);
  return [...files.keys()]
    .filter((name) => name.startsWith("xl/worksheets/"))
    .map((name) => (files.get(name) as Buffer).toString("utf8"));
}
