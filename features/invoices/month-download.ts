import { saveFile } from "@/features/export/download";
import { buildZip, safeName, uniquePath, type ZipEntry } from "@/features/export/zip";
import { t } from "@/lib/i18n";
import { getInvoiceUrlAction, listInvoiceFilesAction } from "./actions";
import { invoiceFileName, invoiceListBook } from "./month-list";

// "Preuzmi sve s popisa": every invoice of the list as it is filtered (a month, for the
// accountant) in one ZIP file, with a list of them for Excel. Put together in the browser:
// each PDF comes straight from Storage through a link of its own, which the server gives
// only after the reader's permission was checked.

export type MonthDownload =
  | { status: "saved"; count: number; fileName: string }
  | { status: "nothing" }
  | { status: "tooMany" }
  | { status: "failed"; message?: string };

/**
 * Downloads the invoices of the list and saves them as one file. `query` is the list's
 * address after the question mark; `label` goes into the file's name (`2027-01`).
 */
export async function downloadInvoiceList(
  query: string,
  label: string,
  onProgress: (done: number, total: number) => void,
): Promise<MonthDownload> {
  const list = await listInvoiceFilesAction(query);
  if (list.status !== "success" || !list.data) return { status: "failed", message: list.message };
  if (list.data.tooMany) return { status: "tooMany" };
  if (list.data.invoices.length === 0) return { status: "nothing" };

  const taken = new Set<string>();
  const invoices = list.data.invoices.map((invoice) => ({
    ...invoice,
    path: uniquePath(invoiceFileName(invoice.number), taken),
  }));

  const entries: ZipEntry[] = [];
  for (const [index, invoice] of invoices.entries()) {
    onProgress(index, invoices.length);
    const link = await getInvoiceUrlAction(invoice.id);
    if (link.status !== "success" || !link.data) return { status: "failed", message: link.message };
    try {
      const response = await fetch(link.data.url);
      if (!response.ok) throw new Error(String(response.status));
      entries.push({ path: invoice.path, data: new Uint8Array(await response.arrayBuffer()) });
    } catch {
      return { status: "failed" };
    }
  }
  onProgress(invoices.length, invoices.length);

  entries.unshift({
    path: uniquePath(`${safeName(t("invoices.month.listFile"))}.xlsx`, taken),
    data: invoiceListBook(invoices),
  });
  const fileName = `${t("invoices.month.zipName")}-${safeName(label)}.zip`;
  saveFile(buildZip(entries), fileName, "application/zip");
  return { status: "saved", count: invoices.length, fileName };
}
