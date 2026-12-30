"use client";

import { Search, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { navigateWithProgress } from "@/components/layout/navigation-progress";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import {
  hasInvoiceFilters,
  invoiceListPath,
  readFilterDate,
  type InvoiceFilters as Filters,
} from "../filters";
import type { InvoiceClinic } from "../queries";
import { INVOICE_NUMBER_MAX } from "../rules";

// The filters of a list of invoices (SRS 2.4: by date, invoice number and clinic). Nothing
// is kept after sending: the choices become an address, and the page is drawn again from
// it. The parent gives this a `key` made of the filters, so the fields show the address.

export function InvoiceFilters({
  base,
  filters,
  clinics,
}: {
  /** The address of the list. */
  base: string;
  filters: Filters;
  clinics: InvoiceClinic[];
}) {
  const router = useRouter();
  const [clinicId, setClinicId] = useState(filters.clinicId ?? "");
  const [dateError, setDateError] = useState<{ from?: string; to?: string }>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const typed = (name: string) => String(data.get(name) ?? "").trim();
    const from = typed("od");
    const to = typed("do");
    const errors = {
      from: from !== "" && !readFilterDate(from) ? t("validation.date.invalid") : undefined,
      to: to !== "" && !readFilterDate(to) ? t("validation.date.invalid") : undefined,
    };
    setDateError(errors);
    if (errors.from || errors.to) return;

    navigateWithProgress(
      (address) => router.push(address as Route),
      invoiceListPath(base, {
        number: typed("broj"),
        clinicId: clinicId || null,
        from: readFilterDate(from),
        to: readFilterDate(to),
        overdue: filters.overdue,
      }),
    );
  }

  return (
    <section aria-label={t("invoices.filters.title")} className="mb-6">
      <form
        role="search"
        onSubmit={submit}
        noValidate
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Input
          label={t("invoices.filters.number")}
          type="search"
          name="broj"
          defaultValue={filters.number}
          maxLength={INVOICE_NUMBER_MAX}
          enterKeyHint="search"
          autoComplete="off"
        />
        <Select
          label={t("invoices.filters.clinic")}
          name="ordinacija"
          value={clinicId}
          onChange={(event) => setClinicId(event.target.value)}
        >
          <option value="">{t("invoices.filters.allClinics")}</option>
          {clinics.map((clinic) => (
            <option key={clinic.id} value={clinic.id}>
              {clinic.name}
            </option>
          ))}
        </Select>
        <DateInput
          label={t("invoices.filters.from")}
          name="od"
          defaultValue={filters.from}
          error={dateError.from}
        />
        <DateInput
          label={t("invoices.filters.to")}
          name="do"
          defaultValue={filters.to}
          error={dateError.to}
        />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 xl:col-span-4">
          <Button type="submit" icon={<Search aria-hidden="true" className="size-5" />}>
            {t("invoices.filters.apply")}
          </Button>
          {hasInvoiceFilters(filters) ? (
            <Link
              href={base as Route}
              className="inline-flex min-h-12 items-center gap-1 rounded-lg px-2 font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <X aria-hidden="true" className="size-5" />
              {t("invoices.filters.clear")}
            </Link>
          ) : null}
        </div>
      </form>
    </section>
  );
}
