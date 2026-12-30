"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { navigateWithProgress } from "@/components/layout/navigation-progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { JOB_PRIORITIES } from "@/features/jobs/labels";
import { t } from "@/lib/i18n";
import {
  isFiltered,
  jobListPath,
  MAX_QUERY_LENGTH,
  SORT_KEYS,
  type DeliveryFilter,
  type DueFilter,
  type JobFilters,
  type SortKey,
  type StatusFilter,
} from "../filters";
import type { FilterOptions } from "../queries";

// The search and the filters of the owner's list (SRS 17, 21.1). Nothing is kept here:
// every choice becomes an address, and the page is drawn again from it. A choice in a
// list applies at once; the search applies when it is sent.

const STATUSES: StatusFilter[] = ["production", "started", "correction", "done"];
const DUES: DueFilter[] = ["overdue", "soon", "none"];
const DELIVERIES: DeliveryFilter[] = ["waiting", "delivered"];

const STATUS_LABEL: Record<StatusFilter, string> = {
  production: t("overview.filters.production"),
  started: t("jobs.status.started"),
  correction: t("jobs.status.correction"),
  done: t("jobs.status.done"),
};
const DUE_LABEL: Record<DueFilter, string> = {
  overdue: t("overview.filters.overdue"),
  soon: t("overview.filters.soon"),
  none: t("overview.filters.noDeadline"),
};
const DELIVERY_LABEL: Record<DeliveryFilter, string> = {
  waiting: t("overview.filters.toDeliver"),
  delivered: t("overview.filters.delivered"),
};

/** The search box. Re-created when the search of the address changes, so it shows it. */
function SearchBox({ query, onSearch }: { query: string; onSearch: (query: string) => void }) {
  const [text, setText] = useState(query);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(text.trim());
  }

  return (
    <div className="flex flex-col gap-2">
      <form role="search" onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Input
          label={t("overview.search.label")}
          type="search"
          name="q"
          value={text}
          maxLength={MAX_QUERY_LENGTH}
          placeholder={t("overview.search.placeholder")}
          onChange={(event) => setText(event.target.value)}
          enterKeyHint="search"
          autoComplete="off"
          wrapperClassName="min-w-0 flex-1 basis-64"
        />
        <Button type="submit" icon={<Search aria-hidden="true" className="size-5" />}>
          {t("overview.search.submit")}
        </Button>
      </form>
      <p className="text-sm text-slate-600">{t("overview.search.hint")}</p>
    </div>
  );
}

