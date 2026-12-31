import { Building2, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewClinicButton } from "@/features/clinics/components/clinic-buttons";
import { listClinics } from "@/features/clinics/queries";
import { ConnectButton } from "@/features/connections/components/connect-button";
import { ConnectionCode } from "@/features/connections/components/connection-code";
import { getMyCode } from "@/features/connections/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.title") };

// The clinics the laboratory works with, and those it parted with (their jobs, invoices
// and payments stay, so they stay on the list, at its end). A clinic comes onto the list
// in two ways (the owner, 2026-12-31): the laboratory adds it by hand, or the two find
// each other by code, whichever side types the other's.
export default async function ClinicsPage() {
  const reading = begin(() => Promise.all([listClinics(), getMyCode()]));
  await requireRole("owner");
  const [all, code] = await reading;
  const clinics = [...all].sort((a, b) => Number(b.connected) - Number(a.connected));

  return (
    <>
      <PageHeader
        title={t("clinics.title")}
        action={
          <span className="flex flex-col gap-2 sm:flex-row">
            <ConnectButton side="owner" variant="secondary" />
            <NewClinicButton />
          </span>
        }
      />
      {code ? (
        <Card className="mb-6" role="region" aria-label={t("connections.code.title")}>
          <CardTitle>{t("connections.code.title")}</CardTitle>
          <div className="mt-1">
            <ConnectionCode code={code} side="owner" />
          </div>
        </Card>
      ) : null}
      {clinics.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={t("clinics.empty")}
            description={t("clinics.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {clinics.map((clinic) => (
            <li key={clinic.id}>
              <Link
                href={`/vlasnik/ordinacije/${clinic.id}`}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                      <span className="truncate">{clinic.name}</span>
                      {clinic.kind === "laboratory" ? (
                        <Badge tone="info">{t("clinics.kind.laboratory")}</Badge>
                      ) : null}
                      {clinic.connected ? null : (
                        <Badge tone="neutral">{t("connections.end.ended")}</Badge>
                      )}
                      {clinic.isActive ? null : (
                        <Badge tone="warning">{t("clinics.inactive")}</Badge>
                      )}
                    </p>
                    {clinic.address ? (
                      <p className="truncate text-slate-700">{clinic.address}</p>
                    ) : null}
                    <p className="text-sm text-slate-600">
                      {tPlural(
                        clinic.kind === "laboratory"
                          ? "clinics.contactCount"
                          : "clinics.dentistCount",
                        clinic.dentistCount,
                      )}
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
