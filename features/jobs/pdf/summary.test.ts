// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { drawJobSummaryPdf, type JobSummaryPage } from "./summary-layout";

// "Posao skraćeno" is drawn and read back as text: the two boxes of the job are on the
// sheet, with Croatian letters, and nothing else is. Every name here is invented.

const fonts = {
  regular: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans.ttf"))),
  bold: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans-Bold.ttf"))),
};

function summary(description: string): JobSummaryPage {
  return {
    documentTitle: "Posao JOB-0042",
    title: "Đurđa Šćepić",
    subtitle: "Posao JOB-0042 · izrađeno 02.01.2027.",
    sections: [
      {
        heading: "Pregled",
        rows: [
          ["Ordinacija", "Ordinacija Čižmek"],
          ["Doktor", "dr. Željka Đurić"],
          ["Vrsta rada", "Cirkonska krunica"],
          ["Rok", "14.01.2027."],
          ["Opis", description],
        ],
      },
      {
        heading: "Pacijent",
        rows: [
          ["Ime pacijenta", "Đurđa Šćepić"],
          ["Oznaka pacijenta", ""],
          ["Opis slučaja", "Boja A2.\nPaziti na zagriz."],
        ],
      },
    ],
  };
}

async function textOf(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true }).promise;
  const parts: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    for (const item of content.items) if ("str" in item) parts.push(item.str);
  }
  return { pages: document.numPages, text: parts.join(" ").replace(/\s+/g, " ") };
}

describe("the job summary PDF", () => {
  it("holds both boxes, with Croatian letters", async () => {
    const { pages, text } = await textOf(await drawJobSummaryPdf(summary("Most 14–16."), fonts));
    expect(pages).toBe(1);
    for (const part of [
      "Đurđa Šćepić",
      "Posao JOB-0042 · izrađeno 02.01.2027.",
      "Pregled",
      "Ordinacija Čižmek",
      "dr. Željka Đurić",
      "Cirkonska krunica",
      "14.01.2027.",
      "Most 14–16.",
      "Pacijent",
      "Boja A2.",
      "Paziti na zagriz.",
    ]) {
      expect(text).toContain(part);
    }
  });

  it("shows a dash for a fact that is not filled in", async () => {
    const { text } = await textOf(await drawJobSummaryPdf(summary("Most."), fonts));
    expect(text).toMatch(/Oznaka pacijenta\s+–/);
  });

  it("goes on to a second page when the description is long", async () => {
    const long = Array.from({ length: 400 }, (_, index) => `Rečenica broj ${index + 1}.`).join(" ");
    const { pages, text } = await textOf(await drawJobSummaryPdf(summary(long), fonts));
    expect(pages).toBeGreaterThan(1);
    expect(text).toContain("Rečenica broj 400.");
    expect(text).toContain("Paziti na zagriz.");
  });
});
