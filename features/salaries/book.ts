import type { Cell, ExportBook, Sheet, SheetColumn } from "@/features/export/xlsx";
import { t } from "@/lib/i18n";
import { monthName } from "./months";
import { monthResult, yearResult, type MonthResult, type YearExport } from "./schemas";

// The Excel file of "Mjesečni rezultat" (BUILD_PHASES Phase 14): the months of a year
// with both kinds of revenue side by side, and what was entered for each employee. It is
// the owner's own estimate, not an accounting document.

const c = (key: keyof typeof COLUMNS) => t(COLUMNS[key]);

const COLUMNS = {
  month: "salaries.result.export.columns.month",
  invoiced: "salaries.result.export.columns.invoiced",
  collected: "salaries.result.export.columns.collected",
  materials: "salaries.result.export.columns.materials",
  materialsComplete: "salaries.result.export.columns.materialsComplete",
  salaries: "salaries.result.export.columns.salaries",
  paidOut: "salaries.result.export.columns.paidOut",
  external: "salaries.result.export.columns.external",
  resultInvoiced: "salaries.result.export.columns.resultInvoiced",
  marginInvoiced: "salaries.result.export.columns.marginInvoiced",
  resultCollected: "salaries.result.export.columns.resultCollected",
  marginCollected: "salaries.result.export.columns.marginCollected",
  employee: "salaries.result.export.columns.employee",
  amount: "salaries.result.export.columns.amount",
  hours: "salaries.result.export.columns.hours",
  paidOutOne: "salaries.result.export.columns.paidOutOne",
  note: "salaries.result.export.columns.note",
} as const;

function column(header: string, type: SheetColumn["type"], width: number): SheetColumn {
  return { header, type, width };
}

function yesNo(value: boolean): string {
  return t(value ? "salaries.result.export.yes" : "salaries.result.export.no");
}

/** The cells both kinds of revenue share, then each kind's result and margin. */
function resultCells(
  invoiced: MonthResult,
  collected: MonthResult,
  paidOut: number | null,
): Cell[] {
  return [
    invoiced.revenue,
    collected.revenue,
    invoiced.materials,
    yesNo(!invoiced.materialsIncomplete),
    // A month without salaries has an empty cell, never a zero (D24).
    invoiced.salariesMissing ? null : invoiced.salaries,
    paidOut,
    invoiced.externalCosts,
    invoiced.result,
    invoiced.margin,
    collected.result,
    collected.margin,
  ];
}

export function yearResultBook(data: YearExport): ExportBook {
  const { year, months } = data.result;
  const paidOut = months
    .map((month) => month.paidOut)
    .filter((value): value is number => value !== null);

  const result: Sheet = {
    name: t("salaries.result.export.resultSheet"),
    columns: [
      column(c("month"), "text", 18),
      column(c("invoiced"), "money", 14),
      column(c("collected"), "money", 14),
      column(c("materials"), "money", 14),
      column(c("materialsComplete"), "text", 14),
      column(c("salaries"), "money", 14),
      column(c("paidOut"), "money", 14),
      column(c("external"), "money", 14),
      column(c("resultInvoiced"), "money", 16),
      column(c("marginInvoiced"), "number", 12),
      column(c("resultCollected"), "money", 16),
      column(c("marginCollected"), "number", 12),
    ],
    rows: [
      ...months.map((month): Cell[] => [
        monthName(month.month),
        ...resultCells(
          monthResult(month, "invoiced"),
          monthResult(month, "collected"),
          month.paidOut,
        ),
      ]),
      [
        t("salaries.result.total", { year }),
        ...resultCells(
          yearResult(months, "invoiced"),
          yearResult(months, "collected"),
          paidOut.length === 0
            ? null
            : paidOut.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100,
        ),
      ],
    ],
  };

  const salaries: Sheet = {
    name: t("salaries.result.export.salarySheet"),
    columns: [
      column(c("month"), "text", 18),
      column(c("employee"), "text", 28),
      column(c("amount"), "money", 14),
      column(c("hours"), "number", 12),
      column(c("paidOutOne"), "money", 14),
      column(c("note"), "text", 40),
    ],
    rows: data.salaries.map((row): Cell[] => [
      monthName(row.month),
      row.name,
      row.amount,
      row.hours,
      row.paidOut,
      row.note ?? "",
    ]),
  };

  return {
    fileName: `${t("salaries.result.export.file")}-${year}-${data.today}`,
    sheets: [result, salaries],
  };
}
