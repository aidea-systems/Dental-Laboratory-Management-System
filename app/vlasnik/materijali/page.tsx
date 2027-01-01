import { ChevronRight, ClipboardCheck, Package } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewMaterialButton } from "@/features/materials/components/stock-dialogs";
import {
  countReviewItems,
  listMaterials,
  listMaterialSuggestions,
} from "@/features/materials/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { formatQuantity } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("materials.title") };

// The owner's stock view (SRS 12.1, 12.4): every material with what is on the shelf, and
// what needs attention said in words: below the minimum, an expired LOT with something
// left, an entry by an employee that waits for review. No price appears on this list
// (BUILD_PHASES 3.4).
export default async function MaterialsPage() {
  const reading = begin(() =>
    Promise.all([listMaterials(), listMaterialSuggestions(), countReviewItems()]),
  );
  requireFullTier(await requireRole("owner"));
  const [materials, suggestions, toReview] = await reading;

  return (
    <>
      <PageHeader
        title={t("materials.title")}
        action={<NewMaterialButton suggestions={suggestions} />}
      />

      {toReview > 0 ? (
        <Link
          href="/vlasnik/materijali/pregled"
          className="mb-4 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          <Card className="flex min-h-16 items-center gap-3 border-amber-400 bg-amber-50 hover:border-amber-500">
            <ClipboardCheck aria-hidden="true" className="size-6 shrink-0 text-amber-800" />
            <p className="min-w-0 flex-1 font-semibold text-amber-900">
              {tPlural("materials.review.waiting", toReview)}
            </p>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-amber-800" />
          </Card>
        </Link>
      ) : null}

      {materials.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Package />}
            title={t("materials.list.empty")}
            description={t("materials.list.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {materials.map((material) => (
            <li key={material.id}>
              <Link
                href={`/vlasnik/materijali/${material.id}` as Route}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold break-words text-slate-900">
                        {material.name}
                      </span>
                      {material.isActive ? null : (
                        <Badge tone="neutral">{t("materials.list.inactive")}</Badge>
                      )}
                      {material.belowMinimum ? (
                        <Badge tone="danger">{t("materials.list.belowMinimum")}</Badge>
                      ) : null}
                      {material.hasExpiredStock ? (
                        <Badge tone="warning">{t("materials.list.expiredStock")}</Badge>
                      ) : null}
                      {material.needsReview ? (
                        <Badge tone="info">{t("materials.list.needsReview")}</Badge>
                      ) : null}
                    </p>
                    {material.manufacturer || material.category ? (
                      <p className="break-words text-slate-700">
                        {[material.manufacturer, material.category].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                    <p className="mt-1 text-slate-900">
                      {t("materials.list.stock", {
                        quantity: formatQuantity(material.stock, material.unit),
                      })}
                      <span className="text-slate-600">
                        {` · ${tPlural("materials.list.lots", material.lotCount)}`}
                        {material.minStock === null
                          ? ""
                          : ` · ${t("materials.list.minimum", {
                              quantity: formatQuantity(material.minStock, material.unit),
                            })}`}
                      </span>
                    </p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
