import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";

/**
 * A page of the full tier in a list of pages ("Više", "Postavke"), as the owner of a
 * free laboratory sees it: the same card, with a lock in place of the arrow, and no link.
 */
export function LockedPageCard({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Card
      data-locked="true"
      className="flex min-h-16 cursor-not-allowed items-center gap-3 bg-slate-50"
    >
      <span className="opacity-50">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-500">
          {title}
          <span className="sr-only">{` ${t("tier.lockedItem")}`}</span>
        </p>
        <p className="text-sm text-slate-500">{description}</p>
      </div>
      <Lock aria-hidden="true" className="size-5 shrink-0 text-slate-400" />
    </Card>
  );
}
