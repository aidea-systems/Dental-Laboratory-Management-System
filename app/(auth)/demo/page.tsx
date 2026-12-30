import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard } from "@/features/auth/components/auth-card";
import { EnterDemoForm } from "@/features/demo-viewer/components/enter-demo-form";
import { demoViewerOn } from "@/features/demo-viewer/enabled";
import { ROLE_HOME } from "@/lib/auth/routes";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("demoViewer.title") };

/**
 * Where a partner laboratory's button "Demo" leads (the owner, 2026-12-30): the
 * application as a laboratory's owner sees it, with invented data, where nothing can be
 * changed. Open to a visitor who is not signed in; it exists only where DEMO_VIEWER is on.
 */
export default function DemoPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <Demo />
    </Suspense>
  );
}

async function Demo() {
  // The setting is read when somebody asks for the page, not when the site is built.
  await io();
  if (!demoViewerOn()) notFound();

  const user = await getSessionUser();
  if (user?.viewOnly) redirect(ROLE_HOME.owner);

  return (
    <AuthCard title={t("demoViewer.title")} subtitle={t("demoViewer.subtitle")}>
      <div className="flex flex-col gap-4">
        <p className="text-slate-700">{t("demoViewer.explanation")}</p>
        {user ? <p className="text-slate-700">{t("demoViewer.leaves")}</p> : null}
        <EnterDemoForm />
      </div>
    </AuthCard>
  );
}
