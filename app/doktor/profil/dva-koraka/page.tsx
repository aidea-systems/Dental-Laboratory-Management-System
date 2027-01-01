import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { SecondStepDevices } from "@/features/second-step/components/devices";
import { listDevices } from "@/features/second-step/queries";
import { hasSecondStep } from "@/lib/auth/routes";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("secondStep.devices.title") };

// The devices of a clinic's person (the owner, 2027-01-01: "clinic people should also
// have authenticator"): the same list and the same rules as the owner's.
export default async function DentistSecondStepDevicesPage() {
  const user = await requireRole("dentist");
  // Were the second step switched off, there would be no devices to show.
  if (!hasSecondStep(user)) redirect("/doktor/profil");
  const devices = await listDevices();
  return (
    <>
      <BackLink href="/doktor/profil">{t("secondStep.devices.back")}</BackLink>
      <PageHeader title={t("secondStep.devices.title")} />
      <SecondStepDevices devices={devices} />
    </>
  );
}
