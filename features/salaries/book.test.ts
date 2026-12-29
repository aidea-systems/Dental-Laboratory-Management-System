import { describe, expect, it } from "vitest";
import { yearResultBook } from "./book";
import type { YearExport } from "./schemas";

const DATA: YearExport = {
  today: "2027-02-14",
  result: {
    year: 2027,
    months: [
      {
        month: "2027-01",
        invoiced: 250,
        collected: 120,
        materials: 2.01,
        materialsIncomplete: false,
        salaries: 1400,
        paidOut: 1100,
        externalCosts: 40,
      },
      {
        month: "2027-02",
        invoiced: 0,
        collected: 300,
        materials: 21.01,
        materialsIncomplete: true,
        salaries: null,
        paidOut: null,
        externalCosts: 55.25,
      },
    ],
  },
  salaries: [
    { month: "2027-01", name: "Ana Test", amount: 1100, hours: 168, paidOut: 1100, note: null },
    { month: "2027-01", name: "Iva Test", amount: 300, hours: null, paidOut: null, note: "Pola" },
  ],
};

describe("the Excel file of the monthly result", () => {
  const book = yearResultBook(DATA);
  const [result, salaries] = book.sheets;

  it("is named after the year and the day", () => {
    expect(book.fileName).toBe("mjesecni-rezultat-2027-2027-02-14");
    expect(book.sheets.map((sheet) => sheet.name)).toEqual(["Rezultat", "Plaće"]);
  });

  it("has a row per month with both kinds of revenue and both results", () => {
    // January by hand: 250.00 - 2.01 - 1,400.00 - 40.00 = -1,192.01 (-476.8 %);
    //                  120.00 - 2.01 - 1,400.00 - 40.00 = -1,322.01 (-1,101.7 %)
    expect(result?.rows[0]).toEqual([
      "Siječanj 2027.",
      250,
      120,
      2.01,
      "Da",
      1400,
      1100,
      40,
      -1192.01,
      -476.8,
      -1322.01,
      -1101.7,
    ]);
  });

  it("leaves the cell empty where there is no salary or no margin, never a zero", () => {
    // February: no revenue invoiced, so no margin; no salaries entered; materials marked.
    // 0 - 21.01 - 55.25 = -76.26; 300.00 - 21.01 - 55.25 = 223.74 (74.6 %)
    expect(result?.rows[1]).toEqual([
      "Veljača 2027.",
      0,
      300,
      21.01,
      "Ne",
      null,
      null,
      55.25,
      -76.26,
      null,
      223.74,
      74.6,
    ]);
  });

  it("ends with the year", () => {
    // invoiced 250.00, collected 420.00, materials 23.02, salaries 1,400.00, external 95.25
    // 250.00 - 23.02 - 1,400.00 - 95.25 = -1,268.27 (-507.3 %)
    // 420.00 - 23.02 - 1,400.00 - 95.25 = -1,098.27 (-261.5 %)
    expect(result?.rows[2]).toEqual([
      "Ukupno 2027.",
      250,
      420,
      23.02,
      "Ne",
      // The salaries that are entered; February's are missing, and its own row says so.
      1400,
      1100,
      95.25,
      -1268.27,
      -507.3,
      -1098.27,
      -261.5,
    ]);
    expect(result?.rows).toHaveLength(3);
  });

  it("has as many headings as cells", () => {
    for (const sheet of book.sheets) {
      for (const row of sheet.rows) expect(row).toHaveLength(sheet.columns.length);
    }
  });

  it("lists what was entered for each employee", () => {
    expect(salaries?.rows).toEqual([
      ["Siječanj 2027.", "Ana Test", 1100, 168, 1100, ""],
      ["Siječanj 2027.", "Iva Test", 300, null, null, "Pola"],
    ]);
  });
});
