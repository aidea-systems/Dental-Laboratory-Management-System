import {
  Briefcase,
  Building2,
  CalendarDays,
  CirclePlus,
  CircleUser,
  ClipboardList,
  Ellipsis,
  FilePlus2,
  FileText,
  FlaskConical,
  History,
  House,
  Inbox,
  LayoutList,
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
import { DemoLink } from "@/features/demo-viewer/components/demo-link";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { unreadNotificationCount } from "@/features/notifications/queries";
import { TierNotice } from "@/features/tiers/components/tier-notice";
import type { UserRole } from "@/lib/auth/routes";
import { requireRole } from "@/lib/auth/session";
import { isFullTierPath } from "@/lib/auth/tiers";
import { t, tk } from "@/lib/i18n";
import { NavLinks, type NavItem } from "./nav-links";

const icon = "size-6 shrink-0";

/** "Novi posao" of an employee who can create jobs: left out of everybody else's menu. */
const NEW_JOB_BY_EMPLOYEE = "/zaposlenik/novi-posao";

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
      // Prices, payments and balances (Phase 11), and the invoices, which are a tab of it
      // (the owner's words of 2026-12-29). The page holds no figure until opened.
      href: "/vlasnik/financije",
      label: t("nav.finance"),
      icon: <Wallet aria-hidden="true" className={icon} />,
      only: "side",
      covers: ["/vlasnik/racuni"],
    },
    {
      // Salaries, working time and what was paid out, typed by the owner (Phase 14).
      href: "/vlasnik/zaposlenici",
      label: t("nav.employees"),
      icon: <Briefcase aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // Work types and the templates of their stages are two tabs of one item.
      href: "/vlasnik/vrste-radova",
      label: t("nav.catalogue"),
      icon: <Shapes aria-hidden="true" className={icon} />,
      only: "side",
      covers: ["/vlasnik/predlosci"],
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
    // The owner's order of 2026-12-29: every job first, then the person's own, then the
    // free ones. The home page stays "Moji poslovi".
    {
      href: "/zaposlenik/svi",
      label: t("nav.allJobs"),
      icon: <LayoutList aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
      // On a phone the calendar is reached from "Svi poslovi", so that item stays the
      // current one on it (the bar holds four items and the calendar is not one).
      href: "/zaposlenik/svi",
      label: t("nav.allJobs"),
      icon: <LayoutList aria-hidden="true" className={icon} />,
      only: "bottom",
      covers: ["/zaposlenik/kalendar"],
    },
    {
      // Every job in production by the day it is due (the owner, 2027-01-01), right
      // under "Svi poslovi", whose jobs it shows (the owner, 2027-01-02: "calendar
      // needs to be under All jobs not my jobs").
      href: "/zaposlenik/kalendar",
      label: t("nav.calendar"),
      icon: <CalendarDays aria-hidden="true" className={icon} />,
      only: "side",
    },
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
      // Shown to an employee who can create jobs, and to nobody else (`Shell` below). On
      // a phone it and "Moja aktivnost" are reached from "Moji poslovi".
      href: NEW_JOB_BY_EMPLOYEE,
      label: t("jobs.new"),
      icon: <CirclePlus aria-hidden="true" className={icon} />,
      only: "side",
    },
    {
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
      // The clinic's invoices and its purchase orders (the owner, 2027-01-01). On a
      // phone it too is reached from "Profil".
      href: "/doktor/racuni",
      label: t("nav.invoices"),
      icon: <FileText aria-hidden="true" className={icon} />,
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
  // The system administrator: accounts, the laboratories they belong to, and the clinics
  // a dentist's account belongs to.
  admin: [
    {
      href: "/admin",
      label: t("nav.users"),
      icon: <Users aria-hidden="true" className={icon} />,
      exact: true,
    },
    {
      href: "/admin/laboratoriji",
      label: t("nav.laboratories"),
      icon: <FlaskConical aria-hidden="true" className={icon} />,
    },
    {
      href: "/admin/ordinacije",
      label: t("nav.clinics"),
      icon: <Building2 aria-hidden="true" className={icon} />,
    },
    {
      href: "/admin/profil",
      label: t("nav.profile"),
      icon: <CircleUser aria-hidden="true" className={icon} />,
    },
  ],
};

/** The dentist's page of the own clinic: "Laboratorij" for a partner laboratory. */
const CLINIC_PAGE = "/doktor/ordinacija";

/**
 * Roles that receive notifications (SRS 15). The accountant does not. The system
 * administrator gets one kind: that an invitation of its was accepted.
 */
const NOTIFICATIONS_PATH = {
  owner: "/vlasnik/obavijesti",
  employee: "/zaposlenik/obavijesti",
  dentist: "/doktor/obavijesti",
  accountant: null,
  admin: "/admin/obavijesti",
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
  // A partner laboratory is a dentist's account with other words (features/clinics/kind.ts).
  const kind = role === "dentist" ? user.clinicKind : null;
  // A free laboratory has the menu of a full one, with the paid parts locked.
  const free = role === "owner" && user.laboratoryTier === "free";
  const items =
    kind === "laboratory"
      ? NAVIGATION[role].map((item) =>
          item.href === CLINIC_PAGE ? { ...item, label: tk(kind, "nav.clinic") } : item,
        )
      : role === "employee" && !user.canCreateJobs
        ? NAVIGATION[role].filter((item) => item.href !== NEW_JOB_BY_EMPLOYEE)
        : free
          ? NAVIGATION[role].map((item) =>
              isFullTierPath(item.href) ? { ...item, locked: true } : item,
            )
          : NAVIGATION[role];
  const notificationsPath = NOTIFICATIONS_PATH[role];
  const unread = notificationsPath ? await unreadNotificationCount().catch(() => 0) : 0;

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <aside className="hidden border-r border-slate-200 bg-white md:sticky md:top-0 md:flex md:h-dvh md:w-64 md:shrink-0 md:flex-col md:self-start md:overflow-y-auto">
        <div className="px-5 pt-6 pb-4">
          <p className="text-lg font-semibold text-slate-900">{t("app.name")}</p>
          <p className="text-sm text-slate-600">{tk(kind, `roles.${role}`)}</p>
        </div>
        <nav aria-label={t("nav.main")} className="flex-1 px-3">
          <NavLinks items={items} variant="side" />
          {free ? <TierNotice className="mt-4" /> : null}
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
            {/* A partner laboratory looks at what the application gives a laboratory. */}
            {kind === "laboratory" ? <DemoLink /> : null}
            {notificationsPath ? (
              <NotificationBell href={notificationsPath} initialCount={unread} />
            ) : null}
          </div>
        </header>

        {user.viewOnly ? (
          // The demo's visitor: said on every page, so a refused change is no surprise.
          <p
            role="note"
            className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 md:px-8"
          >
            {t("demoViewer.notice")}
          </p>
        ) : null}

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
