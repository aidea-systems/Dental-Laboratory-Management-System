import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";

/**
 * Says plainly that a part of the application is not built yet (BUILD_PHASES rule 9:
 * a feature that does not work is hidden or labelled "Uskoro", never faked).
 */
export function ComingSoon({ icon, description }: { icon: ReactNode; description: string }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <div
        className="flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-500 [&>svg]:size-7"
        aria-hidden="true"
      >
        {icon}
      </div>
      <Badge tone="info">{t("common.comingSoon")}</Badge>
      <p className="max-w-sm text-slate-700">{description}</p>
    </Card>
  );
}
