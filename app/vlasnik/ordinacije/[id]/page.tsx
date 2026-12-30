import { ChevronLeft, ChevronRight, Tags, Wallet } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { listClinicOptions } from "@/features/accounts/queries";
import { ClinicActions } from "@/features/clinics/components/clinic-buttons";
import { ClinicFacts } from "@/features/clinics/components/clinic-facts";
import { DentistsManager } from "@/features/clinics/components/dentists-manager";
import { getClinic } from "@/features/clinics/queries";
import { InvoiceSharing } from "@/features/invoices/components/invoice-sharing";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.details") };

export default async function ClinicPage({ params }: PageProps<"/vlasnik/ordinacije/[id]">) {
  const { id } = await params;
  const reading = begin(() => Promise.all([getClinic(id), listClinicOptions()]));
  await requireRole("owner");
  const [clinic, clinics] = await reading;
  if (!clinic) notFound();
  const kind = clinic.kind;

  // Money has pages of its own, and each of them is closed until the owner opens it.
  const links: { href: Route; title: string; description: string; icon: ReactNode }[] = [
    {
      href: `/vlasnik/ordinacije/${clinic.id}/financije` as Route,
      title: t("finance.clinic.link"),
      description: t("finance.clinic.linkHint"),
      icon: <Wallet aria-hidden="true" className="size-6 shrink-0 text-slate-600" />,
    },
    {
      href: `/vlasnik/ordinacije/${clinic.id}/cjenik` as Route,
      title: t("finance.clinic.priceLink"),
      description: t("finance.clinic.priceLinkHint"),
      icon: <Tags aria-hidden="true" className="size-6 shrink-0 text-slate-600" />,
    },
  ];

  return (
    <>
      <Link
        href="/vlasnik/ordinacije"
        className="mb-2 inline-flex min-h-12 items-center gap-1 rounded-lg pr-2 font-medium text-brand-800 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        {t("clinics.backToList")}
      </Link>
      <PageHeader title={clinic.name} />

      <div className="flex flex-col gap-8">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{tk(kind, "clinics.details")}</CardTitle>
            <span className="flex flex-wrap items-center gap-2">
              {kind === "laboratory" ? (
                <Badge tone="info">{t("clinics.kind.laboratory")}</Badge>
              ) : null}
              <Badge tone={clinic.isActive ? "success" : "warning"}>
                {clinic.isActive ? tk(kind, "clinics.active") : tk(kind, "clinics.inactive")}
              </Badge>
            </span>
          </div>
          <ClinicFacts clinic={clinic} />
          <div className="mt-5">
            <ClinicActions clinic={clinic} isActive={clinic.isActive} />
          </div>
        </Card>

        <ul className="flex flex-col gap-2">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
                  {link.icon}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{link.title}</p>
                    <p className="text-sm text-slate-600">{link.description}</p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>

        <InvoiceSharing clinicId={clinic.id} shared={clinic.sharesInvoices} />

        <DentistsManager
          clinicId={clinic.id}
          kind={kind}
          clinicIsActive={clinic.isActive}
          dentists={clinic.dentists}
          clinics={clinics}
        />
      </div>
    </>
  );
}
