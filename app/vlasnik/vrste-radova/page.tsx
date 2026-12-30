import type { Metadata } from "next";
import { CatalogueTabs } from "@/components/layout/owner-sections";
import { WorkTypesManager } from "@/features/work-types/components/work-types-manager";
import { listWorkTypes } from "@/features/work-types/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("workTypes.title") };

export default async function WorkTypesPage() {
  const reading = begin(() => listWorkTypes());
  await requireRole("owner");
  const workTypes = await reading;

  return (
    <>
      <CatalogueTabs current="/vlasnik/vrste-radova" />
      <WorkTypesManager workTypes={workTypes} />
    </>
  );
}
