import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import type { MyLaboratory } from "../schemas";
import { EndConnectionButton } from "./end-connection-button";

/**
 * The laboratories a doctor's clinic works with, and those it parted with. One sign-in
 * reads the jobs at all of them (the owner, 2026-12-31).
 */
export function MyLaboratories({ laboratories }: { laboratories: MyLaboratory[] }) {
  if (laboratories.length === 0) {
    return <p className="text-slate-700">{t("connections.laboratories.empty")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {laboratories.map((laboratory) => (
        <li key={laboratory.connectionId}>
          <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold break-words text-slate-900">{laboratory.name}</span>
                {laboratory.current ? null : (
                  <Badge tone="neutral">{t("connections.end.ended")}</Badge>
                )}
              </p>
              {laboratory.current ? null : (
                <p className="text-sm text-slate-600">{t("connections.laboratories.former")}</p>
              )}
            </div>
            {laboratory.current ? (
              <div className="shrink-0">
                <EndConnectionButton
                  connectionId={laboratory.connectionId}
                  name={laboratory.name}
                  side="clinic"
                />
              </div>
            ) : null}
          </Card>
        </li>
      ))}
    </ul>
  );
}
