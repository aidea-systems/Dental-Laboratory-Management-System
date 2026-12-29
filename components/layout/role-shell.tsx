import {
  Briefcase,
  Building2,
  CircleUser,
  ClipboardList,
  Ellipsis,
  FilePlus2,
  FileText,
  History,
  House,
  Inbox,
  LayoutList,
  ListChecks,
  MessageSquareText,
  MessagesSquare,
  Package,
  Settings,
  Shapes,
  Users,
  Wallet,
} from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { DemoSwitch } from "@/features/demo-switch/components/demo-switch";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { unreadNotificationCount } from "@/features/notifications/queries";
import type { UserRole } from "@/lib/auth/routes";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { NavLinks, type NavItem } from "./nav-links";

const icon = "size-6 shrink-0";

/**
 * Navigation per role (SRS 3). Only what works today is listed: an item appears when its
 * module is built, never before (BUILD_PHASES rule 9).
 */
const NAVIGATION: Record<UserRole, NavItem[]> = {
  owner: [
    {
      href: "/vlasnik",
      label: t("nav.home"),
      icon: <House aria-hidden="true" className={icon} />,
      exact: true,
    },
    {
      href: "/vlasnik/poslovi",
      label: t("nav.jobs"),
      icon: <ClipboardList aria-hidden="true" className={icon} />,
    },
    {
      href: "/vlasnik/ordinacije",
      label: t("nav.clinics"),
      icon: <Building2 aria-hidden="true" className={icon} />,
    },
    {
      href: "/vlasnik/poruke",
      label: t("nav.messages"),
      icon: <MessagesSquare aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/materijali",
      label: t("nav.materials"),
      icon: <Package aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // What the owner uploads for the accountant (D27).
      href: "/vlasnik/racuni",
      label: t("nav.invoices"),
      icon: <FileText aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // Prices, payments and balances (Phase 11). The page holds no figure until opened.
      href: "/vlasnik/financije",
      label: t("nav.finance"),
      icon: <Wallet aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // Salaries, working time and what was paid out, typed by the owner (Phase 14).
      href: "/vlasnik/zaposlenici",
      label: t("nav.employees"),
      icon: <Briefcase aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/predlosci",
      label: t("nav.templates"),
      icon: <ListChecks aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/vrste-radova",
      label: t("nav.workTypes"),
      icon: <Shapes aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/brze-napomene",
      label: t("nav.phrases"),
      icon: <MessageSquareText aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/korisnici",
      label: t("nav.users"),
      icon: <Users aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/postavke",
      label: t("nav.settings"),
      icon: <Settings aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/vlasnik/profil",
      label: t("nav.profile"),
      icon: <CircleUser aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // On a phone the pages marked "side" are reached through this one (SRS 3.1, "More").
      href: "/vlasnik/vise",
      label: t("nav.more"),
      icon: <Ellipsis aria-hidden="true" className={icon} />,
      only: "bottom",
      covers: [
        "/vlasnik/poruke",
        "/vlasnik/postavke",
        "/vlasnik/materijali",
        "/vlasnik/racuni",
        "/vlasnik/financije",
        "/vlasnik/zaposlenici",
        "/vlasnik/predlosci",
        "/vlasnik/vrste-radova",
        "/vlasnik/brze-napomene",
        "/vlasnik/korisnici",
        "/vlasnik/profil",
      ],
    },
  ],
  employee: [
    {
      // The home is "Moji poslovi" (SRS 3.2), and stays the current item on the page of a
      // job and on its "Završi fazu".
      href: "/zaposlenik",
      label: t("nav.myJobs"),
      icon: <ClipboardList aria-hidden="true" className={icon} />,
      exact: true,
      covers: ["/zaposlenik/poslovi"],
    },
    {
      href: "/zaposlenik/dostupni",
      label: t("nav.availableJobs"),
      icon: <Inbox aria-hidden="true" className={icon} />,
    },
    {
      href: "/zaposlenik/svi",
      label: t("nav.allJobs"),
      icon: <LayoutList aria-hidden="true" className={icon} />,
    },
    {
      // On a phone it is reached from "Moji poslovi": the bar holds four items.
      href: "/zaposlenik/aktivnost",
      label: t("nav.activity"),
      icon: <History aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/zaposlenik/profil",
      label: t("nav.profile"),
      icon: <CircleUser aria-hidden="true" className={icon} />,
    },
  ],
  dentist: [
    {
      // The home is the list of jobs (SRS 3.3: "My Jobs"), and stays the current item on
      // the page of a job opened from it.
      href: "/doktor",
      label: t("nav.jobs"),
      icon: <ClipboardList aria-hidden="true" className={icon} />,
      exact: true,
      covers: ["/doktor/poslovi"],
    },
    {
      href: "/doktor/novi-upit",
      label: t("nav.newInquiry"),
      icon: <FilePlus2 aria-hidden="true" className={icon} />,
    },
    {
      // Every conversation with the laboratory, with what is not read yet (SRS 3.3).
      href: "/doktor/poruke",
      label: t("nav.messages"),
      icon: <MessagesSquare aria-hidden="true" className={icon} />,
    },
    {
      // On a phone it is reached from "Profil": the bar holds four items.
      href: "/doktor/ordinacija",
      label: t("nav.clinic"),
      icon: <Building2 aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      href: "/doktor/profil",
      label: t("nav.profile"),
      icon: <CircleUser aria-hidden="true" className={icon} />,
    },
  ],
  accountant: [
    {
      // The accountant's home is the list of invoices (SRS 2.4).
      href: "/racunovodstvo",
      label: t("nav.invoices"),
      icon: <FileText aria-hidden="true" className={icon} />,
      exact: true,
    },
    {
      href: "/racunovodstvo/profil",
      label: t("nav.profile"),
      icon: <CircleUser aria-hidden="true" className={icon} />,
    },
  ],
};

