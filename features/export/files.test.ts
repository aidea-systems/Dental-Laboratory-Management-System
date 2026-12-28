import { describe, expect, it } from "vitest";
import { buildWorkbook, columnLetters, excelDay, sheetNames } from "./xlsx";
import { buildZip, crc32, joinBytes, safeName, uniquePath } from "./zip";

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** Reads an archive back the way an unzip program does: from the directory at its end. */
function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = text(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data), name).toBe(crc);
    files.set(name, data);
    at += 46 + nameLength;
  }
  return files;
}

describe("the ZIP writer", () => {
  it("knows the checksum every ZIP program expects", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it("writes an archive that reads back file by file, Croatian names included", () => {
    const entries = [
      { path: "2026-0007/posao.xlsx", data: new Uint8Array([1, 2, 3, 4]) },
      { path: "2026-0007/datoteke/Čeljust gornja.stl", data: new TextEncoder().encode("solid") },
      { path: "prazno.txt", data: new Uint8Array(0) },
    ];
    const files = readZip(joinBytes(buildZip(entries, new Date(2026, 11, 28, 10, 30))));
    expect([...files.keys()]).toEqual(entries.map((entry) => entry.path));
    expect(text(files.get("2026-0007/datoteke/Čeljust gornja.stl") as Uint8Array)).toBe("solid");
    expect(files.get("prazno.txt")?.length).toBe(0);
  });

  it("hands the files on as they are, without copying them", () => {
    const scan = new Uint8Array(1000);
    expect(buildZip([{ path: "a.stl", data: scan }])).toContain(scan);
  });

  it("makes a name every system can store", () => {
    expect(safeName('snimka: "gornja" <1>.stl')).toBe("snimka_ _gornja_ _1_.stl");
    expect(safeName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeName("  ...  ")).toBe("datoteka");
    expect(safeName("a\u0000b\nc")).toBe("a_b_c");
  });

  it("keeps two files with the same name apart", () => {
    const taken = new Set<string>();
    expect(uniquePath("posao/model.stl", taken)).toBe("posao/model.stl");
    expect(uniquePath("posao/Model.STL", taken)).toBe("posao/Model (2).STL");
    expect(uniquePath("posao/model.stl", taken)).toBe("posao/model (3).stl");
    expect(uniquePath("posao/bez-nastavka", taken)).toBe("posao/bez-nastavka");
    expect(uniquePath("posao/bez-nastavka", taken)).toBe("posao/bez-nastavka (2)");
  });
});

describe("the Excel writer", () => {
  const book = {
    sheets: [
      {
        name: "Poslovi",
        columns: [
          { header: "Broj" },
          { header: "Zaprimljen", type: "date" as const },
          { header: "Iznos", type: "money" as const },
          { header: "Količina", type: "number" as const },
          { header: "Napomena" },
        ],
        rows: [
          ["2026-0007", "2026-12-27", 1250.4, 2.5, '=SUM(A1:A9) <b> & "navodnici"'],
          ["0012", null, null, null, "šđčćž"],
        ],
      },
      { name: "Računi/2026: sve?", columns: [{ header: "Broj" }], rows: [] },
    ],
  };
  const files = readZip(buildWorkbook(book));
  const sheet = text(files.get("xl/worksheets/sheet1.xml") as Uint8Array);

  it("holds the parts Excel looks for", () => {
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    const workbook = text(files.get("xl/workbook.xml") as Uint8Array);
    expect(workbook).toContain('<sheet name="Poslovi" sheetId="1" r:id="rId1"/>');
    // A name Excel would refuse is made one it accepts.
    expect(workbook).toContain('<sheet name="Računi 2026  sve" sheetId="2" r:id="rId2"/>');
  });

  it("writes what a person typed as text, never as a formula or a number", () => {
    expect(sheet).toContain(
      '<c r="E2" t="inlineStr"><is><t xml:space="preserve">=SUM(A1:A9) &lt;b&gt; &amp; &quot;navodnici&quot;</t></is></c>',
    );
    // A job number that looks like a number keeps its zeros.
    expect(sheet).toContain(
      '<c r="A3" t="inlineStr"><is><t xml:space="preserve">0012</t></is></c>',
    );
    expect(sheet).toContain("šđčćž");
    expect(sheet).not.toContain("<f>");
  });

  it("writes dates and amounts as values Excel can sort and add up", () => {
    expect(sheet).toContain('<c r="B2" s="2"><v>46383</v></c>');
    expect(sheet).toContain('<c r="C2" s="3"><v>1250.4</v></c>');
    expect(sheet).toContain('<c r="D2"><v>2.5</v></c>');
  });

  it("leaves an empty cell out instead of writing zero", () => {
    expect(sheet).not.toContain('r="B3"');
    expect(sheet).not.toContain('r="C3"');
  });

  it("gives a book with no sheet one empty sheet", () => {
    expect(readZip(buildWorkbook({ sheets: [] })).has("xl/worksheets/sheet1.xml")).toBe(true);
  });
});

describe("the small rules of a workbook", () => {
  it("names columns the way Excel does", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetters)).toEqual([
      "A",
      "Z",
      "AA",
      "AB",
      "ZZ",
      "AAA",
    ]);
  });

  it("counts days from 30.12.1899 and refuses a date that does not exist", () => {
    expect(excelDay("1900-03-01")).toBe(61);
    expect(excelDay("2026-12-27")).toBe(46383);
    expect(excelDay("2026-02-30")).toBeNull();
    expect(excelDay("27.12.2026.")).toBeNull();
  });

  it("keeps sheet names short and different", () => {
    expect(sheetNames(["Poslovi", "poslovi", "", "x".repeat(40)])).toEqual([
      "Poslovi",
      "poslovi (2)",
      "List 3",
      "x".repeat(31),
    ]);
  });
});
