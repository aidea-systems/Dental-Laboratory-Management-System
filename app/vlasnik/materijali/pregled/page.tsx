import { ClipboardCheck } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmLotAction, confirmMaterialAction } from "@/features/materials/actions";
import { listReviewItems } from "@/features/materials/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { formatDate, formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("materials.review.title") };

// What employees entered while completing a stage (SRS 12.3, D23): a material or a LOT
// that was missing from the list. Each can be used already; here the owner looks at it,
// corrects it on the material's page (where the price of a LOT is entered too), or marks
// it as looked at.
export default async function MaterialReviewPage() {
  const reading = begin(() => listReviewItems());
  requireFullTier(await requireRole("owner"));
  const items = await reading;

  return (
    <>
      <BackLink href="/vlasnik/materijali">{t("materials.backToList")}</BackLink>
      <PageHeader title={t("materials.review.title")} />
      <p className="mb-4 text-slate-700">{t("materials.review.hint")}</p>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardCheck />} title={t("materials.review.empty")} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const subject =
              item.kind === "lot"
                ? t("materials.review.lotOf", {
                    lot: item.lotNumber ?? "",
                    material: item.materialName,
                  })
                : item.materialName;
            return (
              <li key={`${item.kind}-${item.id}`}>
                <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{t(`materials.review.kind.${item.kind}`)}</Badge>
                      <span className="text-lg font-semibold break-words text-slate-900">
                        {subject}
                      </span>
                    </p>
                    {item.kind === "lot" ? (
                      <p className="text-slate-800">
                        {t("materials.review.received", {
                          quantity: formatQuantity(item.received, item.unit),
                        })}
                        {item.expiryDate
                          ? ` · ${t("materials.step.lotExpiry", { date: formatDate(item.expiryDate) })}`
                          : ""}
                      </p>
                    ) : (
                      <p className="text-slate-800">
                        {t("materials.review.unit", { unit: item.unit })}
                      </p>
                    )}
                    <p className="text-sm text-slate-600">
                      {t("materials.review.enteredBy", {
                        name: item.enteredBy ?? t("production.assignments.unknown"),
                        date: formatDate(item.enteredAt),
                      })}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    <Link
                      href={`/vlasnik/materijali/${item.materialId}` as Route}
                      className={buttonClasses({ variant: "secondary" })}
                    >
                      {t("materials.review.open")}
                      <span className="sr-only">{` ${subject}`}</span>
                    </Link>
                    <ActionButton
                      action={
                        item.kind === "lot"
                          ? confirmLotAction.bind(null, item.id)
                          : confirmMaterialAction.bind(null, item.id)
                      }
                      successMessage={t("materials.review.confirmed")}
                      variant="primary"
                    >
                      {t("materials.review.confirm")}
                      <span className="sr-only">{` ${subject}`}</span>
                    </ActionButton>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