/** Roles that receive notifications (SRS 15). The accountant does not. */
const NOTIFICATIONS_PATH = {
  owner: "/vlasnik/obavijesti",
  employee: "/zaposlenik/obavijesti",
  dentist: "/doktor/obavijesti",
  accountant: null,
} as const;

/**
 * The frame of a role's area. Nothing of it is shown until the visitor is confirmed to be
 * an active user with this role; anyone else is redirected to where they belong.
 *
 * This runs once per full page load. It is NOT what protects the pages: each page and each
 * action calls `requireRole` itself, and the database checks every row.
 */
async function Shell({ role, children }: { role: UserRole; children: ReactNode }) {
  const user = await requireRole(role);
  const items = NAVIGATION[role];
  const notificationsPath = NOTIFICATIONS_PATH[role];
  const unread = notificationsPath ? await unreadNotificationCount().catch(() => 0) : 0;

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <aside className="hidden border-r border-slate-200 bg-white md:sticky md:top-0 md:flex md:h-dvh md:w-64 md:shrink-0 md:flex-col md:self-start md:overflow-y-auto">
        <div className="px-5 pt-6 pb-4">
          <p className="text-lg font-semibold text-slate-900">{t("app.name")}</p>
          <p className="text-sm text-slate-600">{t(`roles.${role}`)}</p>
        </div>
        <nav aria-label={t("nav.main")} className="flex-1 px-3">
          <NavLinks items={items} variant="side" />
        </nav>
        <div className="flex flex-col gap-3 border-t border-slate-200 p-4">
          <p className="truncate text-sm font-medium text-slate-800">{user.fullName}</p>
          <LogoutButton fullWidth />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-8">
          <p className="truncate font-semibold text-slate-900 md:hidden">{t("app.name")}</p>
          <p className="hidden truncate text-slate-600 md:block">
            {t("common.welcome", { name: user.fullName })}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            {/* TEMPORARY: the demo's account menu (features/demo-switch). */}
            <DemoSwitch email={user.email} placement="header" />
            {notificationsPath ? (
              <NotificationBell href={notificationsPath} initialCount={unread} />
            ) : null}
          </div>
        </header>

        <main className="flex-1 px-4 pt-5 pb-24 md:px-8 md:pt-8 md:pb-10">
          <div className="mx-auto w-full max-w-4xl">
            <Suspense fallback={<LoadingState />}>{children}</Suspense>
          </div>
        </main>
      </div>

      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <NavLinks items={items} variant="bottom" />
      </nav>
    </div>
  );
}

export function RoleShell({ role, children }: { role: UserRole; children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-4">
          <LoadingState />
        </div>
      }
    >
      <Shell role={role}>{children}</Shell>
    </Suspense>
  );
}
