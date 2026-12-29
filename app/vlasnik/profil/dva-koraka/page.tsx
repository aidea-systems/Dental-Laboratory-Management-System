import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { SecondStepDevices } from "@/features/second-step/components/devices";
import { listDevices } from "@/features/second-step/queries";
import { OWNER_SECOND_STEP } from "@/lib/auth/second-step-switch";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("secondStep.devices.title") };

export default async function SecondStepDevicesPage() {
  await requireRole("owner");
  // Switched off for the MVP (OWNER_SECOND_STEP).
  if (!OWNER_SECOND_STEP) redirect("/vlasnik/profil");
  const devices = await listDevices();
  return (
    <>
      <BackLink href="/vlasnik/profil">{t("secondStep.devices.back")}</BackLink>
      <PageHeader title={t("secondStep.devices.title")} />
      <SecondStepDevices devices={devices} />
    </>
  );
}
