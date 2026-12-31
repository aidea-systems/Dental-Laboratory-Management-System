"use client";

import { useId, useState } from "react";
import { t } from "@/lib/i18n";

// How money is shown in the application, tried out on the website: the section is closed
// when the page loads and the amounts come only when the button is pressed (BUILD_PHASES
// 3.4). The amounts here are invented and written into the page; nothing is asked of a
// server.

const ROWS = ["invoiced", "paid", "left"] as const;

export function ClosedFigures() {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <figure
      aria-label={t("site.money.label")}
      className="rounded-md bg-white text-site-ink ring-1 ring-site-line"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <p className="text-lg font-semibold">{t("site.money.clinic")}</p>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-12 min-w-[10.5rem] items-center justify-center rounded-md bg-brand-700 px-4 font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 active:scale-[0.97]"
        >
          {open ? t("site.money.hide") : t("site.money.show")}
        </button>
      </div>

      <dl id={id} className="border-t border-site-line">
        {ROWS.map((row) => (
          <div
            key={row}
            className="flex min-h-12 items-center justify-between gap-4 border-b border-site-line px-4 py-2 sm:px-5"
          >
            <dt className="text-site-body">{t(`site.money.rows.${row}`)}</dt>
            <dd className="text-right">
              {open ? (
                // The amount comes into focus instead of jumping in. A transition, not a
                // keyframe, so a second press in the middle of it does not start it over.
                <span className="inline-block font-semibold tabular-nums transition-[opacity,filter] duration-200 ease-out-strong motion-reduce:transition-none starting:opacity-0 starting:blur-[3px]">
                  {t(`site.money.values.${row}`)}
                </span>
              ) : (
                <span className="text-site-muted">{t("site.money.closedValue")}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <figcaption className="px-4 py-3 text-sm text-site-muted sm:px-5">
        {t("site.money.caption")}
      </figcaption>
    </figure>
  );
}