export function JobFilters({
  base,
  filters,
  options,
  archive = false,
}: {
  /** The address of the list. */
  base: string;
  filters: JobFilters;
  options: FilterOptions;
  /** The archive holds finished and closed jobs: status, deadline and employee say nothing. */
  archive?: boolean;
}) {
  const router = useRouter();
  const filtered = isFiltered(filters);
  // Open when something is chosen in it, so the owner sees why the list is short.
  const [open, setOpen] = useState(filtered || filters.sort !== "default");

  /** Any change starts again from the first page. */
  function go(change: Partial<JobFilters>) {
    navigateWithProgress(
      (address) => router.push(address as Route),
      jobListPath(base, { ...filters, ...change, page: 1 }),
    );
  }

  // The usual order comes first: priority and deadline for the list, the newest first for
  // the archive.
  const sortKeys = SORT_KEYS.filter((key) => key !== "default" && key !== "archived");
  const extra = [
    filters.stageKey ? t("overview.filters.stage", { name: filters.stageKey }) : null,
    filters.completedThisMonth ? t("overview.filters.completedMonth") : null,
  ].filter((value): value is string => value !== null);

  return (
    <section aria-label={t("overview.filters.title")} className="mb-6 flex flex-col gap-4">
      <SearchBox key={filters.query} query={filters.query} onSearch={(query) => go({ query })} />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          aria-expanded={open}
          icon={<SlidersHorizontal aria-hidden="true" className="size-5" />}
          onClick={() => setOpen((value) => !value)}
        >
          {t("overview.filters.show")}
        </Button>
        {filtered || filters.sort !== "default" ? (
          <Link
            href={base as Route}
            className="inline-flex min-h-12 items-center gap-1 rounded-lg px-2 font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <X aria-hidden="true" className="size-5" />
            {t("overview.filters.clear")}
          </Link>
        ) : null}
      </div>

      {extra.length > 0 ? (
        <p className="text-slate-800">
          <span className="font-medium">{`${t("overview.filters.active")} `}</span>
          {extra.join(" · ")}
        </p>
      ) : null}

      {open ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {archive ? null : (
            <Select
              label={t("overview.filters.status")}
              value={filters.status ?? ""}
              onChange={(event) =>
                go({ status: STATUSES.find((status) => status === event.target.value) ?? null })
              }
            >
              <option value="">{t("overview.filters.anyStatus")}</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]}
                </option>
              ))}
            </Select>
          )}
          <Select
            label={t("overview.filters.clinic")}
            value={filters.clinicId ?? ""}
            onChange={(event) => go({ clinicId: event.target.value || null })}
          >
            <option value="">{t("overview.filters.anyClinic")}</option>
            {options.clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
          </Select>
          <Select
            label={t("overview.filters.workType")}
            value={filters.workTypeId ?? ""}
            onChange={(event) => go({ workTypeId: event.target.value || null })}
          >
            <option value="">{t("overview.filters.anyWorkType")}</option>
            {options.workTypes.map((workType) => (
              <option key={workType.id} value={workType.id}>
                {workType.name}
              </option>
            ))}
          </Select>
          {archive ? null : (
            <>
              <Select
                label={t("overview.filters.employee")}
                value={filters.assigneeId ?? ""}
                onChange={(event) => go({ assigneeId: event.target.value || null })}
              >
                <option value="">{t("overview.filters.anyEmployee")}</option>
                {options.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </Select>
              <Select
                label={t("overview.filters.priority")}
                value={filters.priority ?? ""}
                onChange={(event) =>
                  go({
                    priority:
                      JOB_PRIORITIES.find((priority) => priority === event.target.value) ?? null,
                  })
                }
              >
                <option value="">{t("overview.filters.anyPriority")}</option>
                {JOB_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {t(`jobs.priority.${priority}`)}
                  </option>
                ))}
              </Select>
              <Select
                label={t("overview.filters.due")}
                value={filters.due ?? ""}
                onChange={(event) =>
                  go({ due: DUES.find((due) => due === event.target.value) ?? null })
                }
              >
                <option value="">{t("overview.filters.anyDue")}</option>
                {DUES.map((due) => (
                  <option key={due} value={due}>
                    {DUE_LABEL[due]}
                  </option>
                ))}
              </Select>
              <Select
                label={t("overview.filters.delivery")}
                value={filters.delivery ?? ""}
                onChange={(event) =>
                  go({
                    delivery:
                      DELIVERIES.find((delivery) => delivery === event.target.value) ?? null,
                  })
                }
              >
                <option value="">{t("overview.filters.anyDelivery")}</option>
                {DELIVERIES.map((delivery) => (
                  <option key={delivery} value={delivery}>
                    {DELIVERY_LABEL[delivery]}
                  </option>
                ))}
              </Select>
            </>
          )}
          <Select
            label={t("overview.filters.sort")}
            value={filters.sort}
            onChange={(event) =>
              go({
                sort: SORT_KEYS.find((key) => key === event.target.value) ?? "default",
                descending: false,
              })
            }
          >
            <option value="default">
              {archive ? t("overview.sort.archived") : t("overview.sort.default")}
            </option>
            {sortKeys.map((key: SortKey) => (
              <option key={key} value={key}>
                {t(`overview.sort.${key}`)}
              </option>
            ))}
          </Select>
          {filters.sort === "default" ? null : (
            <Select
              label={t("overview.filters.direction")}
              value={filters.descending ? "desc" : "asc"}
              onChange={(event) => go({ descending: event.target.value === "desc" })}
            >
              <option value="asc">{t("overview.sort.ascending")}</option>
              <option value="desc">{t("overview.sort.descending")}</option>
            </Select>
          )}
        </div>
      ) : null}
    </section>
  );
}
