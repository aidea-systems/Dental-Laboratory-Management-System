import { Building2, ChevronRight, FileText, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ProfileScreen } from "@/features/profile/profile-screen";
import { hasSecondStep } from "@/lib/auth/routes";
import { requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("profile.title") };

export default async function ProfilePage() {
  const user = await requireRole("dentist");
  const kind = user.clinicKind;
  return (
    <>
      <ProfileScreen
        user={user}
        extra={
          // The people of a clinic sign in in two steps, as the owner does.
          hasSecondStep(user) ? (
            <Card>
              <CardTitle>{t("secondStep.title")}</CardTitle>
              <CardDescription>{t("secondStep.profileCard.description")}</CardDescription>
              <div className="mt-4">
                <Link
                  href="/doktor/profil/dva-koraka"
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
      {/* The bar at the bottom of a phone holds four items, and "Ordinacija" is not one of
          them: there it is reached from here. A wide screen lists it in the column. */}
      <Link
        href="/doktor/ordinacija"
        className="mt-6 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 md:hidden"
      >
        <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
          <Building2 aria-hidden="true" className="size-6 shrink-0 text-slate-600" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-slate-900">
              {tk(kind, "dentist.clinic.title")}
            </p>
            <p className="text-slate-700">{tk(kind, "dentist.clinic.link")}</p>
          </div>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
        </Card>
      </Link>
      <Link
        href="/doktor/racuni"
        className="mt-3 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 md:hidden"
      >
        <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
          <FileText aria-hidden="true" className="size-6 shrink-0 text-slate-600" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-slate-900">{t("invoices.clinic.title")}</p>
            <p className="text-slate-700">{t("invoices.clinic.link")}</p>
          </div>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
        </Card>
      </Link>
    </>
  );
}
