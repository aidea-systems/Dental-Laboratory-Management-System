// What a logo may be. The same limits are in the migration (20270120100000_logos.sql):
// `rules.test.ts` fails when the two differ.

/** The most a stored logo weighs: the bucket takes no more. */
export const LOGO_MAX_BYTES = 1024 * 1024;
/** The only kind of picture a logo is. */
export const LOGO_MIME_TYPE = "image/png";
/** The most the chosen file may weigh before it is made smaller in the browser. */
export const LOGO_SOURCE_MAX_MB = 5;
export const LOGO_SOURCE_MAX_BYTES = LOGO_SOURCE_MAX_MB * 1024 * 1024;
/**
 * The most pixels that are kept: a logo is drawn about six centimetres wide, and this is
 * enough for print. A larger picture is made smaller before it is sent.
 */
export const LOGO_BOX = { width: 600, height: 240 } as const;

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Whether these are the first bytes of a PNG, whatever the file is called. */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= PNG_START.length && PNG_START.every((byte, at) => bytes[at] === byte);
}

/** The size of a picture once it fits a box, sides in proportion. Never enlarged. */
export function fitWithin(
  width: number,
  height: number,
  box: { width: number; height: number },
): { width: number; height: number } {
  const scale = Math.min(1, box.width / width, box.height / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
