import { PageHeader } from "@/components/layout/page-header";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { InstallCard } from "@/components/pwa/install-card";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { LogoutButton } from "@/features/auth/components/logout-button";
import type { SessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { PasswordForm, ProfileForm } from "./profile-forms";

/**
 * The same profile screen for every role: own details, password, log-out. `extra` is a
 * card only one role has (the owner's devices for the second step).
 */
export function ProfileScreen({ user, extra }: { user: SessionUser; extra?: ReactNode }) {
  return (
    <>
      <PageHeader title={t("profile.title")} />
      <div className="flex flex-col gap-4">
        <Card>
          <CardTitle>{t("profile.details")}</CardTitle>
          <div className="mt-2 mb-5 flex flex-wrap items-center gap-2 text-slate-700">
            <span className="truncate">{user.email}</span>
            <Badge tone="info">{t(`roles.${user.role}`)}</Badge>
          </div>
          <ProfileForm fullName={user.fullName} phone={user.phone ?? ""} />
        </Card>

        <Card>
          <CardTitle>{t("profile.passwordTitle")}</CardTitle>
          <div className="mt-4">
            <PasswordForm />
          </div>
        </Card>

        {extra}

        <InstallCard />

        <Card>
          <CardTitle>{t("profile.logoutTitle")}</CardTitle>
          <CardDescription>{t("profile.logoutDescription")}</CardDescription>
          <div className="mt-4">
            <LogoutButton />
          </div>
        </Card>
      </div>
    </>
  );
}
