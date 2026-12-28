// An Excel workbook (.xlsx) made from rows, in the browser or on the server: a ZIP of a
// few XML files. Text cells are written as text, so nothing a person typed ("=1+1", a
// LOT number with leading zeros) is ever taken for a formula or a number.

import { buildZip, joinBytes } from "./zip";

/** How the cells of a column are written. A date is given as `2026-12-27`. */
export type ColumnType = "text" | "number" | "date" | "money";

export interface SheetColumn {
  header: string;
  type?: ColumnType;
  /** Width in characters. */
  width?: number;
}

export type Cell = string | number | null;

export interface Sheet {
  name: string;
  columns: SheetColumn[];
  rows: Cell[][];
}

export interface ExportBook {
  /** Without the extension. */
  fileName: string;
  sheets: Sheet[];
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const DOC_RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function escapeXml(value: string): string {
  return (
    value
      // XML 1.0 has no way to write these at all.
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

/** A1, B1, ..., Z1, AA1. */
export function columnLetters(index: number): string {
  let letters = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters;
  }
  return letters;
}

/** The number Excel keeps for a day: days since 30.12.1899. Null for anything else. */
export function excelDay(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const back = new Date(time);
  if (
    back.getUTCFullYear() !== year ||
    back.getUTCMonth() !== month - 1 ||
    back.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.round((time - Date.UTC(1899, 11, 30)) / 86_400_000);
}

/** Excel allows 31 characters and none of `[ ] : * ? / \`; two sheets cannot share a name. */
export function sheetNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((name, index) => {
    const base =
      name
        .replace(/[[\]:*?/\\]/g, " ")
        .trim()
        .slice(0, 31) || `List ${index + 1}`;
    let candidate = base;
    for (let count = 2; taken.has(candidate.toLowerCase()); count += 1) {
      const suffix = ` (${count})`;
      candidate = base.slice(0, 31 - suffix.length) + suffix;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

const STYLE = { header: 1, date: 2, money: 3 } as const;

function textCell(reference: string, value: string, style?: number): string {
  const styled = style ? ` s="${style}"` : "";
  return `<c r="${reference}" t="inlineStr"${styled}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function cellXml(reference: string, value: Cell, type: ColumnType): string {
  if (value === null || value === "") return "";
  if (type === "date" && typeof value === "string") {
    const day = excelDay(value);
    return day === null
      ? textCell(reference, value)
      : `<c r="${reference}" s="${STYLE.date}"><v>${day}</v></c>`;
  }
  if (
    (type === "number" || type === "money") &&
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    const styled = type === "money" ? ` s="${STYLE.money}"` : "";
    return `<c r="${reference}"${styled}><v>${value}</v></c>`;
  }
  return textCell(reference, String(value));
}

function sheetXml(sheet: Sheet, first: boolean): string {
  const widths = sheet.columns
    .map((column, index) => {
      const width = Math.min(Math.max(column.width ?? column.header.length + 2, 6), 80);
      return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");
  const header = sheet.columns
    .map((column, index) => textCell(`${columnLetters(index)}1`, column.header, STYLE.header))
    .join("");
  const rows = sheet.rows
    .map((row, rowIndex) => {
      const cells = sheet.columns
        .map((column, index) =>
          cellXml(
            `${columnLetters(index)}${rowIndex + 2}`,
            row[index] ?? null,
            column.type ?? "text",
          ),
        )
        .join("");
      return `<row r="${rowIndex + 2}">${cells}</row>`;
    })
    .join("");
  return (
    `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"${first ? ' tabSelected="1"' : ""}>` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${widths}</cols><sheetData><row r="1">${header}</row>${rows}</sheetData></worksheet>`
  );
}

const STYLES =
  `${XML}<styleSheet xmlns="${MAIN}">` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `</cellXfs></styleSheet>`;

/** The bytes of the workbook. A book without a sheet gets one empty sheet: Excel needs one. */
export function buildWorkbook(book: Pick<ExportBook, "sheets">): Uint8Array {
  const sheets = book.sheets.length > 0 ? book.sheets : [{ name: "List 1", columns: [], rows: [] }];
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const encoder = new TextEncoder();
  const file = (path: string, xml: string) => ({ path, data: encoder.encode(xml) });

  const contentTypes =
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    sheets
      .map(
        (_, index) =>
          `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("") +
    `</Types>`;
  const rootRels =
    `${XML}<Relationships xmlns="${RELS}">` +
    `<Relationship Id="rId1" Type="${DOC_RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook =
    `${XML}<workbook xmlns="${MAIN}" xmlns:r="${DOC_RELS}"><sheets>` +
    names
      .map(
        (name, index) =>
          `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
      )
      .join("") +
    `</sheets></workbook>`;
  const workbookRels =
    `${XML}<Relationships xmlns="${RELS}">` +
    sheets
      .map(
        (_, index) =>
          `<Relationship Id="rId${index + 1}" Type="${DOC_RELS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
      )
      .join("") +
    `<Relationship Id="rId${sheets.length + 1}" Type="${DOC_RELS}/styles" Target="styles.xml"/></Relationships>`;

  return joinBytes(
    buildZip(
      [
        file("[Content_Types].xml", contentTypes),
        file("_rels/.rels", rootRels),
        file("xl/workbook.xml", workbook),
        file("xl/_rels/workbook.xml.rels", workbookRels),
        file("xl/styles.xml", STYLES),
        ...sheets.map((sheet, index) =>
          file(`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet, index === 0)),
        ),
      ],
      new Date(),
    ),
  );
}
