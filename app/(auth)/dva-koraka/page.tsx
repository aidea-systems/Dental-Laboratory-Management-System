import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard } from "@/features/auth/components/auth-card";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { DemoSwitch } from "@/features/demo-switch/components/demo-switch";
import { CodeForm } from "@/features/second-step/components/code-form";
import { SecondStepSetup } from "@/features/second-step/components/setup";
import { listDevices } from "@/features/second-step/queries";
import { ROLE_HOME, safeNextPath } from "@/lib/auth/routes";
import { OWNER_SECOND_STEP } from "@/lib/auth/second-step-switch";
import { requireOwnerBeforeSecondStep } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("secondStep.title") };

// Where the owner lands after the password (BUILD_PHASES Phase 10). With a device set up
// it asks for a code; without one it sets the first device up. Until one of the two is
// done, no page of the owner opens and the database gives this session nothing.
export default function SecondStepPage({ searchParams }: PageProps<"/dva-koraka">) {
  return (
    <AuthCard title={t("secondStep.title")}>
      <Suspense fallback={<LoadingState />}>
        <SecondStep searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function SecondStep({ searchParams }: Pick<PageProps<"/dva-koraka">, "searchParams">) {
  const user = await requireOwnerBeforeSecondStep();
  const params = await searchParams;
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNextPath(raw) ?? undefined;
  // Passed already, or switched off (OWNER_SECOND_STEP): this page is not the right one.
  if (user.secondStep || !OWNER_SECOND_STEP) redirect((next ?? ROLE_HOME.owner) as Route);

  const devices = await listDevices();

  return (
    <div className="flex flex-col gap-6">
      {devices.length > 0 ? (
        <>
          <p className="text-slate-700">{t("secondStep.enter.description")}</p>
          <CodeForm next={next} />
          <p className="text-sm text-slate-600">{t("secondStep.enter.lost")}</p>
        </>
      ) : (
        <>
          <p className="text-slate-700">{t("secondStep.setup.description")}</p>
          <SecondStepSetup next={next} />
        </>
      )}
      <LogoutButton fullWidth />
      <DemoSwitch email={user.email} placement="card" />
    </div>
  );
}
