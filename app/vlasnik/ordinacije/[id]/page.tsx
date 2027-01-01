import { ChevronLeft, ChevronRight, Tags, Wallet } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { ClinicActions } from "@/features/clinics/components/clinic-buttons";
import { ClinicFacts } from "@/features/clinics/components/clinic-facts";
import { DentistsManager } from "@/features/clinics/components/dentists-manager";
import { getClinic } from "@/features/clinics/queries";
import { EndConnectionButton } from "@/features/connections/components/end-connection-button";
import { InvoiceSharing } from "@/features/invoices/components/invoice-sharing";
import { LockedPageCard } from "@/features/tiers/components/locked-page-card";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.details") };

export default async function ClinicPage({ params }: PageProps<"/vlasnik/ordinacije/[id]">) {
  const { id } = await params;
  const reading = begin(() => getClinic(id));
  const owner = await requireRole("owner");
  const clinic = await reading;
  if (!clinic) notFound();
  // A free laboratory has no price list, no payments and no invoices: the two pages of
  // money are drawn locked, and the switch about invoices is left out.
  const free = owner.laboratoryTier === "free";
  const kind = clinic.kind;
  // What the laboratory may still do here (the database decides the same way). It works
  // with the clinic today, or the two parted; it KEEPS a clinic it added by hand that
  // does not stand on its own: only then are the clinic's people its to add, and the
  // details its to change until one of them has an account. An account of a doctor is
  // the system administrator's to give, in every clinic.
  const working = clinic.connection?.current === true;
  const kept = working && !clinic.standsAlone;
  const note = !working
    ? tk(kind, "connections.owner.formerNote")
    : clinic.standsAlone
      ? tk(kind, "connections.owner.standsAlone")
      : clinic.hasAccount
        ? tk(kind, "connections.owner.ownDetails")
        : null;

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
              {working ? null : <Badge tone="neutral">{t("connections.end.ended")}</Badge>}
              <Badge tone={clinic.isActive ? "success" : "warning"}>
                {clinic.isActive ? tk(kind, "clinics.active") : tk(kind, "clinics.inactive")}
              </Badge>
            </span>
          </div>
          <ClinicFacts clinic={clinic} />
          {note ? <p className="mt-5 text-sm text-slate-600">{note}</p> : null}
          {kept || (working && clinic.hasAccount) ? (
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {kept ? (
                <ClinicActions
                  clinic={clinic}
                  isActive={clinic.isActive}
                  kindOnly={clinic.hasAccount}
                />
              ) : null}
              {/* Only with a clinic somebody signs in to: one without an account could
                  never come back (its code is read by its own people), so such a clinic
                  is switched off, not left. */}
              {working && clinic.hasAccount && clinic.connection ? (
                <EndConnectionButton
                  connectionId={clinic.connection.id}
                  name={clinic.name}
                  side="owner"
                  kind={kind}
                />
              ) : null}
            </div>
          ) : null}
        </Card>

        <ul className="flex flex-col gap-2">
          {links.map((link) => (
            <li key={link.href}>
              {free ? (
                <LockedPageCard
                  icon={link.icon}
                  title={link.title}
                  description={link.description}
                />
              ) : (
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
              )}
            </li>
          ))}
        </ul>

        {/* The switch is the pair's: this laboratory's invoices, shown to this clinic. */}
        {clinic.connection && !free ? (
          <InvoiceSharing clinicId={clinic.id} shared={clinic.connection.sharesInvoices} />
        ) : null}

        <DentistsManager
          clinicId={clinic.id}
          kind={kind}
          dentists={clinic.dentists}
          readOnly={!kept}
        />
      </div>
    </>
  );
}
