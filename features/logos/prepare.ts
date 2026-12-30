import {
  fitWithin,
  isPng,
  LOGO_BOX,
  LOGO_MAX_BYTES,
  LOGO_MIME_TYPE,
  LOGO_SOURCE_MAX_BYTES,
} from "./rules";

// Makes the chosen picture ready to be a logo, in the browser: checks that it really is a
// PNG, draws it no larger than a document needs and writes it out again as a plain PNG.
// What is stored is therefore always small, and always a picture the PDF code can read,
// whatever program the chosen file came from.

export type PreparedLogo =
  { ok: true; file: File } | { ok: false; problem: "type" | "tooLarge" | "unreadable" };

export async function prepareLogo(chosen: File): Promise<PreparedLogo> {
  if (chosen.size > LOGO_SOURCE_MAX_BYTES) return { ok: false, problem: "tooLarge" };
  let start: Uint8Array;
  try {
    start = new Uint8Array(await chosen.slice(0, 8).arrayBuffer());
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  if (!isPng(start)) return { ok: false, problem: "type" };

  try {
    const picture = await createImageBitmap(chosen);
    const size = fitWithin(picture.width, picture.height, LOGO_BOX);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return { ok: false, problem: "unreadable" };
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, 0, 0, size.width, size.height);
    picture.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, LOGO_MIME_TYPE),
    );
    if (!blob || blob.size === 0) return { ok: false, problem: "unreadable" };
    if (blob.size > LOGO_MAX_BYTES) return { ok: false, problem: "tooLarge" };
    return { ok: true, file: new File([blob], "logo.png", { type: LOGO_MIME_TYPE }) };
  } catch {
    return { ok: false, problem: "unreadable" };
  }
}
