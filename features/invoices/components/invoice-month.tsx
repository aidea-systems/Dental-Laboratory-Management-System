"use client";

import { FolderDown } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { navigateWithProgress } from "@/components/layout/navigation-progress";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { todayInZagreb } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import {
  invoiceListPath,
  monthOf,
  monthRange,
  recentMonths,
  type InvoiceFilters,
} from "../filters";
import { downloadInvoiceList } from "../month-download";
import { MAX_INVOICES_PER_DOWNLOAD } from "../rules";

// The accountant's month (BUILD_PHASES Phase 12: "she can find and download a full month
// without help"): one choice narrows the list to a month of issue, one button downloads
// everything on the list. The owner has the same two.

type MonthNumber = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12";

/** How many months back the choice offers. Older ones are reached with the two dates. */
const MONTHS_OFFERED = 24;

/** `2027-01` as "Siječanj 2027.". */
function monthName(month: string): string {
  const number = String(Number(month.slice(5, 7))) as MonthNumber;
  return `${t(`overview.calendar.months.${number}`)} ${month.slice(0, 4)}.`;
}

export function InvoiceMonth({ base, filters }: { base: string; filters: InvoiceFilters }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ kind: "status" | "alert"; text: string } | null>(null);

  const today = todayInZagreb();
  const chosen = monthOf(filters);
  const months = recentMonths(today, MONTHS_OFFERED);
  if (chosen && !months.includes(chosen)) months.push(chosen);

  function choose(month: string) {
    const range = month === "" ? { from: null, to: null } : monthRange(month);
    if (!range) return;
    navigateWithProgress(
      (address) => router.push(address as Route),
      invoiceListPath(base, { ...filters, ...range, page: 1 }),
    );
  }

  function download() {
    if (pending) return;
    setMessage(null);
    startTransition(async () => {
      const query = invoiceListPath("", { ...filters, page: 1 }).replace(/^\?/, "");
      const result = await downloadInvoiceList(query, chosen ?? today, (done, total) =>
        setProgress({ done, total }),
      );
      setProgress(null);
      if (result.status === "saved") {
        setMessage({ kind: "status", text: tPlural("invoices.month.done", result.count) });
      } else if (result.status === "nothing") {
        setMessage({ kind: "alert", text: t("invoices.month.nothing") });
      } else if (result.status === "tooMany") {
        setMessage({
          kind: "alert",
          text: t("invoices.month.tooMany", { max: MAX_INVOICES_PER_DOWNLOAD }),
        });
      } else {
        setMessage({ kind: "alert", text: result.message ?? t("invoices.month.failed") });
      }
    });
  }

  return (
    <section
      aria-label={t("invoices.month.label")}
      className="mb-6 rounded-2xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label={t("invoices.month.label")}
          value={chosen ?? ""}
          onChange={(event) => choose(event.target.value)}
          wrapperClassName="min-w-56"
        >
          <option value="">{t("invoices.month.all")}</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {monthName(month)}
            </option>
          ))}
        </Select>
        <Button
          variant="secondary"
          loading={pending}
          icon={<FolderDown aria-hidden="true" className="size-5" />}
          onClick={download}
        >
          {t("invoices.month.download")}
        </Button>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        {t("invoices.month.hint")}
        {base.startsWith("/vlasnik") ? ` ${t("invoices.month.r1Only")}` : null}
      </p>
      {progress ? (
        <p role="status" className="mt-2 font-medium text-slate-800">
          {t("invoices.month.working", { done: progress.done, total: progress.total })}
        </p>
      ) : null}
      {message ? (
        <p
          role={message.kind}
          className={
            message.kind === "alert"
              ? "mt-2 font-medium text-red-800"
              : "mt-2 font-medium text-green-900"
          }
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
