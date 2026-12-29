import {
  Briefcase,
  ChevronRight,
  CircleUser,
  FileText,
  ListChecks,
  MessageSquareText,
  MessagesSquare,
  Package,
  Settings,
  Shapes,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("more.title") };

const icon = "size-6 shrink-0 text-slate-600";

/** The owner's pages that do not fit in the bar at the bottom of a phone (SRS 3.1). */
const PAGES: { href: Route; title: string; description: string; icon: ReactNode }[] = [
  {
    href: "/vlasnik/poruke",
    title: t("nav.messages"),
    description: t("more.messages"),
    icon: <MessagesSquare aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/materijali",
    title: t("nav.materials"),
    description: t("more.materials"),
    icon: <Package aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/racuni",
    title: t("nav.invoices"),
    description: t("more.invoices"),
    icon: <FileText aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/financije",
    title: t("nav.finance"),
    description: t("more.finance"),
    icon: <Wallet aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/zaposlenici",
    title: t("nav.employees"),
    description: t("more.employees"),
    icon: <Briefcase aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/predlosci",
    title: t("nav.templates"),
    description: t("more.templates"),
    icon: <ListChecks aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/vrste-radova",
    title: t("nav.workTypes"),
    description: t("more.workTypes"),
    icon: <Shapes aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/brze-napomene",
    title: t("nav.phrases"),
    description: t("more.phrases"),
    icon: <MessageSquareText aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/korisnici",
    title: t("nav.users"),
    description: t("more.users"),
    icon: <Users aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/postavke",
    title: t("nav.settings"),
    description: t("more.settings"),
    icon: <Settings aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/profil",
    title: t("nav.profile"),
    description: t("more.profile"),
    icon: <CircleUser aria-hidden="true" className={icon} />,
  },
];

export default async function MorePage() {
  await requireRole("owner");

  return (
    <>
      <PageHeader title={t("more.title")} />
      <ul className="flex flex-col gap-3">
        {PAGES.map((page) => (
          <li key={page.href}>
            <Link
              href={page.href}
              className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
                {page.icon}
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold text-slate-900">{page.title}</p>
                  <p className="text-slate-700">{page.description}</p>
                </div>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
