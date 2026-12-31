import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ProfileScreen } from "@/features/profile/profile-screen";
import { hasSecondStep } from "@/lib/auth/routes";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("profile.title") };

export default async function AdminProfilePage() {
  const user = await requireRole("admin");
  return (
    <ProfileScreen
      user={user}
      extra={
        // The administrator signs in in two steps, as the owner does.
        hasSecondStep(user) ? (
          <Card>
            <CardTitle>{t("secondStep.title")}</CardTitle>
            <CardDescription>{t("secondStep.profileCard.description")}</CardDescription>
            <div className="mt-4">
              <Link
                href="/admin/profil/dva-koraka"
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
