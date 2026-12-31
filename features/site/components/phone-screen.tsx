import { Circle, CircleDot, Plus } from "lucide-react";
import { t } from "@/lib/i18n";

// "Završi fazu" as an employee sees it on a phone, with the application's own words and
// invented values. It is a picture made of text: nothing in it can be pressed, so
// nothing in it is a button.

const MOCK_FIELD = "rounded-lg px-3 py-2 ring-1 ring-site-line";

export function PhoneScreen({ className }: { className?: string }) {
  return (
    <figure aria-label={t("site.phone.label")} className={className}>
      <div className="mx-auto w-[18.5rem] max-w-full rounded-[2.25rem] bg-brand-950 p-2.5 shadow-[0_34px_60px_-30px_rgb(2_20_19/0.55)]">
        <div className="overflow-hidden rounded-[1.7rem] bg-white px-4 pt-6 pb-5 text-[0.9375rem] leading-snug text-site-ink">
          <p className="text-xl font-semibold">{t("site.phone.screenTitle")}</p>
          <p className="mt-1 text-sm text-site-body">{t("site.phone.forStage")}</p>

          <p className="mt-5 font-semibold">{t("site.phone.materials")}</p>
          <div className={`mt-2 ${MOCK_FIELD} py-3`}>
            <p className="font-semibold">{t("site.phone.materialName")}</p>
            <p className="mt-0.5 text-sm text-site-body tabular-nums">{t("site.phone.lot")}</p>
            <p className="mt-3 text-sm text-site-body">{t("site.phone.quantityLabel")}</p>
            <p className={`mt-1 ${MOCK_FIELD} tabular-nums`}>{t("site.phone.quantity")}</p>
          </div>
          <p className="mt-3 flex items-center gap-1.5 font-semibold text-brand-800">
            <Plus aria-hidden="true" className="size-4 shrink-0" />
            {t("site.phone.add")}
          </p>

          <p className="mt-5 text-site-body">{t("site.phone.next")}</p>
          <p className="mt-2 flex items-center gap-2 font-semibold">
            <CircleDot aria-hidden="true" className="size-4 shrink-0 text-brand-700" />
            {t("site.phone.toSelf")}
          </p>
          <p className="mt-2 flex items-center gap-2 text-site-body">
            <Circle aria-hidden="true" className="size-4 shrink-0 text-site-muted" />
            {t("site.phone.toQueue")}
          </p>

          <p className="mt-5 flex min-h-14 items-center justify-center rounded-xl bg-brand-700 text-lg font-semibold text-white">
            {t("site.phone.submit")}
          </p>
        </div>
      </div>
      <figcaption className="mt-4 text-center text-sm text-site-muted">
        {t("site.phone.caption")}
      </figcaption>
    </figure>
  );
}
