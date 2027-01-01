import { Lock } from "lucide-react";
import Link from "next/link";
import { LOCKED_PATH } from "@/lib/auth/tiers";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

/**
 * Said to the owner of a free laboratory beside the locked items: what the locks mean,
 * and where the full tier is described (the owner of the platform, 2027-01-01: "we want
 * to push them into becoming paying customer").
 */
export function TierNotice({ className }: { className?: string }) {
  return (
    <div
      role="note"
      className={cn("rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm", className)}
    >
      <p className="flex items-center gap-2 font-semibold text-slate-900">
        <Lock aria-hidden="true" className="size-4 shrink-0" />
        {t("tier.notice.title")}
      </p>
      <p className="mt-1 text-slate-700">{t("tier.notice.text")}</p>
      <Link
        href={LOCKED_PATH}
        className="mt-1 inline-flex min-h-12 items-center rounded-lg font-medium text-brand-800 hover:underline"
      >
        {t("tier.notice.link")}
      </Link>
    </div>
  );
}
