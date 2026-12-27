import { Ban } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard } from "@/features/auth/components/auth-card";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { homePathFor } from "@/lib/auth/routes";
import { requireUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.blocked.title") };

export default function AccessBlockedPage() {
  return (
    <AuthCard title={t("auth.blocked.title")}>
      <Suspense fallback={<LoadingState />}>
        <AccessBlocked />
      </Suspense>
    </AuthCard>
  );
}

async function AccessBlocked() {
  const user = await requireUser();
  if (user.status === "active" || user.status === "pending") redirect(homePathFor(user));

  return (
    <div className="flex flex-col gap-4">
      <Ban aria-hidden="true" className="size-10 text-red-700" />
      <p className="text-slate-700">
        {user.status === "rejected" ? t("auth.blocked.rejected") : t("auth.blocked.deactivated")}
      </p>
      <LogoutButton fullWidth />
    </div>
  );
}
