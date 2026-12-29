import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ProfileScreen } from "@/features/profile/profile-screen";
import { OWNER_SECOND_STEP } from "@/lib/auth/second-step-switch";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("profile.title") };

export default async function ProfilePage() {
  const user = await requireRole("owner");
  return (
    <ProfileScreen
      user={user}
      extra={
        // The second step is switched off for the MVP (OWNER_SECOND_STEP): nothing to manage.
        OWNER_SECOND_STEP ? (
          <Card>
            <CardTitle>{t("secondStep.title")}</CardTitle>
            <CardDescription>{t("secondStep.profileCard.description")}</CardDescription>
            <div className="mt-4">
              <Link
                href="/vlasnik/profil/dva-koraka"
                className={buttonClasses({ variant: "secondary" })}
              >
                <ShieldCheck aria-hidden="true" className="size-5" />
                {t("secondStep.profileCard.manage")}
              </Link>
            </div>
          </Card>
        ) : undefined
      }
    />
  );
}
