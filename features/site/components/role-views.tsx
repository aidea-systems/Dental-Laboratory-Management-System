"use client";

import { EyeOff } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

// The same job as each of the four roles sees it: the visitor picks a role and the rows
// that role cannot read say so. It is what the database really allows (BUILD_PHASES 4.8):
// an employee reads the patient's name (the job is called by it; the owner, 2027-01-01)
// and no money, a doctor nobody of the laboratory and no material, the accountant only
// the invoice. All values are invented.

const ROLES = ["owner", "employee", "dentist", "accountant"] as const;
type Role = (typeof ROLES)[number];

const ROWS = [
  "work",
  "clinic",
  "patient",
  "state",
  "assignee",
  "due",
  "material",
  "price",
  "invoice",
] as const;
type Row = (typeof ROWS)[number];

const READS: Record<Role, readonly Row[]> = {
  owner: ROWS,
  employee: ["work", "clinic", "patient", "state", "assignee", "due", "material"],
  dentist: ["work", "clinic", "patient", "state", "due", "price", "invoice"],
  accountant: ["clinic", "invoice"],
};

function valueOf(row: Row, role: Role): string {
  // A doctor is told that the work is being made, not which stage or who has it.
  if (row === "state" && role === "dentist") return t("site.roles.values.stateDentist");
  return t(`site.roles.values.${row}`);
}

export function RoleViews() {
  const [role, setRole] = useState<Role>("owner");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function choose(index: number) {
    const next = ROLES[(index + ROLES.length) % ROLES.length] ?? "owner";
    setRole(next);
    tabs.current[ROLES.indexOf(next)]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      Home: 0,
      End: ROLES.length - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(target);
  }

  const reads = READS[role];

  return (
    <div>
      <div
        role="tablist"
        aria-label={t("site.roles.tabs")}
        className="grid grid-cols-2 gap-1 rounded-lg bg-site-plaster p-1 sm:grid-cols-4"
      >
        {ROLES.map((item, index) => {
          const selected = item === role;
          return (
            <button
              key={item}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${item}`}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setRole(item)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "min-h-12 rounded-md px-3 text-base transition-[background-color,color,box-shadow,transform] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 active:scale-[0.97]",
                selected
                  ? "bg-white font-semibold text-site-ink shadow-[0_1px_2px_rgb(6_32_31/0.16)]"
                  : "font-medium text-site-body hover:text-site-ink",
              )}
            >
              {t(`site.roles.${item}.name`)}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${role}`}
        className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
      >
        <figure
          aria-label={t("site.roles.label")}
          className="rounded-md bg-white text-site-ink ring-1 ring-site-line"
        >
          <dl>
            {ROWS.map((row) => {
              const visible = reads.includes(row);
              return (
                <div
                  key={row}
                  className="grid min-h-12 grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-3 border-b border-site-line px-4 py-2 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:px-5"
                >
                  <dt className="text-[0.9375rem] text-site-body">{t(`site.roles.rows.${row}`)}</dt>
                  {/* The key changes only when a row opens or closes, so only those rows
                      fade in: what stays the same does not move. */}
                  <dd
                    key={visible ? valueOf(row, role) : "hidden"}
                    className="animate-fade-in text-[0.9375rem] motion-reduce:animate-none"
                  >
                    {visible ? (
                      <span className="font-semibold tabular-nums">{valueOf(row, role)}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-site-muted">
                        <EyeOff aria-hidden="true" className="size-4 shrink-0" />
                        {t("site.roles.hidden")}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <figcaption className="px-4 py-3 text-sm text-site-muted sm:px-5">
            {t("site.job.caption")}
          </figcaption>
        </figure>

        <dl className="grid content-start gap-5 sm:grid-cols-2 lg:grid-cols-1">
          <div>
            <dt className="text-sm font-semibold text-site-ink">{t("site.roles.sees")}</dt>
            <dd className="mt-1 text-site-body">{t(`site.roles.${role}.sees`)}</dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-site-ink">{t("site.roles.hidden")}</dt>
            <dd className="mt-1 text-site-body">{t(`site.roles.${role}.hidden`)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
