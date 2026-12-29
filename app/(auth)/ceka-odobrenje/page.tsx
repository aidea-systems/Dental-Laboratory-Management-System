import { Hourglass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard } from "@/features/auth/components/auth-card";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { DemoSwitch } from "@/features/demo-switch/components/demo-switch";
import { homePathFor } from "@/lib/auth/routes";
import { requireUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.pending.title") };

export default function PendingApprovalPage() {
  return (
    <AuthCard title={t("auth.pending.title")}>
      <Suspense fallback={<LoadingState />}>
        <PendingApproval />
      </Suspense>
    </AuthCard>
  );
}

async function PendingApproval() {
  const user = await requireUser();
  // Approved (or rejected) in the meantime: this page is no longer the right one.
  if (user.status !== "pending") redirect(homePathFor(user));

  return (
    <div className="flex flex-col gap-4">
      <Hourglass aria-hidden="true" className="size-10 text-brand-700" />
      <p className="text-slate-700">{t("auth.pending.description")}</p>
      {user.requestedClinicName ? (
        <p className="text-sm text-slate-600">
          {t("auth.pending.requestedClinic", { clinic: user.requestedClinicName })}
        </p>
      ) : null}
      {/* "/" asks the server for the current status and sends the person on if it changed. */}
      <Link
        href="/"
        prefetch={false}
        className={buttonClasses({ variant: "primary", fullWidth: true })}
      >
        {t("auth.pending.check")}
      </Link>
      <LogoutButton fullWidth />
      <DemoSwitch email={user.email} placement="card" />
    </div>
  );
}
