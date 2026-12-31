import { t } from "@/lib/i18n";

// A job as a doctor sees it while the prototype waits for the doctor's decision, and the
// clinic's debt as its own page says it. The application's own words, invented values.
// A picture made of text: the two "buttons" cannot be pressed, so they are not buttons.

const MOCK_BUTTON =
  "flex min-h-12 items-center justify-center rounded-xl px-4 text-center font-semibold";

export function ClinicJob({ className }: { className?: string }) {
  return (
    <figure aria-label={t("site.clinic.label")} className={className}>
      <div className="rounded-md bg-white text-site-ink ring-1 ring-site-line">
        <div className="px-4 pt-5 pb-4 sm:px-5">
          <p className="text-sm font-medium text-site-muted tabular-nums">
            {t("site.clinic.number")}
          </p>
          <p className="mt-1 text-xl leading-tight font-semibold">{t("site.clinic.work")}</p>
        </div>
        <p className="bg-brand-50 px-4 py-3 font-semibold text-brand-900 sm:px-5">
          {t("site.clinic.state")}
        </p>
        <dl className="flex items-baseline justify-between gap-3 px-4 py-3 text-[0.9375rem] sm:px-5">
          <dt className="text-site-body">{t("site.clinic.expected")}</dt>
          <dd className="font-semibold tabular-nums">{t("site.clinic.expectedDate")}</dd>
        </dl>
        <div className="grid gap-2 border-t border-site-line px-4 py-4 sm:grid-cols-2 sm:px-5">
          <p className={`${MOCK_BUTTON} bg-brand-700 text-white`}>{t("site.clinic.approve")}</p>
          <p className={`${MOCK_BUTTON} ring-1 ring-site-line ring-inset`}>
            {t("site.clinic.correct")}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-md bg-site-plaster px-4 py-4 text-site-ink sm:px-5">
        <p className="text-site-body">{t("site.clinic.debtTitle")}</p>
        <p className="font-semibold tabular-nums">{t("site.clinic.debtTotal")}</p>
      </div>

      <figcaption className="mt-3 text-sm text-site-muted">{t("site.clinic.caption")}</figcaption>
    </figure>
  );
}
