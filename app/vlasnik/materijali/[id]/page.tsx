import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import {
  confirmLotAction,
  confirmMaterialAction,
  setMaterialActiveAction,
} from "@/features/materials/actions";
import {
  AddDocumentButton,
  AdjustStockButton,
  DownloadDocumentButton,
  EditLotButton,
  EditMaterialButton,
  LotCostButton,
  ReceiveMaterialButton,
  ReverseEntryButton,
} from "@/features/materials/components/stock-dialogs";
import {
  getMaterial,
  listMaterialSuggestions,
  TRANSACTION_LIST_LIMIT,
} from "@/features/materials/queries";
import { jobNamed } from "@/features/jobs/labels";
import { unitName } from "@/features/materials/rules";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import {
  formatDate,
  formatDateTime,
  formatDecimal,
  formatFileSize,
  formatMoney,
  formatQuantity,
} from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("materials.title") };

function Fact({ label, children }: { label: string; children: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">
        {children || t("common.notEntered")}
      </dd>
    </div>
  );
}

/** "+5 g" for what came in, "-2,5 g" for what went out: the unit always beside it. */
function signed(value: number, unit: string): string {
  return `${value > 0 ? "+" : ""}${formatQuantity(value, unit)}`;
}

// One material as the owner sees it (SRS 12): its data, its LOTs with what is left and what
// they cost, its purchases with their documents, and the history of every change of a
// quantity, each linked to the job and the stage that used it. A wrong entry is taken back
// with "Storniraj"; nothing here is edited or deleted.
export default async function MaterialPage({ params }: PageProps<"/vlasnik/materijali/[id]">) {
  const { id } = await params;
  const reading = begin(() => Promise.all([getMaterial(id), listMaterialSuggestions()]));
  requireFullTier(await requireRole("owner"));
  const [detail, suggestions] = await reading;
  if (!detail) notFound();
  const { material, lots, purchases, transactions } = detail;
  const unit = material.unit;

  return (
    <>
      <BackLink href="/vlasnik/materijali">{t("materials.backToList")}</BackLink>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-semibold break-words text-slate-900">{material.name}</h1>
          {material.isActive ? null : <Badge>{t("materials.list.inactive")}</Badge>}
          {detail.belowMinimum ? (
            <Badge tone="danger">{t("materials.list.belowMinimum")}</Badge>
          ) : null}
          {material.needsReview ? (
            <Badge tone="info">{t("materials.list.needsReview")}</Badge>
          ) : null}
        </div>
        {material.isActive ? (
          <ReceiveMaterialButton
            material={material}
            lotNumbers={lots.map((lot) => lot.lotNumber)}
            suppliers={suggestions.suppliers}
          />
        ) : null}
      </div>

      <div className="flex flex-col gap-6">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("materials.detail.data")}</CardTitle>
            <div className="flex flex-wrap gap-2">
              {material.needsReview ? (
                <ActionButton
                  action={confirmMaterialAction.bind(null, material.id)}
                  successMessage={t("materials.review.confirmed")}
                >
                  {t("materials.review.confirm")}
                </ActionButton>
              ) : null}
              <EditMaterialButton material={material} suggestions={suggestions} />
              {material.isActive ? (
                <ActionButton
                  action={setMaterialActiveAction.bind(null, material.id, false)}
                  successMessage={t("materials.detail.deactivated")}
                >
                  {t("materials.detail.deactivate")}
                </ActionButton>
              ) : (
                <ActionButton
                  action={setMaterialActiveAction.bind(null, material.id, true)}
                  successMessage={t("materials.detail.activated")}
                >
                  {t("materials.detail.activate")}
                </ActionButton>
              )}
            </div>
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={t("materials.detail.stock")}>{formatQuantity(detail.stock, unit)}</Fact>
            <Fact label={t("materials.form.minStock")}>
              {material.minStock === null ? null : formatQuantity(material.minStock, unit)}
            </Fact>
            <Fact label={t("materials.form.unit")}>{unitName(unit)}</Fact>
            <Fact label={t("materials.form.category")}>{material.category}</Fact>
            <Fact label={t("materials.form.manufacturer")}>{material.manufacturer}</Fact>
            <Fact label={t("materials.form.description")}>{material.description}</Fact>
          </dl>
        </Card>

        <Card role="region" aria-label={t("materials.detail.lots")}>
          <CardTitle>{t("materials.detail.lots")}</CardTitle>
          <CardDescription className="mt-1">{t("materials.detail.lotsHint")}</CardDescription>
          {lots.length === 0 ? (
            <p className="mt-4 text-slate-700">{t("materials.detail.noLots")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {lots.map((lot) => (
                <li
                  key={lot.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words text-slate-900">
                        {t("materials.lot.named", { lot: lot.lotNumber })}
                      </span>
                      {lot.expired ? (
                        <Badge tone="warning">
                          {lot.expiredUseAllowed
                            ? t("materials.lot.expiredAllowed")
                            : t("materials.lot.expired")}
                        </Badge>
                      ) : null}
                      {lot.remaining < 0 ? (
                        <Badge tone="danger">{t("materials.lot.negative")}</Badge>
                      ) : null}
                      {lot.needsReview ? (
                        <Badge tone="info">{t("materials.list.needsReview")}</Badge>
                      ) : null}
                    </p>
                    <p className="text-slate-900">
                      {t("materials.lot.remainingOf", {
                        remaining: formatQuantity(lot.remaining, unit),
                        received: formatQuantity(lot.received, unit),
                      })}
                    </p>
                    <p className="text-sm text-slate-700">
                      {lot.expiryDate
                        ? t("materials.step.lotExpiry", { date: formatDate(lot.expiryDate) })
                        : t("materials.lot.noExpiry")}
                      {" · "}
                      {lot.unitCost === null ? (
                        <span className="font-medium text-amber-900">
                          {t("materials.lot.noCost")}
                        </span>
                      ) : (
                        t("materials.cost.perUnit", {
                          price: formatDecimal(lot.unitCost, { minDecimals: 2, maxDecimals: 4 }),
                          unit,
                        })
                      )}
                      {lot.supplier ? ` · ${lot.supplier}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <AdjustStockButton lot={lot} unit={unit} />
                    <EditLotButton lot={lot} />
                    {lot.costFromPurchases ? null : <LotCostButton lot={lot} unit={unit} />}
                    {lot.needsReview ? (
                      <ActionButton
                        action={confirmLotAction.bind(null, lot.id)}
                        successMessage={t("materials.review.confirmed")}
                        size="sm"
                      >
                        {t("materials.review.confirm")}
                        <span className="sr-only">
                          {` ${t("materials.lot.named", { lot: lot.lotNumber })}`}
                        </span>
                      </ActionButton>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card role="region" aria-label={t("materials.detail.purchases")}>
          <CardTitle>{t("materials.detail.purchases")}</CardTitle>
          {purchases.length === 0 ? (
            <p className="mt-4 text-slate-700">{t("materials.detail.noPurchases")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {purchases.map((purchase) => {
                const subject = t("materials.purchase.subject", {
                  date: formatDate(purchase.purchaseDate),
                  lot: purchase.lotNumber,
                });
                return (
                  <li
                    key={purchase.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words text-slate-900">{subject}</span>
                      {purchase.reversed ? (
                        <Badge tone="warning">{t("materials.history.reversed")}</Badge>
                      ) : null}
                    </p>
                    <p className="break-words text-slate-800">
                      {t("materials.purchase.line", {
                        supplier: purchase.supplier,
                        quantity: formatQuantity(purchase.quantity, unit),
                        price: formatMoney(purchase.unitPrice),
                        unit,
                      })}
                    </p>
                    {purchase.documents.length > 0 ? (
                      <ul className="flex flex-col gap-2">
                        {purchase.documents.map((document) => (
                          <li
                            key={document.id}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="min-w-0 break-all text-slate-800">
                              {`${document.name} · ${formatFileSize(document.sizeBytes)}`}
                            </span>
                            <DownloadDocumentButton document={document} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div>
                      <AddDocumentButton purchaseId={purchase.id} subject={subject} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card role="region" aria-label={t("materials.history.title")}>
          <CardTitle>{t("materials.history.title")}</CardTitle>
          <CardDescription className="mt-1">{t("materials.history.hint")}</CardDescription>
          {transactions.length === 0 ? (
            <p className="mt-4 text-slate-700">{t("materials.history.empty")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {transactions.map((entry) => {
                const subject = t("materials.history.subject", {
                  type: t(`materials.history.type.${entry.type}`),
                  quantity: signed(entry.quantityChange, unit),
                  lot: entry.lotNumber,
                });
                return (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-slate-200 pl-3"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            entry.type === "receipt"
                              ? "success"
                              : entry.type === "consumption"
                                ? "neutral"
                                : "info"
                          }
                        >
                          {t(`materials.history.type.${entry.type}`)}
                        </Badge>
                        <span className="font-semibold text-slate-900">
                          {signed(entry.quantityChange, unit)}
                        </span>
                        <span className="break-words text-slate-800">
                          {t("materials.lot.named", { lot: entry.lotNumber })}
                        </span>
                        {entry.reversed ? (
                          <Badge tone="warning">{t("materials.history.reversed")}</Badge>
                        ) : null}
                      </p>
                      {entry.jobId && entry.jobNumber ? (
                        <p className="break-words text-slate-800">
                          <Link
                            href={`/vlasnik/poslovi/${entry.jobId}` as Route}
                            className="font-medium text-brand-800 underline underline-offset-2"
                          >
                            {t("materials.history.job", {
                              number: jobNamed({
                                number: entry.jobNumber,
                                patientName: entry.jobPatientName,
                              }),
                            })}
                          </Link>
                          {entry.stageName
                            ? ` · ${t("materials.history.stage", { stage: entry.stageName })}`
                            : ""}
                        </p>
                      ) : null}
                      {entry.reason ? (
                        <p className="break-words whitespace-pre-line text-slate-800">
                          {t("materials.history.reason", { reason: entry.reason })}
                        </p>
                      ) : null}
                      <p className="text-sm text-slate-600">
                        {`${entry.byName ?? t("production.assignments.unknown")} · ${formatDateTime(entry.createdAt)}`}
                      </p>
                    </div>
                    {entry.type === "reversal" || entry.reversed ? null : (
                      <ReverseEntryButton
                        transactionId={entry.id}
                        subject={subject}
                        mayGoNegative={entry.quantityChange > 0}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {detail.transactionsCut ? (
            <p className="mt-3 text-sm text-slate-600">
              {tPlural("materials.history.cut", TRANSACTION_LIST_LIMIT)}
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
