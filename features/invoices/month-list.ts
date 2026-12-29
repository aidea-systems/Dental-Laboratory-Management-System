import { buildWorkbook, type Cell, type SheetColumn } from "@/features/export/xlsx";
import { safeName } from "@/features/export/zip";
import { t } from "@/lib/i18n";
import type { InvoiceFileEntry } from "./schemas";

// What "Preuzmi sve s popisa" puts beside the PDFs: the name of each file and the list of
// the invoices for Excel.

/** `Racun-12-2027.pdf`: the invoice's number, with what a file name cannot hold replaced. */
export function invoiceFileName(number: string): string {
  const cleaned = number.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return safeName(t("invoices.pdf.fileName", { number: cleaned === "" ? "x" : cleaned }));
}

const COLUMNS: SheetColumn[] = [
  { header: t("invoices.month.columns.number"), width: 16 },
  { header: t("invoices.month.columns.clinic"), width: 32 },
  { header: t("invoices.month.columns.oib"), width: 16 },
  { header: t("invoices.month.columns.issueDate"), type: "date", width: 16 },
  { header: t("invoices.month.columns.deliveryDate"), type: "date", width: 16 },
  { header: t("invoices.month.columns.dueDate"), type: "date", width: 16 },
  { header: t("invoices.month.columns.amount"), type: "money", width: 14 },
  { header: t("invoices.month.columns.state"), width: 12 },
  { header: t("invoices.month.columns.source"), width: 22 },
  { header: t("invoices.month.columns.note"), width: 40 },
  { header: t("invoices.month.columns.file"), width: 28 },
];

/** The list of the invoices as a workbook: one row an invoice, the last column its file. */
export function invoiceListBook(invoices: (InvoiceFileEntry & { path: string })[]): Uint8Array {
  const rows: Cell[][] = invoices.map((invoice) => [
    invoice.number,
    invoice.clinicName,
    invoice.customerOib,
    invoice.issueDate,
    invoice.deliveryDate,
    invoice.dueDate,
    Number(invoice.amount),
    t(invoice.voided ? "invoices.month.voided" : "invoices.month.valid"),
    t(`invoices.source.${invoice.source}`),
    invoice.note,
    invoice.path,
  ]);
  return buildWorkbook({ sheets: [{ name: t("invoices.month.sheet"), columns: COLUMNS, rows }] });
}
