import { t } from "@/lib/i18n";
import { z } from "@/lib/validation/zod";

// A clinic's purchase order ("narudžbenica") for kinds of work of one job (the owner,
// 2027-01-02): made by a doctor on the job's page, before the invoice. It lists what is
// ordered and nothing else: no price, no material and nothing of a patient.

/** An order of a job, as its list shows it. */
export interface JobOrder {
  id: string;
  number: string;
  orderDate: string;
  /** Taken back by the clinic. It keeps its number and stays on the list. */
  cancelled: boolean;
  /** The kinds of work it is for, as they were named that day: "Krunica × 2, Most". */
  items: string;
  workTypeIds: string[];
}

/** What an order's PDF is drawn from. */
export interface JobOrderDocument {
  number: string;
  orderDate: string;
  jobNumber: string;
  dentistName: string | null;
  buyer: { name: string; address: string | null; oib: string | null };
  supplier: { name: string; address: string | null; oib: string | null };
  items: { position: number; name: string; quantity: number }[];
}

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

function party(value: unknown): JobOrderDocument["buyer"] | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  if (typeof data.name !== "string") return null;
  return { name: data.name, address: textOrNull(data.address), oib: textOrNull(data.oib) };
}

/** Reads what `job_order_document` returns. Null when it is not what was expected. */
export function readJobOrderDocument(value: unknown): JobOrderDocument | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  const buyer = party(data.buyer);
  const supplier = party(data.supplier);
  if (
    typeof data.number !== "string" ||
    typeof data.order_date !== "string" ||
    typeof data.job_number !== "string" ||
    !buyer ||
    !supplier ||
    !Array.isArray(data.items)
  ) {
    return null;
  }
  const items: JobOrderDocument["items"] = [];
  for (const raw of data.items) {
    if (typeof raw !== "object" || raw === null) return null;
    const item = raw as Record<string, unknown>;
    if (
      typeof item.position !== "number" ||
      typeof item.name !== "string" ||
      typeof item.quantity !== "number"
    ) {
      return null;
    }
    items.push({ position: item.position, name: item.name, quantity: item.quantity });
  }
  return {
    number: data.number,
    orderDate: data.order_date,
    jobNumber: data.job_number,
    dentistName: textOrNull(data.dentist_name),
    buyer,
    supplier,
    items,
  };
}

/** The name under which the form sends each ticked kind of work. */
export const ORDER_KIND_FIELD = "kind";

/** "Kreiraj narudžbenicu": the job and the kinds of work that were ticked. */
export const createJobOrderSchema = z.object({
  jobId: z.uuid({ error: t("orders.notFound") }),
  workTypeIds: z
    .array(z.uuid({ error: t("orders.errors.itemsInvalid") }))
    .min(1, t("orders.errors.nothingChosen"))
    .max(20, t("orders.errors.itemsInvalid")),
});
