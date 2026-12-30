import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fitWithin, isPng, LOGO_BOX, LOGO_MAX_BYTES, LOGO_MIME_TYPE } from "./rules";

describe("what a logo may be", () => {
  it("is the same in the application and in the database", () => {
    const migration = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20270120100000_logos.sql"),
      "utf8",
    );
    expect(migration).toContain(
      `values ('logos', 'logos', false, ${LOGO_MAX_BYTES}, array['${LOGO_MIME_TYPE}'])`,
    );
    expect(migration).toContain(`check (size_bytes between 1 and ${LOGO_MAX_BYTES})`);
    expect(migration).toContain(`if p_size_bytes > ${LOGO_MAX_BYTES} then`);
  });

  it("is told by its first bytes, not by its name", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    expect(isPng(png)).toBe(true);
    expect(isPng(png.slice(0, 7))).toBe(false);
    // A JPEG and a PDF that somebody renamed.
    expect(isPng(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBe(false);
    expect(isPng(new TextEncoder().encode("%PDF-1.7 ..."))).toBe(false);
    expect(isPng(new Uint8Array())).toBe(false);
  });

  it("is made smaller to fit, in proportion, and never larger", () => {
    expect(fitWithin(1200, 240, LOGO_BOX)).toEqual({ width: 600, height: 120 });
    expect(fitWithin(1000, 1000, LOGO_BOX)).toEqual({ width: 240, height: 240 });
    expect(fitWithin(300, 100, LOGO_BOX)).toEqual({ width: 300, height: 100 });
    expect(fitWithin(1, 1, LOGO_BOX)).toEqual({ width: 1, height: 1 });
    // A line of a picture keeps one pixel of height.
    expect(fitWithin(6000, 2, LOGO_BOX)).toEqual({ width: 600, height: 1 });
  });
});
